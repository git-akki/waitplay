const { app, BrowserWindow, dialog, ipcMain, screen, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { YouTubeOAuthService } = require('./youtube-oauth');
const { clientId: publicGoogleClientId } = require('./public-oauth-client.json');
const { SmartContextEngine, isSameTopic } = require('./context-engine');

const BRIDGE_HOST = '127.0.0.1';
const BRIDGE_PORT = 4545;
const BRIDGE_LOCKFILE = path.join(os.homedir(), '.waitplay-bridge.json');
const MAX_BODY_BYTES = 1024 * 1024;
const STATE_SAVE_DEBOUNCE_MS = 400;
const PILL_WIDTH = 176;
const PILL_HEIGHT = 40;
const DEFAULT_CARD_WIDTH = 392;
const DEFAULT_CARD_HEIGHT = 540;
const MIN_CARD_WIDTH = 264;
const MIN_CARD_HEIGHT = 280;
const TERMINAL_TOP_OFFSET = 10;
const SCREEN_MARGIN = 16;
const YOUTUBE_PARTITION = 'persist:youtube';

let mainWindow = null;
let bridgeServer = null;
let activeBridgePort = BRIDGE_PORT;
let youtubeOAuth = null;
let contextEngine = null;
let stateStorePath = null;
let stateSaveTimer = null;

// Track multiple concurrent AI sessions so parallel agents don't clobber status
const activeSessions = new Map(); // conversationId -> { status, query, topic, updatedAt }
let bridgeEventVersion = 0;

// Dynamic Island state
let islandMode = 'card'; // 'pill' | 'card' | 'hidden'
let savedCardSize = { width: DEFAULT_CARD_WIDTH, height: DEFAULT_CARD_HEIGHT };
let anchorPoint = null; // { centerX, topY }
let isProgrammaticMove = false;
let springTimer = null;
let springState = null;

let aiState = {
  status: 'idle', // 'idle' | 'thinking' | 'done'
  lastQuery: '',
  lastSuggestions: [],
  lastTopic: 'general',
  lastPrompt: '',
  lastVideoUrl: '',
  activeThinkingCount: 0,
};

function loadPersistedState() {
  if (!stateStorePath) return;
  try {
    const raw = fs.readFileSync(stateStorePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    if (
      parsed.savedCardSize &&
      Number.isFinite(parsed.savedCardSize.width) &&
      Number.isFinite(parsed.savedCardSize.height)
    ) {
      savedCardSize = {
        width: Math.max(MIN_CARD_WIDTH, Math.round(parsed.savedCardSize.width)),
        height: Math.max(MIN_CARD_HEIGHT, Math.round(parsed.savedCardSize.height)),
      };
    }
    if (
      parsed.anchorPoint &&
      Number.isFinite(parsed.anchorPoint.centerX) &&
      Number.isFinite(parsed.anchorPoint.topY)
    ) {
      anchorPoint = {
        centerX: Math.round(parsed.anchorPoint.centerX),
        topY: Math.round(parsed.anchorPoint.topY),
      };
    }
    if (typeof parsed.lastQuery === 'string') aiState.lastQuery = parsed.lastQuery;
    if (Array.isArray(parsed.lastSuggestions)) aiState.lastSuggestions = parsed.lastSuggestions.slice(0, 3);
    if (typeof parsed.lastTopic === 'string') aiState.lastTopic = parsed.lastTopic;
    if (typeof parsed.lastVideoUrl === 'string') aiState.lastVideoUrl = parsed.lastVideoUrl;
  } catch {
    // Fresh state on first run or unreadable file
  }
}

function schedulePersistState() {
  if (!stateStorePath) return;
  if (stateSaveTimer) clearTimeout(stateSaveTimer);
  stateSaveTimer = setTimeout(() => {
    stateSaveTimer = null;
    try {
      const payload = {
        savedCardSize,
        anchorPoint,
        lastQuery: aiState.lastQuery,
        lastSuggestions: aiState.lastSuggestions,
        lastTopic: aiState.lastTopic,
        lastVideoUrl: aiState.lastVideoUrl,
        updatedAt: Date.now(),
      };
      fs.mkdirSync(path.dirname(stateStorePath), { recursive: true });
      fs.writeFileSync(stateStorePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }, STATE_SAVE_DEBOUNCE_MS);
}

function writeBridgeLockfile(port) {
  try {
    const payload = {
      host: BRIDGE_HOST,
      port,
      pid: process.pid,
      updatedAt: Date.now(),
    };
    fs.writeFileSync(BRIDGE_LOCKFILE, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal
  }
}

function removeBridgeLockfile() {
  try {
    const raw = fs.readFileSync(BRIDGE_LOCKFILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.pid === process.pid) {
      fs.unlinkSync(BRIDGE_LOCKFILE);
    }
  } catch {
    // Already removed or owned by another instance
  }
}

function getActiveThinkingCount() {
  let count = 0;
  for (const sessionInfo of activeSessions.values()) {
    if (sessionInfo.status === 'thinking') count += 1;
  }
  return count;
}

/**
 * Query the active/frontmost macOS window bounds so the Dynamic Island
 * anchors neatly to the top-center of the active terminal window.
 */
function getFrontmostWindowBounds() {
  if (process.platform !== 'darwin') return Promise.resolve(null);

  const script = `
tell application "System Events"
  set frontProc to first application process whose frontmost is true
  set procName to name of frontProc
  if procName is "Electron" or procName is "WaitPlay" then return ""
  if (count of windows of frontProc) is 0 then return ""
  set win to window 1 of frontProc
  set pos to position of win
  set sz to size of win
  return (item 1 of pos as string) & "," & (item 2 of pos as string) & "," & (item 1 of sz as string) & "," & (item 2 of sz as string)
end tell`;

  return new Promise((resolve) => {
    execFile('/usr/bin/osascript', ['-e', script], { timeout: 450 }, (err, stdout) => {
      if (err || !stdout) {
        resolve(null);
        return;
      }
      const parts = stdout.trim().split(',').map((n) => Number(n.trim()));
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
        resolve(null);
        return;
      }
      const [x, y, width, height] = parts;
      if (width < 200 || height < 120) {
        resolve(null);
        return;
      }
      resolve({ x, y, width, height });
    });
  });
}

function getWorkAreaForPoint(x, y) {
  const display =
    Number.isFinite(x) && Number.isFinite(y)
      ? screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) })
      : screen.getPrimaryDisplay();
  return display.workArea;
}

function computeAnchorFromWindow(winBounds) {
  if (winBounds) {
    const centerX = winBounds.x + winBounds.width / 2;
    const wa = getWorkAreaForPoint(centerX, winBounds.y + 40);
    const topY = Math.max(wa.y + 8, winBounds.y + TERMINAL_TOP_OFFSET);
    return { centerX, topY };
  }
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    centerX: wa.x + wa.width / 2,
    topY: wa.y + 12,
  };
}

