# Agent integration reference

WaitPlay's Electron process listens on `127.0.0.1:4545` by default. If that port is busy, it writes the selected port to `~/.waitplay-bridge.json`. The included hook reads only the port from that file and always connects to `127.0.0.1`.

| Event | HTTP request | Meaning |
| --- | --- | --- |
| Prompt submitted | `POST /thinking` | Show the amber working state and update Smart picks. |
| Agent stops or is interrupted | `POST /done` | Show the green done state. |
| Health check | `GET /health` | Check that the bridge is running. |

Send JSON with `Content-Type: application/json`. A useful `/thinking` body is:

```json
{
  "source": "my-agent",
  "prompt": "Explain the architecture of this React feed",
  "conversationId": "optional-session-id",
  "cwd": "/path/to/project",
  "recentPrompts": ["optional previous user prompt"]
}
```

For `/done`, send `source` and the same `conversationId` if available. The hook adapter accepts common provider payload fields (`prompt`, `lastUserInput`, `session_id`, `thread-id`, `workspaceRoot`, etc.), normalizes them, and prints `{}` so the agent can continue. It times out quickly and succeeds when WaitPlay is closed. Set `WAITPLAY_DEBUG=1` for diagnostics on stderr.

Prompt text and local profile signals are stored on this machine. The Smart search uses a short derived query with YouTube; connecting My Feed authorizes YouTube API requests. Do not place secrets in prompts sent to the bridge.

Use `node scripts/print-hook-config.js <agent>` to generate config with the current absolute checkout path. Merge with existing hooks rather than replacing them. Hook formats change, so consult the provider's linked documentation in each guide if a config is rejected.
