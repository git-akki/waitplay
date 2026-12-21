#!/usr/bin/env node
'use strict';

const path = require('node:path');
const fs = require('node:fs');

const agent = (process.argv[2] || '').toLowerCase();
const hook = path.resolve(__dirname, '..', 'hooks', 'waitplay-hook.js');
const node = ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node']
  .find((candidate) => fs.existsSync(candidate)) || process.execPath;
const quote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
const command = (mode, source) => `${quote(node)} ${quote(hook)} ${mode} ${source}`;
const grouped = (mode, source, timeout) => ({
  hooks: [{ type: 'command', command: command(mode, source), timeout }],
});

let config;
switch (agent) {
  case 'claude':
    config = {
      hooks: {
        UserPromptSubmit: [grouped('thinking', 'claude', 2)],
        Stop: [grouped('done', 'claude', 2)],
        Interrupt: [grouped('done', 'claude', 2)],
      },
    };
    break;
  case 'codex':
    config = {
      hooks: {
        UserPromptSubmit: [grouped('thinking', 'codex', 2)],
        Stop: [grouped('done', 'codex', 2)],
        Interrupt: [grouped('done', 'codex', 2)],
      },
    };
    break;
  case 'gemini':
    config = {
      hooks: {
        BeforeAgent: [grouped('thinking', 'gemini', 2000)],
        AfterAgent: [grouped('done', 'gemini', 2000)],
      },
    };
    break;
  case 'antigravity':
    config = {
      waitplay: {
        PreInvocation: [{ type: 'command', command: command('thinking', 'agy'), timeout: 2 }],
        Stop: [{ type: 'command', command: command('done', 'agy'), timeout: 2 }],
      },
    };
    break;
  case 'grok-tui':
    config = {
      hooks: {
        UserPromptSubmit: [grouped('thinking', 'grok', 2)],
        Stop: [grouped('done', 'grok', 2)],
      },
    };
    break;
  case 'grok-window':
  case 'cursor':
    config = {
      version: 1,
      hooks: {
        beforeSubmitPrompt: [{ command: command('thinking', agent === 'cursor' ? 'cursor' : 'grok') }],
        stop: [{ command: command('done', agent === 'cursor' ? 'cursor' : 'grok') }],
      },
    };
    break;
  default:
    process.stderr.write('Usage: node scripts/print-hook-config.js <claude|codex|gemini|antigravity|grok-tui|grok-window|cursor>\n');
    process.exitCode = 1;
}

if (config) process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