function getBoundsForMode(mode, anchor = anchorPoint) {
  const a = anchor || computeAnchorFromWindow(null);
  const targetW = mode === 'pill' ? PILL_WIDTH : savedCardSize.width;
  const targetH = mode === 'pill' ? PILL_HEIGHT : savedCardSize.height;
  const wa = getWorkAreaForPoint(a.centerX, a.topY);

  const rawX = a.centerX - targetW / 2;
  const clampedX = Math.max(wa.x + SCREEN_MARGIN, Math.min(rawX, wa.x + wa.width - targetW - SCREEN_MARGIN));
  const clampedY = Math.max(wa.y + 6, Math.min(a.topY, wa.y + wa.height - targetH - SCREEN_MARGIN));

  return {
    x: Math.round(clampedX),
    y: Math.round(clampedY),
    width: Math.round(targetW),
    height: Math.round(targetH),
  };
}

function stopSpring() {
  if (springTimer) {
    clearInterval(springTimer);
    springTimer = null;
  }
  springState = null;
  isProgrammaticMove = false;
}

/**
 * Critically damped Apple-style spring animator for window bounds + opacity.
 * Always starts from live current values so mid-flight retargets stay seamless.
 */
function springWindowTo(targetBounds, targetOpacity, { response = 0.34, onComplete } = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const live = mainWindow.getBounds();
  const liveOpacity = mainWindow.getOpacity();

  if (!springState) {
    springState = {
      x: live.x, y: live.y, w: live.width, h: live.height, o: liveOpacity,
      vx: 0, vy: 0, vw: 0, vh: 0, vo: 0,
    };
  }

  const omega = (2 * Math.PI) / response;
  const zeta = 1.0; // critically damped: fluid, zero jittery overshoot
  let lastTs = Date.now();

  if (springTimer) clearInterval(springTimer);
  isProgrammaticMove = true;

  const stepSpring = (val, vel, target, dt) => {
    const force = (target - val) * omega * omega;
    const damp = 2 * zeta * omega * vel;
    const nextVel = vel + (force - damp) * dt;
    const nextVal = val + nextVel * dt;
    return [nextVal, nextVel];
  };

  springTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      stopSpring();
      return;
    }

    const now = Date.now();
    const dt = Math.min(0.032, Math.max(0.004, (now - lastTs) / 1000));
    lastTs = now;

    [springState.x, springState.vx] = stepSpring(springState.x, springState.vx, targetBounds.x, dt);
    [springState.y, springState.vy] = stepSpring(springState.y, springState.vy, targetBounds.y, dt);
    [springState.w, springState.vw] = stepSpring(springState.w, springState.vw, targetBounds.width, dt);
    [springState.h, springState.vh] = stepSpring(springState.h, springState.vh, targetBounds.height, dt);
    [springState.o, springState.vo] = stepSpring(springState.o, springState.vo, targetOpacity, dt);

    const clampedOpacity = Math.max(0, Math.min(1, springState.o));
    mainWindow.setBounds(
      {
        x: Math.round(springState.x),
        y: Math.round(springState.y),
        width: Math.max(PILL_WIDTH, Math.round(springState.w)),
        height: Math.max(PILL_HEIGHT, Math.round(springState.h)),
      },
      false
    );
    mainWindow.setOpacity(clampedOpacity);

    const settled =
      Math.abs(targetBounds.x - springState.x) < 0.8 &&
      Math.abs(targetBounds.y - springState.y) < 0.8 &&
      Math.abs(targetBounds.width - springState.w) < 0.8 &&
      Math.abs(targetBounds.height - springState.h) < 0.8 &&
      Math.abs(targetOpacity - springState.o) < 0.015;

    if (settled) {
      mainWindow.setBounds(targetBounds, false);
      mainWindow.setOpacity(targetOpacity);
      stopSpring();
      if (onComplete) onComplete();
    }
  }, 16);
}

