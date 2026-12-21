'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { SmartContextEngine, isSameTopic, cleanPromptText } = require('../context-engine');
const { normalizeHookPayload, resolveBridgeEndpoint } = require('../hooks/waitplay-hook');
const { rankFeedByRelevance, refineSearchTopic, selectSmartMatches } = require('../feed-ranking');

test('cleanPromptText strips metadata tags and normalizes casual phrasing', () => {
  const cleaned = cleanPromptText(
    '<USER_REQUEST>refine the UI with web designing liquid glass</USER_REQUEST><ADDITIONAL_METADATA>time</ADDITIONAL_METADATA>'
  );
  assert.ok(!cleaned.includes('ADDITIONAL_METADATA'));
  assert.ok(cleaned.toLowerCase().includes('ui design'));
  assert.ok(cleaned.toLowerCase().includes('liquid glass'));
});

test('SmartContextEngine preserves session context on vague follow-ups', () => {
  const engine = new SmartContextEngine(null);
  const first = engine.ingest({
    prompt: 'refine the UI with web designing liquid glass like Apple',
    conversationId: 'conv-ui',
    cwd: '/workspace/waitplay',
  });
  assert.ok(first.query.includes('liquid glass'));
  assert.ok(Array.isArray(first.suggestions) && first.suggestions.length >= 1);

  const followUp = engine.ingest({
    prompt: 'looks good, keep refining it',
    conversationId: 'conv-ui',
    cwd: '/workspace/waitplay',
  });
  assert.ok(isSameTopic(first.query, followUp.query));
});

test('SmartContextEngine separates distinct conversation buckets', () => {
  const engine = new SmartContextEngine(null);
  const ui = engine.ingest({
    prompt: 'liquid glass apple design',
    conversationId: 'a',
    cwd: '/tmp/a',
  });
  const db = engine.ingest({
    prompt: 'postgres index optimization and oauth pkce',
    conversationId: 'b',
    cwd: '/tmp/b',
  });
  assert.equal(isSameTopic(ui.query, db.query), false);
});

test('SmartContextEngine follows an explicit topic change without old terms', () => {
  const engine = new SmartContextEngine(null);
  engine.ingest({ prompt: 'improve liquid glass ui design', conversationId: 'switch' });
  const changed = engine.ingest({ prompt: 'optimize postgres index performance', conversationId: 'switch' });
  assert.match(changed.query, /postgres|index/);
  assert.doesNotMatch(changed.query, /liquid glass|ui design/);
  const followUp = engine.ingest({ prompt: 'make it faster', conversationId: 'switch' });
  assert.match(followUp.query, /postgres|index/);
  assert.doesNotMatch(followUp.query, /liquid glass|ui design/);
});

test('SmartContextEngine uses local chat signals for project discovery and developer depth', () => {
  const engine = new SmartContextEngine(null);
  engine.ingest({ prompt: 'build an electron desktop app', conversationId: 'persona' });
  engine.ingest({ prompt: 'fix react state management', conversationId: 'persona' });
  const ideas = engine.ingest({
    prompt: 'find great projects to build',
    conversationId: 'persona',
    cwd: '/workspace/waitplay',
  });
  assert.equal(ideas.intent, 'project-discovery');
  assert.equal(ideas.persona.technicalDepth, 'developer');
  assert.match(ideas.query, /project ideas/);
  assert.match(ideas.query, /react|electron/);
  assert.doesNotMatch(ideas.query, /great projects/);
  const deepDive = engine.ingest({ prompt: 'react hooks performance', conversationId: 'persona' });
  assert.ok(deepDive.suggestions.some((suggestion) => suggestion.includes('advanced patterns')));
});

test('feed relevance uses whole words and favors title over channel', () => {
  const items = [
    { title: 'Reaction clips', channelTitle: 'Daily' },
    { title: 'Daily update', channelTitle: 'React Academy' },
    { title: 'React hooks explained', channelTitle: 'Code School' },
  ];
  const ranked = rankFeedByRelevance(items, 'react hooks');
  assert.equal(ranked[0].item.title, 'React hooks explained');
  assert.equal(ranked[1].item.channelTitle, 'React Academy');
  assert.equal(ranked[2].relevance, 0);
});

