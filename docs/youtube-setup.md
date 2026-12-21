# Connect your YouTube account

Open **My Feed** and choose **Continue with Google**. Sign in with your own Google account and approve WaitPlay's read-only YouTube permission. WaitPlay uses its public Desktop OAuth client ID; you do **not** need an API key, client secret, or Google Cloud project.

Smart Normal can use YouTube search without signing in. Smart Scroll, API-backed Smart cards, and My Feed require sign-in. My Feed shows subscriptions, liked videos, and playlists. The YouTube Data API does not provide the algorithmic Home feed or Watch Later to this app.

WaitPlay opens your default browser for authorization and returns through a loopback callback. Your access and refresh tokens, feed cache, and local profile are stored on your computer, outside the repository. See the [privacy policy](https://git-akki.github.io/waitplay/privacy.html).

## Advanced: use your own Google Cloud project

In the sign-in screen, choose **Use your own Google client**. Create a Desktop OAuth client in [Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com), enable YouTube Data API v3, and import the client JSON or enter its client ID. Your own client uses your own API quota. The client secret is optional in this app.

Never commit the downloaded OAuth JSON or local token store. WaitPlay's shared client is in production, but Google's verification is pending. Google may show an unverified-app warning and cap access until approval. If the shared client is unavailable, use your own Desktop OAuth client.
