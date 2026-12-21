#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_BRIDGE_HOST = '127.0.0.1';
const DEFAULT_BRIDGE_PORT = 4545;
const BRIDGE_LOCKFILE = path.join(os.homedir(), '.waitplay-bridge.json');
const REQUEST_TIMEOUT_MS = 500;
const STDIN_TIMEOUT_MS = 250;
const MAX_TRANSCRIPT_TAIL_BYTES = 32768;
const DEBUG = process.env.WAITPLAY_DEBUG === '1';

function resolveBridgeEndpoint(lockfilePath = BRIDGE_LOCKFILE) {
  try {
    const raw = fs.readFileSync(lockfilePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.port === 'number' &&
      parsed.port > 0 &&
      parsed.port < 65536
    ) {
      return {
        // The bridge only listens on loopback. Never trust a lockfile hostname
        // with prompt text, even if another local process rewrites that file.
        host: DEFAULT_BRIDGE_HOST,
        port: parsed.port,
      };
    }
  } catch {
    // Fall back to default port
  }
  return { host: DEFAULT_BRIDGE_HOST, port: DEFAULT_BRIDGE_PORT };
}

function normalizeHookPayload(payload = {}, sourceHint = '') {
  const safe = payload && typeof payload === 'object' ? payload : {};
  const source = (
    sourceHint ||
    (typeof safe.source === 'string' ? safe.source : '') ||
    (safe['thread-id'] || safe.thread_id ? 'codex' : '') ||
    (safe.session_id ? 'claude' : '') ||
    (safe.conversation_id ? 'cursor' : '') ||
    'agy'
  ).toLowerCase();

  const inputMessages = Array.isArray(safe['input-messages'])
    ? safe['input-messages'].filter((m) => typeof m === 'string' && m.trim())
    : Array.isArray(safe.input_messages)
      ? safe.input_messages.filter((m) => typeof m === 'string' && m.trim())
      : [];

  const prompt =
    safe.lastUserInput ||
    safe.prompt ||
    safe.userPrompt ||
    safe.user_prompt ||
    safe.message ||
    safe.input ||
    (inputMessages.length > 0 ? inputMessages[inputMessages.length - 1] : '') ||
    '';

  const conversationId =
    (typeof safe.conversationId === 'string' && safe.conversationId) ||
    (typeof safe.conversation_id === 'string' && safe.conversation_id) ||
    (typeof safe.sessionId === 'string' && safe.sessionId) ||
    (typeof safe.session_id === 'string' && safe.session_id) ||
    (typeof safe['thread-id'] === 'string' && safe['thread-id']) ||
    (typeof safe.thread_id === 'string' && safe.thread_id) ||
    '';

  const cwd =
    (typeof safe.cwd === 'string' && safe.cwd) ||
    (typeof safe.workspace === 'string' && safe.workspace) ||
    (typeof safe.workspaceRoot === 'string' && safe.workspaceRoot) ||
    (Array.isArray(safe.workspacePaths) && typeof safe.workspacePaths[0] === 'string' ? safe.workspacePaths[0] : '') ||
    (Array.isArray(safe.workspace_roots) && typeof safe.workspace_roots[0] === 'string' ? safe.workspace_roots[0] : '') ||
    '';

  const transcriptPath =
    (typeof safe.transcriptPath === 'string' && safe.transcriptPath) ||
    (typeof safe.transcript_path === 'string' && safe.transcript_path) ||
    '';

  const transcriptPrompts = transcriptPath ? readRecentUserPromptsFromTranscript(transcriptPath) : [];
  const recentPrompts = inputMessages.length > 0 ? inputMessages.slice(-6) : transcriptPrompts;

  return {
    source,
    prompt: String(prompt),
    conversationId,
    cwd,
    recentPrompts,
  };
}

function readRecentUserPromptsFromTranscript(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return [];
  try {
    const stat = fs.statSync(transcriptPath);
    const start = Math.max(0, stat.size - MAX_TRANSCRIPT_TAIL_BYTES);
    const length = stat.size - start;
    if (length <= 0) return [];
    const fd = fs.openSync(transcriptPath, 'r');
    const buf = Buffer.alloc(length);
    try {
      fs.readSync(fd, buf, 0, length, start);
    } finally {
      fs.closeSync(fd);
    }
    const lines = buf.toString('utf8').split('\n').slice(start > 0 ? 1 : 0);
    const prompts = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line);
        const raw =
          entry.lastUserInput ||
          (entry.role === 'user' && typeof entry.content === 'string' ? entry.content : '') ||
          (entry.type === 'user_input' && typeof entry.text === 'string' ? entry.text : '') ||
          (Array.isArray(entry.content)
            ? entry.content
                .filter((p) => p && typeof p === 'object' && typeof p.text === 'string')
                .map((p) => p.text)
                .join(' ')
            : '') ||
          '';
        if (raw && raw.trim()) {
          const userMatch = raw.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
          let cleaned = userMatch ? userMatch[1] : raw;
          cleaned = cleaned
            .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, ' ')
            .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (cleaned) prompts.push(cleaned.slice(0, 500));
        }
      } catch {
        // ignore malformed/partial JSON line
      }
    }
    return prompts.slice(-6);
  } catch (err) {
    debugLog(`could not read transcript tail: ${err.message}`);
    return [];
  }
}

