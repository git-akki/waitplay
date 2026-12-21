# Security and privacy

WaitPlay receives prompt context from local agent hooks to choose a topic. The
bridge listens on `127.0.0.1`; prompt and interest-profile data remain on the
machine unless the user chooses a YouTube search or connects a YouTube account.
YouTube search terms, video requests, and OAuth authorization then go to Google.

The app saves OAuth credentials and tokens under Electron's local `userData`
directory, outside this repository. Do not attach those files or raw agent
transcripts to a public issue.

To report a vulnerability, use GitHub's private **Report a vulnerability**
feature for this repository if available, or contact the maintainer privately
through the profile linked on the repository. Include reproduction steps and
the affected version; do not post exploitable details in a public issue first.