function setWindowMode(nextMode, { refreshAnchor = false, showInactive = true, dissolve = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const notifyRenderer = (mode) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('waitplay:island-mode', mode);
    }
  };

  if (nextMode === 'hidden') {
    islandMode = 'hidden';
    mainWindow.webContents.send('waitplay:pause-media');
    const pillTarget = getBoundsForMode('pill', anchorPoint);
    const dissolveTarget = { ...pillTarget, y: Math.max(0, pillTarget.y - (dissolve ? 10 : 0)) };
    mainWindow.setResizable(false);
    springWindowTo(dissolveTarget, 0, {
      response: 0.28,
      onComplete: () => {
        if (!mainWindow || mainWindow.isDestroyed() || islandMode !== 'hidden') return;
        mainWindow.hide();
        mainWindow.setOpacity(1);
        notifyRenderer('hidden');
      },
    });
    return;
  }

  if (refreshAnchor) {
    anchorPoint = computeAnchorFromWindow(refreshAnchor === true ? null : refreshAnchor);
  }

  const targetBounds = getBoundsForMode(nextMode, anchorPoint);
  const wasHidden = !mainWindow.isVisible();
  islandMode = nextMode;

  if (nextMode === 'pill') {
    mainWindow.webContents.send('waitplay:pause-media');
    mainWindow.setMinimumSize(PILL_WIDTH, PILL_HEIGHT);
    mainWindow.setResizable(false);
  } else {
    mainWindow.setMinimumSize(MIN_CARD_WIDTH, MIN_CARD_HEIGHT);
    mainWindow.setResizable(true);
  }

  notifyRenderer(nextMode);

  if (wasHidden) {
    const startPill = getBoundsForMode('pill', anchorPoint);
    isProgrammaticMove = true;
    mainWindow.setBounds({ ...startPill, y: Math.max(0, startPill.y - 12) }, false);
    mainWindow.setOpacity(0);
    springState = {
      x: startPill.x,
      y: Math.max(0, startPill.y - 12),
      w: startPill.width,
      h: startPill.height,
      o: 0,
      vx: 0, vy: 0, vw: 0, vh: 0, vo: 0,
    };
    if (showInactive) {
      mainWindow.showInactive();
    } else {
      mainWindow.show();
    }
  }

  springWindowTo(targetBounds, 1, {
    response: nextMode === 'card' ? 0.36 : 0.30,
  });
}

