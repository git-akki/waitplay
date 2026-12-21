# Any other agent

Connect two lifecycle events to WaitPlay's local bridge:

```bash
curl -sS -m 1 -X POST http://127.0.0.1:4545/thinking \
  -H 'Content-Type: application/json' \
  -d '{"source":"my-agent","prompt":"Design a queue for video recommendations","conversationId":"session-1"}'

curl -sS -m 1 -X POST http://127.0.0.1:4545/done \
  -H 'Content-Type: application/json' \
  -d '{"source":"my-agent","conversationId":"session-1"}'
```

If port 4545 is busy, read `port` from `~/.waitplay-bridge.json`. Always send to `127.0.0.1`. See the [protocol reference](../agent-integration.md) for payload fields and privacy details.
