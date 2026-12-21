# Grok Build

Grok has two hook formats. Choose the one matching your interface.

## Terminal UI

Run `node scripts/print-hook-config.js grok-tui`. Save the generated config as a hook JSON file under `~/.grok/hooks/`, merging with your existing event hooks if needed. Restart Grok Build. `UserPromptSubmit` and `Stop` drive WaitPlay.

[Grok Build TUI hook reference](https://docs.grok.com/build/features/hooks)

## Agents Window

Run `node scripts/print-hook-config.js grok-window`. Merge the printed `version` and `hooks` fields into `~/.cursor/hooks.json`. The Agents Window uses `beforeSubmitPrompt` and `stop` event names. Restart the window and submit a test prompt.

[Grok Agents Window hook reference](https://docs.grok.com/build/agents-window/hooks)