function configureYouTubeSession() {
  const ytSession = session.fromPartition(YOUTUBE_PARTITION);
  const defaultUA = ytSession.getUserAgent();
  const cleanUA = defaultUA
    .replace(/\s*Electron\/[\d.]+\s*/gi, ' ')
    .replace(/\s*waitplay\/[\d.]+\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  ytSession.setUserAgent(cleanUA);

  // Keep Client Hints consistent with the cleaned UA (avoid advertising "Electron")
  ytSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://*.youtube.com/*', 'https://*.googlevideo.com/*', 'https://*.ytimg.com/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase() === 'sec-ch-ua' && typeof headers[key] === 'string') {
          headers[key] = headers[key]
            .split(',')
            .map((part) => part.trim())
            .filter((part) => !/electron/i.test(part))
            .join(', ');
        }
      }
      callback({ requestHeaders: headers });
    }
  );
}

function createWindow({ startMode = 'card', winBounds = null } = {}) {
  anchorPoint = computeAnchorFromWindow(winBounds);
  const initialBounds = getBoundsForMode(startMode, anchorPoint);

  mainWindow = new BrowserWindow({
    ...initialBounds,
    minWidth: MIN_CARD_WIDTH,
    minHeight: MIN_CARD_HEIGHT,
    frame: false,
    transparent: true,
    roundedCorners: true,
    vibrancy: 'under-window',
    visualEffectState: 'active',
    resizable: startMode === 'card',
    alwaysOnTop: true,
    skipTaskbar: false,
    hasShadow: true,
    backgroundColor: '#00000000',
    title: 'WaitPlay',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') {
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.on('moved', () => {
    if (isProgrammaticMove || !mainWindow || mainWindow.isDestroyed()) return;
    const b = mainWindow.getBounds();
    anchorPoint = { centerX: b.x + b.width / 2, topY: b.y };
    schedulePersistState();
  });

  mainWindow.on('resized', () => {
    if (isProgrammaticMove || islandMode !== 'card' || !mainWindow || mainWindow.isDestroyed()) return;
    const b = mainWindow.getBounds();
    if (b.width >= MIN_CARD_WIDTH && b.height >= MIN_CARD_HEIGHT) {
      savedCardSize = { width: b.width, height: b.height };
      anchorPoint = { centerX: b.x + b.width / 2, topY: b.y };
      schedulePersistState();
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('waitplay:state', {
      ...aiState,
      islandMode: startMode,
      bridgePort: activeBridgePort,
    });
    setWindowMode(startMode, { showInactive: false });
  });

  mainWindow.on('closed', () => {
    stopSpring();
    mainWindow = null;
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const body = JSON.parse(raw);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          reject(new Error('INVALID_JSON_BODY'));
          return;
        }
        resolve(body);
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

function startBridgeServer() {
  bridgeServer = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${BRIDGE_HOST}:${BRIDGE_PORT}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        status: 'running',
        islandMode,
        port: activeBridgePort,
        activeThinkingCount: getActiveThinkingCount(),
      });
      return;
    }

    const embedMatch = req.method === 'GET' && url.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})$/);
    if (embedMatch) {
      const muted = url.searchParams.get('muted') !== '0';
      const videoId = embedMatch[1];
      const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="https://www.youtube.com/embed/${videoId}?autoplay=1&playsinline=1&mute=${muted ? '1' : '0'}" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="origin" allowfullscreen title="YouTube video"></iframe></body></html>`;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'origin',
        'Content-Security-Policy': "default-src 'none'; frame-src https://www.youtube.com; style-src 'unsafe-inline'",
      });
      res.end(html);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/thinking') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const status = err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        sendJson(res, status, { ok: false, error: err ? err.message : 'BAD_REQUEST' });
        return;
      }

      const prompt = typeof body.prompt === 'string' ? body.prompt : '';
      const eventVersion = ++bridgeEventVersion;
      const conversationId = typeof body.conversationId === 'string' && body.conversationId.trim()
        ? body.conversationId.trim()
        : 'default';
      const recentPrompts = Array.isArray(body.recentPrompts) ? body.recentPrompts : [];
      const cwd = typeof body.cwd === 'string' ? body.cwd : '';

      const prevQuery = aiState.lastQuery;
      const contextResult = contextEngine.ingest({
        prompt,
        conversationId,
        recentPrompts,
        cwd,
      });
      const query = contextResult.query;
      const suggestions = Array.isArray(contextResult.suggestions) ? contextResult.suggestions : [query];
      const sameTopic = isSameTopic(prevQuery, query);

      activeSessions.set(conversationId, {
        status: 'thinking',
        query,
        topic: contextResult.topic,
        updatedAt: Date.now(),
      });
      const activeThinkingCount = getActiveThinkingCount();

      aiState = {
        ...aiState,
        status: 'thinking',
        lastQuery: query,
        lastSuggestions: suggestions,
        lastTopic: contextResult.topic,
        lastPrompt: prompt.slice(0, 240),
        activeThinkingCount,
      };
      schedulePersistState();

      // Respond to hook immediately so it never waits on osascript
      sendJson(res, 200, {
        ok: true,
        query,
        suggestions,
        topic: contextResult.topic,
        sameTopic,
        usedPromptCount: contextResult.usedPromptCount,
        activeThinkingCount,
      });

      // Anchor dynamically to the active terminal window, then morph straight out
      const winBounds = await getFrontmostWindowBounds();
      if (eventVersion !== bridgeEventVersion) return;
      if (mainWindow && !mainWindow.isDestroyed()) {
        setWindowMode('card', {
          refreshAnchor: winBounds || (anchorPoint ? false : true),
          showInactive: true,
        });
        mainWindow.webContents.send('waitplay:thinking', {
          query,
          suggestions,
          topic: contextResult.topic,
          sameTopic,
          prompt: aiState.lastPrompt,
          conversationId,
          activeThinkingCount,
        });
      } else {
        createWindow({ startMode: 'card', winBounds });
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/done') {
      ++bridgeEventVersion;
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch {
        body = {};
      }
      const conversationId = typeof body.conversationId === 'string' && body.conversationId.trim()
        ? body.conversationId.trim()
        : '';

      if (conversationId && activeSessions.has(conversationId)) {
        activeSessions.set(conversationId, {
          ...activeSessions.get(conversationId),
          status: 'done',
          updatedAt: Date.now(),
        });
      } else if (!conversationId) {
        // Legacy caller without conversationId marks all active sessions done
        for (const [id, info] of activeSessions.entries()) {
          activeSessions.set(id, { ...info, status: 'done', updatedAt: Date.now() });
        }
      }

      const activeThinkingCount = getActiveThinkingCount();
      const nextStatus = activeThinkingCount > 0 ? 'thinking' : 'done';
      aiState = {
        ...aiState,
        status: nextStatus,
        activeThinkingCount,
      };
      schedulePersistState();

      if (mainWindow && !mainWindow.isDestroyed() && nextStatus === 'done') {
        mainWindow.webContents.send('waitplay:done', {
          query: aiState.lastQuery,
          activeThinkingCount,
        });
      }

      sendJson(res, 200, { ok: true, status: nextStatus, activeThinkingCount });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
  });

  let triedFallbackPort = false;
  bridgeServer.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && !triedFallbackPort) {
      triedFallbackPort = true;
      console.warn(`[WaitPlay] Port ${BRIDGE_PORT} busy; falling back to an available local port.`);
      bridgeServer.listen(0, BRIDGE_HOST);
      return;
    }
    console.error(`[WaitPlay] Bridge server error on ${BRIDGE_HOST}:${activeBridgePort}:`, err.message);
  });

  bridgeServer.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
    const addr = bridgeServer.address();
    activeBridgePort = addr && typeof addr === 'object' ? addr.port : BRIDGE_PORT;
    writeBridgeLockfile(activeBridgePort);
    console.log(`[WaitPlay] Bridge server listening on http://${BRIDGE_HOST}:${activeBridgePort}`);
  });
}

