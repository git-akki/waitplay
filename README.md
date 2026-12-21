# WaitPlay

**A small YouTube companion for the time your coding agent is working.** WaitPlay appears when you submit a prompt, suggests videos related to your project, and turns green when the agent finishes. It runs locally on macOS.

![Illustrated WaitPlay workflow](assets/waitplay-demo.gif)

*Illustrated workflow: prompt → Smart picks → inline video → done. The GIF is a product illustration, not a screen recording.*

## What it does

- **Smart feed** uses local conversation and project signals to find relevant videos. It can suggest project ideas for exploratory prompts and more technical material for developers.
- **My Feed** shows YouTube subscriptions, liked videos, and playlists after you connect your own account.
- **Normal / Scroll** switches each feed between compact horizontal cards and a vertical, snap-scrolling view with inline playback. The two feeds remember their choices separately.
- **Agent status** changes from amber while an agent works to green when it completes. The player stays open and does not take focus from your coding tool.
- **Local bridge** accepts hook events on `127.0.0.1`. Prompt context and account tokens stay on your machine; video search and account feeds use YouTube services.

## Quick start

Requirements: macOS, Node.js 20 or newer, npm, and an agent with lifecycle hooks (or any tool that can call a local HTTP endpoint).

```bash
git clone https://github.com/git-akki/waitplay.git
cd waitplay
npm ci
npm start
```

In another terminal, check the bridge:

```bash
curl http://127.0.0.1:4545/health
```

WaitPlay starts in the lower-right corner. Smart Normal can use YouTube search without an account. For Smart Scroll, API-backed Smart cards, and My Feed, open **My Feed → Continue with Google** and grant read-only YouTube access. No API key or Google Cloud project is needed. See [YouTube account setup](docs/youtube-setup.md) for privacy and advanced options.

Google's verification of the shared OAuth app is pending. Until it is approved, Google may show an unverified-app warning and limit the number of accounts that can connect. You can use your own Desktop OAuth client from the advanced sign-in option.

## Connect your agent

From your WaitPlay checkout, run the command for your agent. It **prints** a config fragment with paths for this machine; merge the fragment into the indicated config file and restart the agent. It does not overwrite your existing hooks.

| Agent | Generate config | Guide |
| --- | --- | --- |
| Claude Code | `node scripts/print-hook-config.js claude` | [Claude Code](docs/agents/claude-code.md) |
| Codex CLI / desktop | `node scripts/print-hook-config.js codex` | [Codex](docs/agents/codex.md) |
| Gemini CLI | `node scripts/print-hook-config.js gemini` | [Gemini CLI](docs/agents/gemini-cli.md) |
| Antigravity CLI | `node scripts/print-hook-config.js antigravity` | [Antigravity](docs/agents/antigravity.md) |
| Grok Build TUI | `node scripts/print-hook-config.js grok-tui` | [Grok Build](docs/agents/grok-build.md) |
| Grok Agents Window | `node scripts/print-hook-config.js grok-window` | [Grok Build](docs/agents/grok-build.md) |
| Cursor | `node scripts/print-hook-config.js cursor` | [Cursor](docs/agents/cursor.md) |
| Another agent | POST to the bridge | [Any agent](docs/agents/other.md) |

See the [agent integration reference](docs/agent-integration.md) for the event protocol, payloads, and local privacy boundary. WaitPlay hooks fail open: if the app is closed, your agent continues normally.

## Try it without an agent

```bash
curl -X POST http://127.0.0.1:4545/thinking \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"Build a personalized news feed with React","source":"demo"}'
curl -X POST http://127.0.0.1:4545/done \
  -H 'Content-Type: application/json' \
  -d '{"source":"demo"}'
```

## Development

```bash
npm ci
npm test
npm start
```

Start with [AGENTS.md](AGENTS.md) for the architecture and agent contribution rules, [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow, and [SECURITY.md](SECURITY.md) for reporting security issues. Licensed under [MIT](LICENSE).

[WaitPlay site](https://www.buildwithakash.in/waitplay/) · [Privacy policy](https://www.buildwithakash.in/waitplay/privacy)

## Current limits

- WaitPlay is built and checked on macOS. There is no packaged download yet; run it from source.
- Google's API does not expose the algorithmic YouTube Home feed or Watch Later to this app.
- Search and playback depend on YouTube availability and account/video permissions. Some videos cannot play inline; use the video's open action when needed.
