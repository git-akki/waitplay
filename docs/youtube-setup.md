# Connect your YouTube account

Smart Normal can fall back to YouTube search without an account. Smart Scroll, API-backed Smart cards, and My Feed require a connected YouTube account. Each person running the current source version sets up **their own Google Cloud project and Desktop OAuth client**. They do not need your client ID, client secret, or API key.

To connect an account:

1. In [Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com), select or create a project and enable **YouTube Data API v3**.
2. Configure the OAuth consent screen. For a personal project in testing, add your account as a test user.
3. Create an OAuth client ID with application type **Desktop app** and download its JSON.
4. In WaitPlay, open **My Feed**, select **Import Desktop OAuth JSON**, then **Sign in in Browser**.

The sign-in flow opens your default browser and returns to a loopback callback. WaitPlay stores its refresh token in Electron's local `userData` directory, not in this repository. Never commit the downloaded OAuth JSON or token store.

WaitPlay uses the OAuth access token for YouTube API requests, so it does not ask for an API key. The Desktop client ID is required; the client secret is optional in this app. A future shared, one-click OAuth setup would require publishing and potentially verifying WaitPlay's Google consent screen. Do not publish your personal OAuth JSON as a shortcut.

My Feed uses subscriptions, liked videos, and playlists. The YouTube Data API does not provide the algorithmic Home feed or Watch Later to this app. API quotas and video permissions may affect results.