app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;

  contents.on('render-process-gone', (_e, details) => {
    console.warn('[WaitPlay] Webview render process gone:', details && details.reason);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('waitplay:webview-recover', {
        reason: details && details.reason ? details.reason : 'crashed',
      });
    }
  });

  contents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === 'accounts.google.com' || parsed.hostname.endsWith('.google.com')) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 460,
            height: 620,
            parent: mainWindow || undefined,
            webPreferences: {
              partition: YOUTUBE_PARTITION,
              nodeIntegration: false,
              contextIsolation: true,
            },
          },
        };
      }
      if (parsed.hostname.endsWith('youtube.com')) {
        contents.loadURL(url);
      }
    } catch {
      // ignore malformed URLs
    }
    return { action: 'deny' };
  });
});

ipcMain.on('waitplay:set-island-mode', (_event, mode) => {
  if (mode === 'pill' || mode === 'card' || mode === 'hidden') {
    setWindowMode(mode, { showInactive: true, dissolve: mode === 'hidden' });
  }
});

ipcMain.on('waitplay:hide', () => {
  setWindowMode('hidden', { dissolve: true });
});

ipcMain.on('waitplay:toggle-collapse', () => {
  setWindowMode(islandMode === 'card' ? 'pill' : 'card', { showInactive: true });
});

