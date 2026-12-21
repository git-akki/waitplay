# Antigravity CLI

Run `node scripts/print-hook-config.js antigravity` from the WaitPlay checkout. Merge the printed `waitplay` block into `~/.gemini/config/hooks.json` or project `.agents/hooks.json`. Restart Antigravity, run `/hooks`, and check that `PreInvocation` and `Stop` are listed.

`PreInvocation` can fire for several model calls in one turn. WaitPlay handles only the first invocation so the feed does not reload for every tool call.

[Antigravity hook reference](https://antigravity.google/docs/hooks/?tab=cli)