function debugLog(message) {
  if (DEBUG) {
    process.stderr.write(`[waitplay-hook] ${message}\n`);
  }
}

function finish() {
  process.stdout.write('{}\n');
  process.exit(0);
}

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }

    let data = '';
    let settled = false;

    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      process.stdin.removeAllListeners();
      try {
        process.stdin.pause();
      } catch {
        // ignore
      }
      resolve(data);
    };

    const timer = setTimeout(done, STDIN_TIMEOUT_MS);

    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', done);
    process.stdin.on('error', done);
    process.stdin.resume();
  });
}

function postJson(pathname, payload) {
  const endpoint = resolveBridgeEndpoint();
  return new Promise((resolve) => {
    const body = JSON.stringify(payload);
    let settled = false;

    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const req = http.request(
      {
        hostname: endpoint.host,
        port: endpoint.port,
        path: pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        res.resume();
        res.on('end', done);
        res.on('error', done);
      }
    );

    req.on('timeout', () => {
      debugLog(`timeout calling ${pathname}`);
      req.destroy();
      done();
    });

    req.on('error', (err) => {
      debugLog(`error calling ${pathname}: ${err.message}`);
      done();
    });

    req.write(body);
    req.end();
  });
}

async function main() {
  const argMode = (process.argv[2] || '').trim().toLowerCase();
  if (argMode !== 'thinking' && argMode !== 'done' && argMode !== 'codex') {
    debugLog(`unknown mode "${argMode}", expected "thinking", "done", or "codex"`);
    finish();
    return;
  }

  let payload = {};
  if (argMode === 'codex') {
    // Codex CLI passes the JSON event as the last CLI argument to `notify`.
    const lastArg = process.argv[process.argv.length - 1] || '';
    if (lastArg.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(lastArg);
        if (parsed && typeof parsed === 'object') payload = parsed;
      } catch (err) {
        debugLog(`failed to parse codex notify JSON: ${err.message}`);
      }
    } else {
      const raw = await readStdin();
      if (raw.trim()) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') payload = parsed;
        } catch (err) {
          debugLog(`failed to parse stdin JSON: ${err.message}`);
        }
      }
    }
    const normalized = normalizeHookPayload(payload, 'codex');
    const eventType = String(payload.type || '').toLowerCase();
    if (eventType === 'agent-turn-complete' || eventType === 'stop') {
      await postJson('/done', {
        source: 'codex',
        conversationId: normalized.conversationId,
      });
    } else {
      await postJson('/thinking', normalized);
    }
    finish();
    return;
  }

  const raw = await readStdin();
  if (raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        payload = parsed;
      }
    } catch (err) {
      debugLog(`failed to parse stdin JSON: ${err.message}`);
    }
  }

  const sourceArg = process.argv[3] && !process.argv[3].trim().startsWith('{') ? process.argv[3] : '';
  const normalized = normalizeHookPayload(payload, sourceArg);

  if (argMode === 'thinking') {
    // Antigravity CLI fires PreInvocation before every model call in a turn.
    // Gate on invocationNum === 0 so WaitPlay only searches once per user prompt.
    if (typeof payload.invocationNum === 'number' && payload.invocationNum > 0) {
      debugLog(`skipping follow-up invocationNum=${payload.invocationNum}`);
      finish();
      return;
    }

    await postJson('/thinking', normalized);
  } else {
    await postJson('/done', {
      source: normalized.source,
      conversationId: normalized.conversationId,
    });
  }

  finish();
}

if (require.main === module) {
  main().catch((err) => {
    debugLog(`unexpected error: ${err && err.message ? err.message : String(err)}`);
    finish();
  });
}

module.exports = {
  normalizeHookPayload,
  resolveBridgeEndpoint,
  readRecentUserPromptsFromTranscript,
};
