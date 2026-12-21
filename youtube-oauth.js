const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { shell } = require('electron');

const OAUTH_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const OAUTH_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const OAUTH_TIMEOUT_MS = 3 * 60 * 1000;
const FEED_CACHE_TTL_MS = 5 * 60 * 1000;

async function mapSettledWithLimit(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const run = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      try {
        results[index] = { status: 'fulfilled', value: await worker(items[index], index) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, run));
  return results;
}

function base64UrlEncode(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createPkcePair() {
  const verifier = base64UrlEncode(crypto.randomBytes(32));
  const challenge = base64UrlEncode(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeHtml(value) {
  return String(value || '').replace(/&(?:amp|quot|lt|gt|#39|#x27);/gi, (entity) => ({
    '&amp;': '&', '&quot;': '"', '&lt;': '<', '&gt;': '>', '&#39;': "'", '&#x27;': "'",
  })[entity.toLowerCase()] || entity);
}

function parseIsoDuration(iso) {
  if (typeof iso !== 'string') return '';
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return '';
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function pickThumbnail(thumbnails) {
  if (!thumbnails || typeof thumbnails !== 'object') return '';
  return (
    thumbnails.high?.url ||
    thumbnails.standard?.url ||
    thumbnails.medium?.url ||
    thumbnails.default?.url ||
    ''
  );
}

class YouTubeOAuthService {
  constructor(userDataPath, { publicClientId = '' } = {}) {
    this.publicClientId = String(publicClientId || '').trim();
    this.storePath = path.join(userDataPath, 'waitplay-oauth.json');
    this.cachePath = path.join(userDataPath, 'waitplay-feed-cache.json');
    this.store = this._loadStore();
    this.activeCallbackServer = null;
    this.activeAuthTimer = null;
    this.cache = this._loadCache();
    this.etags = new Map();
  }

  _loadCache() {
    const map = new Map();
    try {
      const raw = fs.readFileSync(this.cachePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object' && typeof v.timestamp === 'number' && v.data) {
            map.set(k, { timestamp: v.timestamp, data: v.data });
          }
        }
      }
    } catch {
      // Fresh cache
    }
    return map;
  }

  _saveCache() {
    try {
      const obj = {};
      for (const [k, v] of this.cache.entries()) {
        obj[k] = v;
      }
      fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
      fs.writeFileSync(this.cachePath, JSON.stringify(obj), {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch {
      // Non-fatal
    }
  }

  _clearCache() {
    this.cache.clear();
    this.etags.clear();
    try {
      if (fs.existsSync(this.cachePath)) fs.unlinkSync(this.cachePath);
    } catch {
      // Non-fatal
    }
  }

  _loadStore() {
    try {
      const raw = fs.readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          clientId: typeof parsed.clientId === 'string' ? parsed.clientId : '',
          clientSecret: typeof parsed.clientSecret === 'string' ? parsed.clientSecret : '',
          accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : '',
          refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : '',
          expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
          channel: parsed.channel && typeof parsed.channel === 'object' ? parsed.channel : null,
        };
      }
    } catch {
      // No saved credentials yet
    }
    return {
      clientId: '',
      clientSecret: '',
      accessToken: '',
      refreshToken: '',
      expiresAt: 0,
      channel: null,
    };
  }

  _saveStore() {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    fs.writeFileSync(this.storePath, JSON.stringify(this.store, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  getAuthStatus() {
    const clientId = this.store.clientId || this.publicClientId;
    return {
      hasCredentials: Boolean(clientId),
      clientId,
      usingPublicClient: Boolean(this.publicClientId && !this.store.clientId),
      hasPublicClient: Boolean(this.publicClientId),
      hasClientSecret: Boolean(this.store.clientSecret),
      signedIn: Boolean(this.store.refreshToken || this.store.accessToken),
      channel: this.store.channel,
      authInProgress: Boolean(this.activeCallbackServer),
    };
  }

  saveCredentials({ clientId, clientSecret }) {
    const cleanId = String(clientId || '').trim();
    const cleanSecret = String(clientSecret || '').trim();
    if (!cleanId) {
      throw new Error('Client ID is required.');
    }
    if (cleanId !== this.store.clientId) {
      this.cancelActiveSignIn();
      this._clearCache();
      this.store.accessToken = '';
      this.store.refreshToken = '';
      this.store.expiresAt = 0;
      this.store.channel = null;
    }
    this.store.clientId = cleanId;
    if (cleanSecret) {
      this.store.clientSecret = cleanSecret;
    } else if (clientSecret === '') {
      this.store.clientSecret = '';
    }
    this._saveStore();
    return this.getAuthStatus();
  }

  importClientSecretJson(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const config = parsed.installed || parsed.web || parsed;
    const clientId = String(config.client_id || config.clientId || '').trim();
    const clientSecret = String(config.client_secret || config.clientSecret || '').trim();

    if (!clientId) {
      throw new Error('Selected JSON file does not contain a Google OAuth client_id.');
    }
    if (parsed.web && !parsed.installed) {
      throw new Error('This looks like a Web OAuth client. Create a "Desktop app" OAuth Client ID in Google Cloud Console.');
    }

    if (clientId !== this.store.clientId) {
      this.cancelActiveSignIn();
      this._clearCache();
      this.store.accessToken = '';
      this.store.refreshToken = '';
      this.store.expiresAt = 0;
      this.store.channel = null;
    }
    this.store.clientId = clientId;
    this.store.clientSecret = clientSecret;
    this._saveStore();
    return this.getAuthStatus();
  }

  cancelActiveSignIn() {
    if (this.activeAuthTimer) {
      clearTimeout(this.activeAuthTimer);
      this.activeAuthTimer = null;
    }
    if (this.activeCallbackServer) {
      try {
        this.activeCallbackServer.close();
      } catch {
        // ignore
      }
      this.activeCallbackServer = null;
    }
  }

  signOut({ clearCredentials = false } = {}) {
    this.cancelActiveSignIn();
    this._clearCache();
    this.store.accessToken = '';
    this.store.refreshToken = '';
    this.store.expiresAt = 0;
    this.store.channel = null;
    if (clearCredentials) {
      this.store.clientId = '';
      this.store.clientSecret = '';
    }
    this._saveStore();
    return this.getAuthStatus();
  }

  async _exchangeToken(params) {
    const body = new URLSearchParams(params);
    const res = await fetch(OAUTH_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = data.error_description || data.error || `HTTP ${res.status}`;
      throw new Error(`Google OAuth token error: ${detail}`);
    }
    return data;
  }

  async startSignIn() {
    const clientId = this.store.clientId || this.publicClientId;
    if (!clientId) {
      throw new Error('Add your Google Desktop OAuth Client ID first.');
    }

    this.cancelActiveSignIn();

    const { verifier, challenge } = createPkcePair();
    const state = base64UrlEncode(crypto.randomBytes(16));

    return new Promise((resolve, reject) => {
      let finished = false;

      const finish = (err, result) => {
        if (finished) return;
        finished = true;
        this.cancelActiveSignIn();
        if (err) {
          reject(err);
        } else {
          resolve(result);
        }
      };

      const renderCallbackPage = (title, message, ok) => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>WaitPlay</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif; background: #111214; color: #f3f4f6; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
      .card { background: #181a1f; border: 1px solid ${ok ? '#10b981' : '#ef4444'}; border-radius: 14px; padding: 28px 32px; max-width: 380px; text-align: center; }
      h1 { font-size: 18px; margin: 0 0 8px; }
      p { font-size: 13.5px; color: #9ca3af; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
    </div>
  </body>
</html>`;

      const server = http.createServer(async (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/oauth/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
          return;
        }

        const oauthError = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');

        if (oauthError) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackPage(
              'Sign-in canceled',
              `Google returned: ${oauthError}. You can close this tab.`,
              false
            )
          );
          finish(new Error(`Google sign-in failed: ${oauthError}`));
          return;
        }

        if (!code || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackPage(
              'Invalid OAuth callback',
              'State verification failed or authorization code was missing.',
              false
            )
          );
          finish(new Error('Invalid OAuth callback state or missing code.'));
          return;
        }

        try {
          const address = server.address();
          const redirectUri = `http://127.0.0.1:${address.port}/oauth/callback`;
          const tokenParams = {
            client_id: clientId,
            code,
            code_verifier: verifier,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
          };
          if (this.store.clientId && this.store.clientSecret) {
            tokenParams.client_secret = this.store.clientSecret;
          }

          const tokens = await this._exchangeToken(tokenParams);
          this.store.accessToken = tokens.access_token || '';
          if (tokens.refresh_token) {
            this.store.refreshToken = tokens.refresh_token;
          }
          const expiresIn = Number(tokens.expires_in || 3600);
          this.store.expiresAt = Date.now() + expiresIn * 1000;
          this._clearCache();
          this._saveStore();

          // Best-effort profile lookup for display chip
          try {
            const channel = await this._fetchMyChannel();
            this.store.channel = channel;
            this._saveStore();
          } catch {
            // Non-fatal; feed calls will surface API errors if API isn't enabled
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackPage(
              'Connected to WaitPlay',
              'You can close this tab and return to WaitPlay.',
              true
            )
          );
          finish(null, this.getAuthStatus());
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackPage(
              'Sign-in error',
              err && err.message ? err.message : 'Token exchange failed.',
              false
            )
          );
          finish(err);
        }
      });

      server.on('error', (err) => {
        finish(err);
      });

      server.listen(0, '127.0.0.1', () => {
        this.activeCallbackServer = server;
        const address = server.address();
        const redirectUri = `http://127.0.0.1:${address.port}/oauth/callback`;

        const authUrl = new URL(OAUTH_AUTH_ENDPOINT);
        authUrl.searchParams.set('client_id', clientId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', OAUTH_SCOPE);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('code_challenge', challenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        authUrl.searchParams.set('state', state);

        this.activeAuthTimer = setTimeout(() => {
          finish(new Error('Sign-in timed out after 3 minutes.'));
        }, OAUTH_TIMEOUT_MS);

        shell.openExternal(authUrl.toString()).catch((err) => {
          finish(err);
        });
      });
    });
  }

  async _getValidAccessToken() {
    if (this.store.accessToken && Date.now() < this.store.expiresAt - 60_000) {
      return this.store.accessToken;
    }

    if (!this.store.refreshToken) {
      throw new Error('NOT_SIGNED_IN');
    }

    const tokenParams = {
      client_id: this.store.clientId || this.publicClientId,
      grant_type: 'refresh_token',
      refresh_token: this.store.refreshToken,
    };
    if (this.store.clientId && this.store.clientSecret) {
      tokenParams.client_secret = this.store.clientSecret;
    }

    try {
      const tokens = await this._exchangeToken(tokenParams);
      this.store.accessToken = tokens.access_token || '';
      const expiresIn = Number(tokens.expires_in || 3600);
      this.store.expiresAt = Date.now() + expiresIn * 1000;
      this._saveStore();
      return this.store.accessToken;
    } catch (err) {
      if (String(err.message || '').includes('invalid_grant')) {
        this.signOut({ clearCredentials: false });
        throw new Error('Session expired. Please sign in again.');
      }
      throw err;
    }
  }

  async _youtubeGet(endpoint, params = {}) {
    const token = await this._getValidAccessToken();
    const url = new URL(`${YOUTUBE_API_BASE}${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }

    const reqKey = url.toString();
    const headers = {
      Authorization: `Bearer ${token}`,
    };
    const prevEtag = this.etags.get(reqKey);
    if (prevEtag && prevEtag.etag) {
      headers['If-None-Match'] = prevEtag.etag;
    }

    const res = await fetch(reqKey, { headers });
    if (res.status === 304 && prevEtag && prevEtag.data) {
      return prevEtag.data;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        data?.error?.message ||
        `YouTube API error (${res.status})`;
      throw new Error(message);
    }

    const newEtag = res.headers && typeof res.headers.get === 'function' ? res.headers.get('etag') : null;
    if (newEtag) {
      this.etags.set(reqKey, { etag: newEtag, data });
    }
    return data;
  }

  async _fetchMyChannel() {
    const data = await this._youtubeGet('/channels', {
      part: 'snippet',
      mine: 'true',
    });
    const item = data.items?.[0];
    if (!item) return null;
    return {
      id: item.id,
      title: item.snippet?.title || '',
      thumbnail: pickThumbnail(item.snippet?.thumbnails),
    };
  }

  _getCached(key, forceRefresh) {
    if (forceRefresh) return null;
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > FEED_CACHE_TTL_MS) {
      return null; // Keep entry in map so _getStaleCached can serve it on API error
    }
    return entry.data;
  }

  _getStaleCached(key) {
    const entry = this.cache.get(key);
    return entry ? entry.data : null;
  }

  _setCached(key, data) {
    this.cache.set(key, { timestamp: Date.now(), data });
    this._saveCache();
    return data;
  }

  async _withStaleFallback(cacheKey, loader) {
    try {
      return await loader();
    } catch (err) {
      const msg = String(err && err.message ? err.message : '');
      if (msg.includes('Session expired') || msg === 'NOT_SIGNED_IN') {
        throw err;
      }
      const stale = this._getStaleCached(cacheKey);
      if (stale) {
        return { ...stale, stale: true, error: msg };
      }
      throw err;
    }
  }

  async _enrichDurations(videos) {
    const ids = [...new Set(videos.map((v) => v.id).filter(Boolean))].slice(0, 50);
    if (ids.length === 0) return videos;
    try {
      const data = await this._youtubeGet('/videos', {
        part: 'contentDetails',
        id: ids.join(','),
      });
      const map = new Map();
      for (const item of data.items || []) {
        map.set(item.id, parseIsoDuration(item.contentDetails?.duration));
      }
      return videos.map((video) => ({
        ...video,
        duration: map.get(video.id) || video.duration || '',
      }));
    } catch {
      return videos;
    }
  }

  async getSubscriptionsFeed({ forceRefresh = false } = {}) {
    const cacheKey = 'subscriptions';
    const cached = this._getCached(cacheKey, forceRefresh);
    if (cached) return cached;

    return this._withStaleFallback(cacheKey, async () => {
      const subs = await this._youtubeGet('/subscriptions', {
        part: 'snippet',
        mine: 'true',
        maxResults: 24,
        order: 'relevance',
      });

      const channelIds = (subs.items || [])
        .map((item) => item.snippet?.resourceId?.channelId)
        .filter((id) => typeof id === 'string' && id.startsWith('UC'))
        .slice(0, 24);

      const results = await mapSettledWithLimit(
        channelIds, 4, (channelId) => {
          const uploadsPlaylistId = `UU${channelId.slice(2)}`;
          return this._youtubeGet('/playlistItems', {
            part: 'snippet,contentDetails',
            playlistId: uploadsPlaylistId,
            maxResults: 2,
          });
        }
      );

      const videos = [];
      const seen = new Set();
      for (const result of results) {
        if (result.status !== 'fulfilled') continue;
        for (const item of result.value.items || []) {
          const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
          if (!videoId || seen.has(videoId)) continue;
          seen.add(videoId);
          videos.push({
            id: videoId,
            title: item.snippet?.title || 'Untitled video',
            description: item.snippet?.description || '',
            channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || '',
            publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
            thumbnail: pickThumbnail(item.snippet?.thumbnails),
            duration: '',
          });
        }
      }

      videos.sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());
      const enriched = await this._enrichDurations(videos.slice(0, 30));
      return this._setCached(cacheKey, { items: enriched });
    });
  }

  async getSmartSearch(query, { filter = 'short', latest = true, forceRefresh = false } = {}) {
    const cleanQuery = String(query || '').trim().slice(0, 160);
    if (!cleanQuery) return { items: [] };
    const cleanFilter = ['short', 'shorts', 'all'].includes(filter) ? filter : 'short';
    const cacheKey = `smart:${cleanFilter}:${latest ? 'latest' : 'any'}:${cleanQuery.toLowerCase()}`;
    const cacheEntry = this.cache.get(cacheKey);
    const cached = !forceRefresh && cacheEntry && Date.now() - cacheEntry.timestamp < 30 * 60 * 1000
      ? cacheEntry.data : null;
    if (cached) return {
      ...cached,
      items: (cached.items || []).map((video) => ({ ...video, title: decodeHtml(video.title) })),
    };

    return this._withStaleFallback(cacheKey, async () => {
      const params = {
        part: 'snippet',
        q: cleanFilter === 'shorts' ? `${cleanQuery} shorts` : cleanQuery,
        type: 'video',
        maxResults: 25,
        order: 'relevance',
      };
      if (cleanFilter !== 'all') params.videoDuration = 'short';
      if (latest) params.publishedAfter = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
      const data = await this._youtubeGet('/search', params);
      const videos = (data.items || []).map((item) => ({
        id: item.id?.videoId || '',
        title: decodeHtml(item.snippet?.title) || 'Untitled video',
        description: decodeHtml(item.snippet?.description) || '',
        channelTitle: item.snippet?.channelTitle || '',
        publishedAt: item.snippet?.publishedAt || '',
        thumbnail: pickThumbnail(item.snippet?.thumbnails),
        duration: '',
      })).filter((video) => video.id);
      const enriched = await this._enrichDurations(videos);
      const result = this._setCached(cacheKey, { items: enriched });
      // Keep search cache bounded as users explore many topics.
      const smartKeys = [...this.cache.keys()].filter((key) => key.startsWith('smart:'));
      for (const oldKey of smartKeys.slice(0, Math.max(0, smartKeys.length - 20))) this.cache.delete(oldKey);
      if (smartKeys.length > 20) this._saveCache();
      return result;
    });
  }

  async getLikedVideos({ forceRefresh = false } = {}) {
    const cacheKey = 'liked';
    const cached = this._getCached(cacheKey, forceRefresh);
    if (cached) return cached;

    return this._withStaleFallback(cacheKey, async () => {
      const data = await this._youtubeGet('/videos', {
        part: 'snippet,contentDetails',
        myRating: 'like',
        maxResults: 25,
      });

      const items = (data.items || []).map((item) => ({
        id: item.id,
        title: item.snippet?.title || 'Untitled video',
        description: item.snippet?.description || '',
        channelTitle: item.snippet?.channelTitle || '',
        publishedAt: item.snippet?.publishedAt || '',
        thumbnail: pickThumbnail(item.snippet?.thumbnails),
        duration: parseIsoDuration(item.contentDetails?.duration),
      }));

      return this._setCached(cacheKey, { items });
    });
  }

  async getPlaylists({ forceRefresh = false } = {}) {
    const cacheKey = 'playlists';
    const cached = this._getCached(cacheKey, forceRefresh);
    if (cached) return cached;

    return this._withStaleFallback(cacheKey, async () => {
      const data = await this._youtubeGet('/playlists', {
        part: 'snippet,contentDetails',
        mine: 'true',
        maxResults: 25,
      });

      const items = (data.items || []).map((item) => ({
        id: item.id,
        title: item.snippet?.title || 'Untitled playlist',
        itemCount: item.contentDetails?.itemCount ?? 0,
        thumbnail: pickThumbnail(item.snippet?.thumbnails),
      }));

      return this._setCached(cacheKey, { items });
    });
  }

  async getPlaylistItems(playlistId, { forceRefresh = false } = {}) {
    const cleanId = String(playlistId || '').trim();
    if (!cleanId) {
      throw new Error('Playlist ID is required.');
    }
    const cacheKey = `playlist:${cleanId}`;
    const cached = this._getCached(cacheKey, forceRefresh);
    if (cached) return cached;

    return this._withStaleFallback(cacheKey, async () => {
      const data = await this._youtubeGet('/playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: cleanId,
        maxResults: 25,
      });

      const videos = (data.items || [])
        .map((item) => {
          const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
          if (!videoId) return null;
          return {
            id: videoId,
            title: item.snippet?.title || 'Untitled video',
            description: item.snippet?.description || '',
            channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || '',
            publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
            thumbnail: pickThumbnail(item.snippet?.thumbnails),
            duration: '',
          };
        })
        .filter((v) => v && v.title !== 'Deleted video' && v.title !== 'Private video');

      const enriched = await this._enrichDurations(videos);
      return this._setCached(cacheKey, { items: enriched });
    });
  }
}

module.exports = { YouTubeOAuthService, mapSettledWithLimit };
