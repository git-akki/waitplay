# Gemini CLI

Run `node scripts/print-hook-config.js gemini` from the WaitPlay checkout. Merge the printed event arrays into the `hooks` object in `~/.gemini/settings.json` or project `.gemini/settings.json`, then restart Gemini CLI.

`BeforeAgent` sends the user prompt; `AfterAgent` marks completion. Gemini's hook timeout is in milliseconds, which the generator accounts for. Confirm the hook is enabled with Gemini CLI's hook management command and submit a prompt.

[Gemini hook reference](https://geminicli.com/docs/hooks/reference/) · [Settings reference](https://geminicli.com/docs/reference/configuration/)