ipcMain.on('waitplay:save-playback', (_event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  if (typeof payload.url === 'string' && /^https:\/\/(?:m\.)?youtube\.com\//i.test(payload.url)) {
    aiState.lastVideoUrl = payload.url;
    schedulePersistState();
  }
});

ipcMain.handle('waitplay:get-state', () => ({
  ...aiState,
  islandMode,
  bridgePort: activeBridgePort,
}));

ipcMain.handle('waitplay:oauth-status', () => {
  return youtubeOAuth ? youtubeOAuth.getAuthStatus() : { hasCredentials: false, signedIn: false };
});

ipcMain.handle('waitplay:oauth-save-credentials', (_event, payload) => {
  try {
    return { ok: true, status: youtubeOAuth.saveCredentials(payload || {}) };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to save credentials.' };
  }
});

ipcMain.handle('waitplay:oauth-import-json', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Google Desktop OAuth JSON',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const status = youtubeOAuth.importClientSecretJson(result.filePaths[0]);
    return { ok: true, status };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to import JSON file.' };
  }
});

ipcMain.handle('waitplay:oauth-sign-in', async () => {
  try {
    const status = await youtubeOAuth.startSignIn();
    if (mainWindow && !mainWindow.isDestroyed()) {
      setWindowMode('card', { showInactive: false });
      mainWindow.focus();
    }
    return { ok: true, status };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Sign-in failed.' };
  }
});