test('Smart feed topic avoids animal feed ambiguity', () => {
  assert.equal(refineSearchTopic('smart feed design as'), 'personalized app feed design');
  assert.equal(refineSearchTopic('react hooks'), 'react hooks');
});

test('Smart scroll keeps strong matches and drops unrelated search results', () => {
  const items = [
    { title: 'Personalized app feed design' },
    { title: 'Build an app feed' },
    { title: 'Chicken feed design' },
    { title: 'Cooking shorts' },
  ];
  const selected = selectSmartMatches(items, 'personalized app feed design');
  assert.deepEqual(selected.map((entry) => entry.item.title), [
    'Personalized app feed design', 'Build an app feed',
  ]);
});

test('normalizeHookPayload handles agy, claude, cursor, and codex shapes', () => {
  const agy = normalizeHookPayload({
    lastUserInput: 'fix hydration mismatch',
    conversationId: 'agy-1',
    cwd: '/repo',
  });
  assert.equal(agy.source, 'agy');
  assert.equal(agy.conversationId, 'agy-1');
  assert.equal(agy.prompt, 'fix hydration mismatch');

  const claude = normalizeHookPayload({
    prompt: 'refactor auth hook',
    session_id: 'claude-9',
    cwd: '/repo',
  });
  assert.equal(claude.source, 'claude');
  assert.equal(claude.conversationId, 'claude-9');

  const cursor = normalizeHookPayload({
    message: 'add unit tests',
    conversation_id: 'cursor-4',
    workspace_roots: ['/cursor-repo'],
  });
  assert.equal(cursor.source, 'cursor');
  assert.equal(cursor.conversationId, 'cursor-4');
  assert.equal(cursor.cwd, '/cursor-repo');

  const codex = normalizeHookPayload({
    type: 'agent-turn-complete',
    'thread-id': 'codex-7',
    cwd: '/codex-repo',
    'input-messages': ['build the cli', 'refine liquid glass ui'],
  });
  assert.equal(codex.source, 'codex');
  assert.equal(codex.conversationId, 'codex-7');
  assert.equal(codex.cwd, '/codex-repo');
  assert.equal(codex.prompt, 'refine liquid glass ui');
  assert.deepEqual(codex.recentPrompts, ['build the cli', 'refine liquid glass ui']);

  const codexHook = normalizeHookPayload({
    hook_event_name: 'UserPromptSubmit',
    session_id: 'codex-session-2',
    prompt: 'Audit the player UI',
    cwd: '/waitplay',
  }, 'codex');
  assert.equal(codexHook.source, 'codex');
  assert.equal(codexHook.conversationId, 'codex-session-2');
  assert.equal(codexHook.prompt, 'Audit the player UI');
});

