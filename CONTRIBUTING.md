# Contributing

Thanks for helping improve WaitPlay. It is currently developed and tested on
macOS with Node.js 22 and Electron.

1. Open an issue describing the bug or improvement.
2. Fork the repository and make a focused change.
3. Run `npm ci` and `npm test`. For UI or playback changes, also run `npm start`
   and check both Normal and Scroll in Smart and My Feed.
4. Open a pull request with the behavior changed and how you verified it.

For new agent integrations, add a guide in `docs/`, include its config generator
entry, and test the hook adapter with a sample event. Keep credentials and
transcripts out of issues and pull requests.
