# Cursor

Run `node scripts/print-hook-config.js cursor` from the WaitPlay checkout. Merge its `version` and `hooks` fields into `~/.cursor/hooks.json` or project `.cursor/hooks.json`. Restart Cursor so it loads the hooks.

`beforeSubmitPrompt` sends the prompt to WaitPlay and `stop` marks the agent done. If a project already has hooks, append WaitPlay's entries to the matching event arrays.

[Cursor hook reference](https://cursor.com/docs/agent/hooks)
