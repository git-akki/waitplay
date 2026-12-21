# Claude Code

Run `node scripts/print-hook-config.js claude` from the WaitPlay checkout. Merge the printed `hooks` entries into `~/.claude/settings.json` or project `.claude/settings.json` and restart Claude Code. Keep existing event arrays and add WaitPlay as another entry.

`UserPromptSubmit` sends the prompt to Smart; `Stop` and `Interrupt` mark the turn done. With WaitPlay running, submit a prompt and check for amber, then green at completion. If nothing changes, set `WAITPLAY_DEBUG=1` in the hook command and inspect stderr.

[Claude Code hook reference](https://code.claude.com/docs/en/hooks)
