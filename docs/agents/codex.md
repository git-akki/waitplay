# Codex CLI and desktop

Run `node scripts/print-hook-config.js codex` from the WaitPlay checkout. Merge the printed `hooks` object into `~/.codex/hooks.json`, preserving any existing hooks. Restart Codex and review/trust the local hook when Codex asks.

`UserPromptSubmit` starts Smart; `Stop` and `Interrupt` mark the turn done. You can test the bridge first with the curl commands in the [README](../../README.md#try-it-without-an-agent). The hook is separate from Codex's `notify` setting.

[Codex hook reference](https://developers.openai.com/docs/hooks)