ipcMain.handle('waitplay:oauth-cancel-sign-in', () => {
  if (youtubeOAuth) {
    youtubeOAuth.cancelActiveSignIn();
    return { ok: true, status: youtubeOAuth.getAuthStatus() };
  }
  return { ok: false };
});

ipcMain.handle('waitplay:oauth-sign-out', (_event, opts) => {
  const status = youtubeOAuth.signOut({ clearCredentials: Boolean(opts && opts.clearCredentials) });
  return { ok: true, status };
});

ipcMain.handle('waitplay:feed-subscriptions', async (_event, opts) => {
  try {
    const data = await youtubeOAuth.getSubscriptionsFeed({ forceRefresh: Boolean(opts && opts.forceRefresh) });
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to load subscriptions.' };
  }
});

ipcMain.handle('waitplay:smart-search', async (_event, opts) => {
  try {
    const data = await youtubeOAuth.getSmartSearch(opts?.query, {
      filter: opts?.filter,
      latest: opts?.latest !== false,
      forceRefresh: Boolean(opts?.forceRefresh),
    });
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to search videos.' };
  }
});

ipcMain.handle('waitplay:feed-liked', async (_event, opts) => {
  try {
    const data = await youtubeOAuth.getLikedVideos({ forceRefresh: Boolean(opts && opts.forceRefresh) });
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to load liked videos.' };
  }
});

ipcMain.handle('waitplay:feed-playlists', async (_event, opts) => {
  try {
    const data = await youtubeOAuth.getPlaylists({ forceRefresh: Boolean(opts && opts.forceRefresh) });
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to load playlists.' };
  }
});

ipcMain.handle('waitplay:feed-playlist-items', async (_event, payload) => {
  try {
    const data = await youtubeOAuth.getPlaylistItems(payload?.playlistId, {
      forceRefresh: Boolean(payload?.forceRefresh),
    });
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Failed to load playlist items.' };
  }
});

ipcMain.handle('waitplay:open-external', async (_event, url) => {
  try {
    const parsed = new URL(String(url || ''));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      await shell.openExternal(parsed.toString());
      return { ok: true };
    }
  } catch {
    // ignore
  }
  return { ok: false };
});

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      setWindowMode('card', { showInactive: false });
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const userDataPath = app.getPath('userData');
    stateStorePath = path.join(userDataPath, 'waitplay-state.json');
    loadPersistedState();
    youtubeOAuth = new YouTubeOAuthService(userDataPath, { publicClientId: publicGoogleClientId });
    contextEngine = new SmartContextEngine(userDataPath);
    configureYouTubeSession();
    const winBounds = await getFrontmostWindowBounds();
    createWindow({ startMode: 'card', winBounds });
    startBridgeServer();

    app.on('activate', async () => {
      if (mainWindow === null) {
        const wb = await getFrontmostWindowBounds();
        createWindow({ startMode: 'card', winBounds: wb });
      } else {
        setWindowMode('card', { showInactive: false });
      }
    });
  });
}

app.on('before-quit', () => {
  stopSpring();
  if (stateSaveTimer) {
    clearTimeout(stateSaveTimer);
    stateSaveTimer = null;
  }
  removeBridgeLockfile();
  if (youtubeOAuth) youtubeOAuth.cancelActiveSignIn();
  if (bridgeServer) {
    bridgeServer.close();
    bridgeServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
