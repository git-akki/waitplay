# Working on WaitPlay

WaitPlay is a macOS Electron companion for coding agents. It listens on a local
HTTP bridge and displays relevant YouTube videos while an agent works. Keep the
app useful even when an agent is offline or a hook fails.

## Project map

- `main.js`: Electron window, local bridge, IPC, and app lifecycle.
- `renderer.js`, `index.html`, `styles.css`: card, feed, and player UI.
- `context-engine.js`, `feed-ranking.js`: local topic extraction and ranking.
- `youtube-oauth.js`: desktop OAuth and YouTube Data API calls.
- `hooks/waitplay-hook.js`: agent hook adapter; reads JSON on stdin.
- `scripts/print-hook-config.js`: portable hook configuration generator.
- `docs/`: integration and user setup guides.

## Development loop

1. Run `npm ci`, then `npm test`.
2. Run `npm start` for a live macOS check when changing UI or playback.
3. Use `node scripts/print-hook-config.js <agent>` to inspect generated hooks.
4. Keep the bridge contract in `docs/agent-integration.md` in sync with code.

## Release rules

- Do not commit OAuth JSON, tokens, user data, prompt transcripts, or local
  configuration files. The app stores account data under Electron `userData`.
- Hook commands must be quick, print JSON only to stdout, and exit successfully
  if WaitPlay is not running. Use stderr for opt-in debugging.
- Never send prompt text to a host named by a lockfile. The hook may contact only
  `127.0.0.1`.
- Give each supported agent its actual hook event names and config location.
  Update the linked official docs when a provider changes its hook format.
- The demo GIF is an illustration. Keep its caption accurate; do not describe it
  as a screen recording.