test('resolveBridgeEndpoint reads lockfile and falls back cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'waitplay-test-'));
  const lockfile = path.join(tmpDir, 'bridge.json');
  try {
    const fallback = resolveBridgeEndpoint(lockfile);
    assert.equal(fallback.host, '127.0.0.1');
    assert.equal(fallback.port, 4545);

    fs.writeFileSync(lockfile, JSON.stringify({ host: '127.0.0.1', port: 51234 }));
    const live = resolveBridgeEndpoint(lockfile);
    assert.equal(live.host, '127.0.0.1');
    assert.equal(live.port, 51234);

    fs.writeFileSync(lockfile, JSON.stringify({ host: 'attacker.example', port: 51235 }));
    assert.deepEqual(resolveBridgeEndpoint(lockfile), { host: '127.0.0.1', port: 51235 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('agent config generator emits valid portable hook commands', () => {
  const script = path.join(__dirname, '..', 'scripts', 'print-hook-config.js');
  for (const agent of ['claude', 'codex', 'gemini', 'antigravity', 'grok-tui', 'grok-window', 'cursor']) {
    const output = execFileSync(process.execPath, [script, agent], { encoding: 'utf8' });
    const config = JSON.parse(output);
    assert.ok(config.hooks || config.waitplay, agent);
    assert.match(output, /waitplay-hook\.js/, agent);
    assert.match(output, new RegExp(path.join(__dirname, '..', 'hooks', 'waitplay-hook.js').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), agent);
  }
});

test('YouTubeOAuthService persists disk cache and serves stale data on API error', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'waitplay-oauth-test-'));
  try {
    const { YouTubeOAuthService } = require('../youtube-oauth');
    const svc = new YouTubeOAuthService(tmpDir);
    svc._setCached('liked', { items: [{ id: 'vid1', title: 'Cached Video' }] });

    // New instance loads cache from disk
    const svc2 = new YouTubeOAuthService(tmpDir);
    const hit = svc2._getCached('liked', false);
    assert.deepEqual(hit, { items: [{ id: 'vid1', title: 'Cached Video' }] });

    // Stale fallback returns cached items on non-auth failure
    const fallback = await svc2._withStaleFallback('liked', async () => {
      throw new Error('Quota exceeded');
    });
    assert.equal(fallback.stale, true);
    assert.equal(fallback.items[0].id, 'vid1');

    svc2._clearCache();
    assert.equal(svc2._getCached('liked', false), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('public OAuth client is the default while a user client can override it', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'waitplay-public-oauth-test-'));
  try {
    const { YouTubeOAuthService } = require('../youtube-oauth');
    const svc = new YouTubeOAuthService(tmpDir, { publicClientId: 'public.apps.googleusercontent.com' });
    assert.equal(svc.getAuthStatus().clientId, 'public.apps.googleusercontent.com');
    assert.equal(svc.getAuthStatus().usingPublicClient, true);
    svc.saveCredentials({ clientId: 'custom.apps.googleusercontent.com', clientSecret: '' });
    assert.equal(svc.getAuthStatus().clientId, 'custom.apps.googleusercontent.com');
    assert.equal(svc.getAuthStatus().usingPublicClient, false);
    svc.store.refreshToken = 'token-for-custom-client';
    svc.saveCredentials({ clientId: 'another.apps.googleusercontent.com', clientSecret: '' });
    assert.equal(svc.getAuthStatus().signedIn, false);
    svc.signOut({ clearCredentials: true });
    assert.equal(svc.getAuthStatus().clientId, 'public.apps.googleusercontent.com');
    assert.equal(svc.getAuthStatus().hasCredentials, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('subscription request mapper limits concurrency and preserves result order', async () => {
  const { mapSettledWithLimit } = require('../youtube-oauth');
  let active = 0;
  let peak = 0;
  const result = await mapSettledWithLimit([1, 2, 3, 4, 5], 2, async (value) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, value === 1 ? 8 : 1));
    active -= 1;
    if (value === 3) throw new Error('channel unavailable');
    return value * 2;
  });
  assert.equal(peak, 2);
  assert.deepEqual(result.map((entry) => entry.status), [
    'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled',
  ]);
  assert.equal(result[4].value, 10);
});

test('Smart search maps videos and reuses cached results', async () => {
  const { YouTubeOAuthService } = require('../youtube-oauth');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'waitplay-smart-test-'));
  try {
    const svc = new YouTubeOAuthService(tmpDir);
    const requests = [];
    svc._youtubeGet = async (endpoint, params) => {
      requests.push({ endpoint, params });
      if (endpoint === '/search') return { items: [{
        id: { videoId: 'video1' },
        snippet: { title: 'React &amp; architecture', channelTitle: 'Learn', publishedAt: '2026-12-01T00:00:00Z' },
      }] };
      return { items: [{ id: 'video1', contentDetails: { duration: 'PT3M' } }] };
    };
    const first = await svc.getSmartSearch('react architecture', { filter: 'short', latest: false });
    const second = await svc.getSmartSearch('react architecture', { filter: 'short', latest: false });
    assert.equal(first.items[0].duration, '3:00');
    assert.equal(first.items[0].title, 'React & architecture');
    assert.deepEqual(second, first);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].params.videoDuration, 'short');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
