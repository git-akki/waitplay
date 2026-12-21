const YOUTUBE_HOME_URL = 'https://m.youtube.com';
const GOOGLE_CLOUD_CONSOLE_URL = 'https://console.cloud.google.com/apis/library/youtube.googleapis.com';
const MODE_STORAGE_KEY = 'waitplay:mode';
const AUTOHIDE_STORAGE_KEY = 'waitplay:autohide';
const FILTER_STORAGE_KEY = 'waitplay:smartfilter';
const LATEST_STORAGE_KEY = 'waitplay:smartlatest';
const FEED_VIEW_STORAGE_KEY = 'waitplay:feedview';
const SMART_VIEW_STORAGE_KEY = 'waitplay:smartview';
const DONE_CARD_IDLE_MS = 2200;
const DONE_CARD_PLAYING_MS = 5500;
const DONE_PILL_MS = 2400;

const appShell = document.getElementById('app-shell');
const islandPill = document.getElementById('island-pill');
const pillLabel = document.getElementById('pill-label');
const btnPillExpand = document.getElementById('btn-pill-expand');
const btnTopicToggle = document.getElementById('btn-topic-toggle');
const topicPopover = document.getElementById('topic-popover');
const topicInput = document.getElementById('topic-input');
const btnLatest = document.getElementById('btn-latest');
const suggestionChips = document.getElementById('suggestion-chips');
const filterPills = Array.from(document.querySelectorAll('.filter-pill'));
const newTopicToast = document.getElementById('new-topic-toast');
const toastLabel = document.getElementById('toast-label');
const btnToastSwitch = document.getElementById('btn-toast-switch');
const btnToastDismiss = document.getElementById('btn-toast-dismiss');
const statusOrb = document.getElementById('status-orb');
const btnKeep = document.getElementById('btn-keep');
const btnAutoHide = document.getElementById('btn-autohide');
const autohideBar = document.getElementById('autohide-bar');

const tabSmart = document.getElementById('tab-smart');
const tabFeed = document.getElementById('tab-feed');
const capsuleThumb = document.getElementById('capsule-thumb');
const btnCollapse = document.getElementById('btn-collapse');
const btnHide = document.getElementById('btn-hide');
const btnBack = document.getElementById('btn-back');
const btnReload = document.getElementById('btn-reload');
const btnBackToFeed = document.getElementById('btn-back-to-feed');
const feedStepper = document.getElementById('feed-stepper');
const btnFeedPrev = document.getElementById('btn-feed-prev');
const btnFeedNext = document.getElementById('btn-feed-next');

const feedPanel = document.getElementById('feed-panel');
const smartPanel = document.getElementById('smart-panel');
const smartControls = document.getElementById('smart-controls');
const smartList = document.getElementById('smart-list');
const smartStatus = document.getElementById('smart-status');
const smartFeedTitle = document.getElementById('smart-feed-title');
const smartViewSwitch = document.getElementById('smart-view-switch');
const btnSmartNormal = document.getElementById('btn-smart-normal');
const btnSmartScroll = document.getElementById('btn-smart-scroll');
const btnSmartRefresh = document.getElementById('btn-smart-refresh');
const webviewWrap = document.getElementById('webview-wrap');
const webview = document.getElementById('yt-webview');

const oauthSetupView = document.getElementById('oauth-setup-view');
const oauthForm = document.getElementById('oauth-form');
const inputClientId = document.getElementById('input-client-id');
const inputClientSecret = document.getElementById('input-client-secret');
const btnImportJson = document.getElementById('btn-import-json');
const btnUseDefaultClient = document.getElementById('btn-use-default-client');
const btnOpenConsole = document.getElementById('btn-open-console');
const btnPrivacyPolicy = document.getElementById('btn-privacy-policy');
const oauthSetupError = document.getElementById('oauth-setup-error');

const oauthSigninView = document.getElementById('oauth-signin-view');
const oauthSigninTitle = document.getElementById('oauth-signin-title');
const btnGoogleSignin = document.getElementById('btn-google-signin');
const btnCancelSignin = document.getElementById('btn-cancel-signin');
const btnEditCreds = document.getElementById('btn-edit-creds');
const oauthSigninError = document.getElementById('oauth-signin-error');

const feedView = document.getElementById('feed-view');
const accountAvatar = document.getElementById('account-avatar');
const avatarFallback = document.getElementById('avatar-fallback');
const btnSignOut = document.getElementById('btn-sign-out');
const feedViewSwitch = document.getElementById('feed-view-switch');
const btnFeedNormal = document.getElementById('btn-feed-normal');
const btnFeedScroll = document.getElementById('btn-feed-scroll');
const btnFeedRefresh = document.getElementById('btn-feed-refresh');
const subtabBtns = Array.from(document.querySelectorAll('.sub-pill'));
const playlistHeader = document.getElementById('playlist-header');
const playlistHeaderTitle = document.getElementById('playlist-header-title');
const btnBackPlaylists = document.getElementById('btn-back-playlists');
const feedStatus = document.getElementById('feed-status');
const feedList = document.getElementById('feed-list');

let activeMode = localStorage.getItem(MODE_STORAGE_KEY) === 'feed' ? 'feed' : 'smart';
let activeSubtab = 'subscriptions';
let feedRequestVersion = 0;
let statusEventVersion = 0;
let activePlaylist = null;
let playingFromFeed = false;
let feedViewMode = localStorage.getItem(FEED_VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'shorts';
let smartViewMode = localStorage.getItem(SMART_VIEW_STORAGE_KEY) === 'scroll' ? 'scroll' : 'normal';
let smartPlayingVideo = false;
let smartItems = [];
let smartRequestVersion = 0;
let currentFeedItems = [];
let currentFeedIndex = 0;
let currentFeedIsPlaylists = false;
let deckObserver = null;
let inlineObserver = null;
let inlinePlayer = null;
let activeInlineCard = null;
let bridgePort = 4545;
let islandMode = 'card';
let lastQuery = '';
let lastSuggestions = [];
let pendingSuggestionQuery = '';
let autoPausedByWaitPlay = false;
let lastPlaybackUrl = '';
let lastPlaybackTimeSec = 0;
let recoveryAttemptsByUrl = new Map();
let lastRecoveryTs = 0;
let smartFilter = localStorage.getItem(FILTER_STORAGE_KEY) || 'short'; // 'short' (<4m) | 'shorts' | 'all'
let latestOnly = localStorage.getItem(LATEST_STORAGE_KEY) !== 'false';
let smartUrl = YOUTUBE_HOME_URL;
let webviewReady = false;
let pendingUrl = null;
let editingCreds = false;
let autoHideEnabled = localStorage.getItem(AUTOHIDE_STORAGE_KEY) !== 'false';
let isHoveringWindow = false;
let hideTickTimer = null;
let hideRemainingMs = 0;
let hideTotalMs = 0;
let hideLastTick = 0;
let hideStage = null; // 'card' -> morph to pill -> 'pill' -> hide

let oauthStatus = {
  hasCredentials: false,
  signedIn: false,
  channel: null,
  clientId: '',
  authInProgress: false,
};

function buildSmartSearchUrl(query) {
  const cleaned = window.WaitPlayRanking.refineSearchTopic(query) || 'software engineering tips';
  const encoded = encodeURIComponent(cleaned);
  if (smartFilter === 'shorts') {
    const sp = latestOnly ? '&sp=EgIIBQ%3D%3D' : '';
    return `https://m.youtube.com/results?search_query=${encoded}+shorts${sp}`;
  }
  if (smartFilter === 'all') {
    const sp = latestOnly ? '&sp=EgIIBQ%3D%3D' : '';
    return `https://m.youtube.com/results?search_query=${encoded}${sp}`;
  }
  // Default: under 4 minutes — combine with "This year" when Latest is enabled
  const sp = latestOnly ? 'EgQIBRAB' : 'EgIYAQ%3D%3D';
  return `https://m.youtube.com/results?search_query=${encoded}&sp=${sp}`;
}

function updateFilterPills() {
  for (const pill of filterPills) {
    pill.classList.toggle('active', pill.dataset.filter === smartFilter);
  }
  if (btnLatest) {
    btnLatest.classList.toggle('active', latestOnly);
    btnLatest.setAttribute('aria-pressed', String(latestOnly));
  }
}

function renderSuggestionChips() {
  if (!suggestionChips) return;
  smartFeedTitle.textContent = lastQuery || 'Smart picks';
  suggestionChips.innerHTML = '';
  const items = Array.isArray(lastSuggestions) ? lastSuggestions.filter(Boolean).slice(0, 3) : [];
  for (const s of items) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'suggestion-chip';
    if (s.toLowerCase() === lastQuery.toLowerCase()) chip.classList.add('active');
    chip.textContent = s;
    chip.title = `Search "${s}"`;
    chip.addEventListener('click', () => {
      hideNewTopicToast();
      lastQuery = s;
      smartUrl = buildSmartSearchUrl(s);
      topicInput.value = s;
      renderSuggestionChips();
      setMode('smart');
      loadSmartResults();
    });
    suggestionChips.appendChild(chip);
  }
}

function showNewTopicToast(query) {
  if (!newTopicToast || !toastLabel || !query) return;
  pendingSuggestionQuery = query;
  toastLabel.textContent = `New: ${query}`;
  toastLabel.title = query;
  newTopicToast.classList.remove('hidden');
}

function hideNewTopicToast() {
  pendingSuggestionQuery = '';
  if (newTopicToast) newTopicToast.classList.add('hidden');
}

function navigateWebview(url, opts = {}) {
  if (!url) return;
  autoPausedByWaitPlay = false;
  if (!webviewReady) {
    pendingUrl = url;
    return;
  }
  const loadOpts = opts.noCache ? { extraHeaders: 'pragma: no-cache\n' } : undefined;
  webview.loadURL(url, loadOpts).catch(() => {});
}

function pauseWebviewMedia({ fromWaitPlay = false } = {}) {
  if (inlinePlayer) stopInlinePlayer();
  if (!webviewReady) return;
  if (fromWaitPlay) {
    webview
      .executeJavaScript(
        '(() => { const playing = Array.from(document.querySelectorAll("video,audio")).filter((m) => !m.paused && !m.ended); playing.forEach((m) => m.pause()); return playing.length > 0; })()'
      )
      .then((didPause) => {
        if (didPause) autoPausedByWaitPlay = true;
      })
      .catch(() => {});
    return;
  }
  webview
    .executeJavaScript('document.querySelectorAll("video,audio").forEach((m) => m.pause());')
    .catch(() => {});
}

function resumeWebviewMediaIfAutoPaused() {
  if (!webviewReady || !autoPausedByWaitPlay) return;
  autoPausedByWaitPlay = false;
  webview
    .executeJavaScript(
      '(() => { const m = Array.from(document.querySelectorAll("video,audio")).find((el) => el.paused && !el.ended && el.currentTime > 0); if (m) m.play().catch(() => {}); })()'
    )
    .catch(() => {});

  // Verify after 2.2s that YouTube's MSE buffer didn't expire while hidden/paused
  setTimeout(async () => {
    if (!webviewReady || webviewWrap.classList.contains('hidden')) return;
    try {
      const check = await webview.executeJavaScript(
        '(() => { const v = document.querySelector("video"); if (!v) return null; return { error: Boolean(v.error), networkNoSource: v.networkState === 3, readyState: v.readyState, time: v.currentTime || 0 }; })()'
      );
      if (check && (check.error || check.networkNoSource || check.readyState === 0)) {
        if (check.time > 0) lastPlaybackTimeSec = check.time;
        recoverWebviewPlayback('resume-stalled');
      }
    } catch {
      // Non-fatal
    }
  }, 2200);
}

async function isWebviewMediaPlaying() {
  if (inlinePlayer && activeInlineCard?.isConnected) return true;
  if (smartPlayingVideo) return true;
  if (!webviewReady || webviewWrap.classList.contains('hidden')) return false;
  try {
    return await webview.executeJavaScript(
      'Array.from(document.querySelectorAll("video,audio")).some((m) => !m.paused && !m.ended && m.readyState > 1);'
    );
  } catch {
    return false;
  }
}

async function isWatchingActiveVideo() {
  if (inlinePlayer && activeInlineCard?.isConnected) return true;
  if (smartPlayingVideo) return true;
  if (!webviewReady) return false;
  if (autoPausedByWaitPlay) return true;
  try {
    const url = webview.getURL() || '';
    const onVideoPage = /\/(watch|shorts)\b/i.test(url);
    const hasProgress = await webview.executeJavaScript(
      'Array.from(document.querySelectorAll("video,audio")).some((m) => !m.ended && ((!m.paused && m.readyState > 1) || m.currentTime > 1));'
    );
    return Boolean(hasProgress || (onVideoPage && activeMode === 'feed' && playingFromFeed));
  } catch {
    return false;
  }
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d`;
  const mo = Math.floor(day / 30);
  return mo < 12 ? `${mo}mo` : `${Math.floor(mo / 12)}y`;
}

function setStatus(status) {
  appShell.classList.remove('state-idle', 'state-thinking', 'state-done');
  if (status === 'thinking') {
    appShell.classList.add('state-thinking');
    pillLabel.textContent = 'Thinking';
    btnTopicToggle.title = lastQuery ? `Thinking • ${lastQuery} (click to edit)` : 'AI Thinking (click to edit topic)';
  } else if (status === 'done') {
    appShell.classList.add('state-done');
    pillLabel.textContent = 'Done';
    btnTopicToggle.title = lastQuery ? `Done • ${lastQuery} (click to edit)` : 'AI Done — Jump Back';
  } else {
    appShell.classList.add('state-idle');
    pillLabel.textContent = 'WaitPlay';
    btnTopicToggle.title = lastQuery ? `Topic: ${lastQuery} (click to edit)` : 'Ready (click to search topic)';
  }
}

function applyIslandModeClass(mode) {
  islandMode = mode === 'pill' ? 'pill' : 'card';
  appShell.classList.toggle('mode-pill', islandMode === 'pill');
  appShell.classList.toggle('mode-card', islandMode !== 'pill');
}

function updateAutoHideButton() {
  btnAutoHide.classList.toggle('pinned', !autoHideEnabled);
  btnAutoHide.setAttribute('aria-pressed', String(autoHideEnabled));
  btnAutoHide.title = autoHideEnabled
    ? 'Auto-hide when Done (ON — click to pin)'
    : 'Pinned open (click to enable auto-hide)';
}

function cancelAutoHide() {
  if (hideTickTimer) {
    clearInterval(hideTickTimer);
    hideTickTimer = null;
  }
  hideRemainingMs = 0;
  hideTotalMs = 0;
  hideStage = null;
  autohideBar.classList.remove('active');
  autohideBar.style.transform = 'scaleX(0)';
  btnKeep.classList.add('hidden');
}

function startCountdown(stage, durationMs) {
  if (hideTickTimer) clearInterval(hideTickTimer);
  if (!autoHideEnabled) return;

  hideStage = stage;
  hideTotalMs = durationMs;
  hideRemainingMs = durationMs;
  hideLastTick = Date.now();

  if (stage === 'card') {
    autohideBar.classList.add('active');
    autohideBar.style.transform = 'scaleX(1)';
    btnKeep.classList.remove('hidden');
  } else {
    autohideBar.classList.remove('active');
    btnKeep.classList.add('hidden');
  }

  hideTickTimer = setInterval(() => {
    if (isHoveringWindow) return;
    const now = Date.now();
    hideRemainingMs = Math.max(0, hideRemainingMs - (now - hideLastTick));
    hideLastTick = now;

    if (hideStage === 'card' && hideTotalMs > 0) {
      autohideBar.style.transform = `scaleX(${Math.max(0, hideRemainingMs / hideTotalMs)})`;
    }

    if (hideRemainingMs <= 0) {
      if (hideStage === 'card') {
        // Two-stage Dynamic Island exit: card -> pill -> dissolve
        window.waitplayAPI.setIslandMode('pill');
        startCountdown('pill', DONE_PILL_MS);
      } else {
        cancelAutoHide();
        window.waitplayAPI.hideWindow();
      }
    }
  }, 50);
}

function showError(el, message) {
  el.textContent = message || '';
  el.classList.toggle('hidden', !message);
}

function setFeedStatus(message, isError = false) {
  feedStatus.textContent = message || '';
  feedStatus.classList.toggle('hidden', !message);
  feedStatus.classList.toggle('error', isError);
}

function updateCapsuleThumb() {
  if (!capsuleThumb) return;
  const activeBtn = activeMode === 'smart' ? tabSmart : tabFeed;
  if (!activeBtn) return;
  const width = activeBtn.offsetWidth;
  if (width === 0) {
    requestAnimationFrame(updateCapsuleThumb);
    return;
  }
  capsuleThumb.style.width = `${width}px`;
  capsuleThumb.style.transform = `translateX(${activeBtn.offsetLeft - 3}px)`;
}

function triggerSpin(el) {
  if (!el) return;
  el.classList.remove('is-spinning');
  void el.offsetWidth;
  el.classList.add('is-spinning');
}

function syncLayout() {
  const isSmart = activeMode === 'smart';
  tabSmart.classList.toggle('active', isSmart);
  tabSmart.setAttribute('aria-selected', String(isSmart));
  tabFeed.classList.toggle('active', !isSmart);
  tabFeed.setAttribute('aria-selected', String(!isSmart));
  updateCapsuleThumb();
  smartControls.classList.toggle('hidden', !isSmart || smartPlayingVideo);
  smartPanel.classList.add('hidden');
  if (isSmart) smartFeedTitle.textContent = lastQuery || 'Smart picks';

  if (isSmart) {
    feedPanel.classList.add('hidden');
    btnBackToFeed.classList.toggle('hidden', !smartPlayingVideo);
    if (smartPlayingVideo) {
      btnBackToFeed.querySelector('span').textContent = 'Smart';
      btnBackToFeed.title = 'Back to Smart feed';
    }
    if (feedStepper) feedStepper.classList.add('hidden');
    const showSmartCards = !smartPlayingVideo && (smartViewMode === 'scroll' || oauthStatus.signedIn);
    smartPanel.classList.toggle('hidden', !showSmartCards);
    webviewWrap.classList.toggle('hidden', showSmartCards);
  } else if (playingFromFeed) {
    feedPanel.classList.add('hidden');
    btnBackToFeed.classList.remove('hidden');
    btnBackToFeed.querySelector('span').textContent = 'Feed';
    btnBackToFeed.title = 'Back to My Feed';
    if (feedStepper) {
      feedStepper.classList.toggle('hidden', currentFeedItems.length <= 1);
    }
    webviewWrap.classList.remove('hidden');
  } else {
    btnBackToFeed.classList.add('hidden');
    if (feedStepper) feedStepper.classList.add('hidden');
    webviewWrap.classList.add('hidden');
    feedPanel.classList.remove('hidden');
    renderFeedAuthState();
  }
}

function renderFeedAuthState() {
  oauthSetupView.classList.add('hidden');
  oauthSigninView.classList.add('hidden');
  feedView.classList.add('hidden');

  if (!oauthStatus.hasCredentials || editingCreds) {
    inputClientId.value = oauthStatus.clientId || '';
    btnUseDefaultClient.classList.toggle('hidden', !oauthStatus.hasPublicClient);
    oauthSetupView.classList.remove('hidden');
    return;
  }

  if (!oauthStatus.signedIn) {
    oauthSigninView.classList.remove('hidden');
    const busy = Boolean(oauthStatus.authInProgress);
    oauthSigninTitle.textContent = busy ? 'Waiting…' : 'Sign In';
    btnGoogleSignin.disabled = busy;
    btnGoogleSignin.classList.toggle('hidden', busy);
    btnCancelSignin.classList.toggle('hidden', !busy);
    return;
  }

  feedView.classList.remove('hidden');
  const ch = oauthStatus.channel;
  btnSignOut.title = ch?.title ? `${ch.title} — click to sign out` : 'Sign out';
  if (ch?.thumbnail) {
    accountAvatar.src = ch.thumbnail;
    accountAvatar.classList.remove('hidden');
    avatarFallback.classList.add('hidden');
  } else {
    accountAvatar.classList.add('hidden');
    avatarFallback.classList.remove('hidden');
  }
}

function updateFeedViewToggleButton() {
  const isShorts = feedViewMode === 'shorts';
  feedViewSwitch.dataset.view = isShorts ? 'scroll' : 'normal';
  btnFeedNormal.setAttribute('aria-pressed', String(!isShorts));
  btnFeedScroll.setAttribute('aria-pressed', String(isShorts));
}

function playFeedVideoAt(index) {
  if (!Array.isArray(currentFeedItems) || currentFeedItems.length === 0) return;
  const wrapped = ((index % currentFeedItems.length) + currentFeedItems.length) % currentFeedItems.length;
  currentFeedIndex = wrapped;
  const video = currentFeedItems[wrapped];
  if (!video || !video.id) return;
  playingFromFeed = true;
  syncLayout();
  navigateWebview(`https://m.youtube.com/watch?v=${encodeURIComponent(video.id)}`);
}

function setSmartStatus(message, isError = false) {
  smartStatus.textContent = message;
  smartStatus.classList.toggle('hidden', !message);
  smartStatus.classList.toggle('error', isError);
}

function stopInlinePlayer() {
  if (inlinePlayer) {
    inlinePlayer.remove();
    inlinePlayer = null;
  }
  if (activeInlineCard) activeInlineCard.classList.remove('inline-playing');
  activeInlineCard = null;
}

function playInlineCard(card, video, { muted = true } = {}) {
  if (!card || !video?.id || activeInlineCard === card) return;
  stopInlinePlayer();
  activeInlineCard = card;
  card.classList.add('inline-playing');
  const player = document.createElement('iframe');
  player.className = 'inline-video';
  player.title = video.title || 'YouTube video';
  player.allow = 'autoplay; encrypted-media; picture-in-picture';
  player.src = `http://127.0.0.1:${bridgePort}/embed/${encodeURIComponent(video.id)}?muted=${muted ? '1' : '0'}`;
  inlinePlayer = player;
  card.appendChild(player);
}

function observeInlineCards(list, cards, videos) {
  if (inlineObserver) inlineObserver.disconnect();
  if (!cards.length || typeof IntersectionObserver !== 'function') return;
  inlineObserver = new IntersectionObserver((entries) => {
    if (list.classList.contains('hidden') || list.parentElement?.classList.contains('hidden')) return;
    const visible = entries.filter((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.65)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible) {
      const index = Number(visible.target.dataset.inlineIndex);
      playInlineCard(visible.target, videos[index]);
    } else if (entries.some((entry) => entry.target === activeInlineCard && entry.intersectionRatio < 0.4)) {
      stopInlinePlayer();
    }
  }, { root: list, threshold: [0.65, 0.85] });
  cards.forEach((card, index) => {
    card.dataset.inlineIndex = String(index);
    inlineObserver.observe(card);
  });
}

function createHorizontalVideoCard(video, onPlay) {
  const tile = document.createElement('article');
  tile.className = 'media-tile media-tile-video';
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'tile-main';
  play.setAttribute('aria-label', `Play ${video.title || 'video'}`);
  const thumb = document.createElement('span');
  thumb.className = 'tile-thumb';
  if (video.thumbnail) {
    const img = document.createElement('img');
    img.src = video.thumbnail;
    img.alt = '';
    img.loading = 'lazy';
    thumb.appendChild(img);
  }
  const playMark = document.createElement('span');
  playMark.className = 'tile-play-mark';
  playMark.textContent = '▶';
  playMark.setAttribute('aria-hidden', 'true');
  thumb.appendChild(playMark);
  if (video.duration) {
    const dur = document.createElement('span');
    dur.className = 'tile-duration';
    dur.textContent = video.duration;
    thumb.appendChild(dur);
  }
  const details = document.createElement('div');
  details.className = 'tile-scrim';
  const title = document.createElement('div');
  title.className = 'tile-title';
  title.textContent = video.title || 'Untitled';
  const sub = document.createElement('div');
  sub.className = 'tile-sub';
  const age = formatRelativeTime(video.publishedAt);
  sub.textContent = [video.channelTitle, age].filter(Boolean).join(' · ');
  details.append(title, sub);
  if (video.description) {
    const description = document.createElement('div');
    description.className = 'tile-description';
    description.textContent = video.description;
    details.appendChild(description);
    if (video.description.length <= 90) {
      description.classList.add('is-short');
    } else {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'tile-more';
      more.textContent = 'Show more';
      more.setAttribute('aria-expanded', 'false');
      more.setAttribute('aria-label', `Show full description for ${video.title || 'video'}`);
      more.addEventListener('click', () => {
        const expanded = tile.classList.toggle('expanded');
        more.textContent = expanded ? 'Show less' : 'Show more';
        more.setAttribute('aria-expanded', String(expanded));
        more.setAttribute('aria-label', `${expanded ? 'Collapse' : 'Show full'} description for ${video.title || 'video'}`);
      });
      tile.appendChild(more);
    }
  }
  play.append(thumb, details);
  play.addEventListener('click', onPlay);
  tile.prepend(play);
  return tile;
}

function playSmartVideo(video) {
  if (!video?.id) return;
  stopInlinePlayer();
  smartPlayingVideo = true;
  navigateWebview(`http://127.0.0.1:${bridgePort}/embed/${encodeURIComponent(video.id)}?muted=0`);
  syncLayout();
}

function renderSmartResults(items) {
  stopInlinePlayer();
  if (inlineObserver) inlineObserver.disconnect();
  inlineObserver = null;
  smartList.replaceChildren();
  smartItems = window.WaitPlayRanking.selectSmartMatches(
    items, window.WaitPlayRanking.refineSearchTopic(lastQuery)
  ).map((entry) => entry.item);
  if (!smartItems.length) {
    setSmartStatus('No matching videos yet. Try another topic.');
    return;
  }
  setSmartStatus('');
  const isScroll = smartViewMode === 'scroll';
  smartList.classList.toggle('deck-mode', isScroll);
  smartList.classList.toggle('list-mode', !isScroll);
  if (!isScroll) {
    for (const video of smartItems) {
      smartList.appendChild(createHorizontalVideoCard(video, () => playSmartVideo(video)));
    }
    smartList.scrollTop = 0;
    return;
  }
  for (const video of smartItems) {
    const card = document.createElement('article');
    card.className = 'short-card is-near';
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'short-media-btn';
    play.setAttribute('aria-label', `Play ${video.title || 'video'}`);
    if (video.thumbnail) {
      const img = document.createElement('img');
      img.className = 'short-thumb';
      img.src = video.thumbnail;
      img.alt = '';
      img.loading = 'lazy';
      play.appendChild(img);
    }
    const orb = document.createElement('span');
    orb.className = 'short-play-orb';
    orb.textContent = '▶';
    play.appendChild(orb);
    play.addEventListener('click', () => playInlineCard(card, video, { muted: false }));
    const scrim = document.createElement('div');
    scrim.className = 'short-scrim';
    const title = document.createElement('div');
    title.className = 'short-title';
    title.textContent = video.title || 'Untitled';
    const meta = document.createElement('div');
    meta.className = 'short-meta';
    meta.textContent = [video.channelTitle, video.duration].filter(Boolean).join(' · ');
    scrim.append(title, meta);
    card.append(play, scrim);
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'short-rail-btn smart-open-video';
    open.textContent = '↗';
    open.title = 'Open on YouTube if inline playback is unavailable';
    open.setAttribute('aria-label', `Open ${video.title || 'video'} on YouTube`);
    open.addEventListener('click', () => window.waitplayAPI.openExternal(
      `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`
    ));
    card.appendChild(open);
    smartList.appendChild(card);
  }
  smartList.scrollTop = 0;
  observeInlineCards(smartList, Array.from(smartList.querySelectorAll('.short-card')), smartItems);
}

async function loadSmartResults({ forceRefresh = false } = {}) {
  const version = ++smartRequestVersion;
  stopInlinePlayer();
  smartList.replaceChildren();
  if (!oauthStatus.signedIn) {
    if (smartViewMode === 'normal') {
      setSmartStatus('');
      if (activeMode === 'smart') navigateWebview(smartUrl, { noCache: forceRefresh });
    } else {
      setSmartStatus('Connect YouTube in My Feed to use Scroll view. Normal view works without sign-in.');
    }
    return;
  }
  if (!lastQuery) {
    setSmartStatus('Submit a prompt or choose a topic to see Smart picks.');
    return;
  }
  setSmartStatus('Finding videos…');
  const result = await window.waitplayAPI.getSmartSearch({
    query: window.WaitPlayRanking.refineSearchTopic(lastQuery),
    filter: smartFilter, latest: latestOnly, forceRefresh,
  });
  if (version !== smartRequestVersion) return;
  if (!result?.ok) {
    setSmartStatus(result?.error || 'Could not load Smart picks.', true);
    return;
  }
  renderSmartResults(result.items);
  if (result.stale) setSmartStatus('Showing cached Smart picks.');
}

function updateSmartView({ load = true } = {}) {
  const isScroll = smartViewMode === 'scroll';
  smartViewSwitch.dataset.view = isScroll ? 'scroll' : 'normal';
  btnSmartNormal.setAttribute('aria-pressed', String(!isScroll));
  btnSmartScroll.setAttribute('aria-pressed', String(isScroll));
  syncLayout();
  if (load) {
    pauseWebviewMedia();
    loadSmartResults();
  }
}

function renderSkeletonTiles(count = 6) {
  feedList.innerHTML = '';
  const isDeck = feedViewMode === 'shorts' && !(activeSubtab === 'playlists' && !activePlaylist);
  feedList.classList.toggle('deck-mode', isDeck);
  if (isDeck) {
    const sk = document.createElement('div');
    sk.className = 'skel-tile short-skeleton';
    feedList.appendChild(sk);
    return;
  }
  for (let i = 0; i < count; i += 1) {
    const sk = document.createElement('div');
    sk.className = 'skel-tile';
    feedList.appendChild(sk);
  }
}

function attachDeckObserver(cards) {
  if (deckObserver) {
    deckObserver.disconnect();
    deckObserver = null;
  }
  if (!Array.isArray(cards) || cards.length === 0) return;
  if (typeof IntersectionObserver !== 'function') {
    cards.forEach((c) => c.classList.add('is-near'));
    return;
  }
  deckObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        entry.target.classList.toggle('is-near', entry.isIntersecting);
      }
    },
    { root: feedList, rootMargin: '100% 0px 100% 0px', threshold: 0.01 }
  );
  cards.forEach((c, i) => {
    if (i <= 1) c.classList.add('is-near');
    deckObserver.observe(c);
  });
}

function renderVideoTiles(items) {
  stopInlinePlayer();
  feedList.innerHTML = '';
  if (deckObserver) {
    deckObserver.disconnect();
    deckObserver = null;
  }
  currentFeedIsPlaylists = false;

  if (!items || items.length === 0) {
    currentFeedItems = [];
    feedList.classList.remove('deck-mode');
    feedList.classList.remove('list-mode');
    setFeedStatus(activeSubtab === 'liked'
      ? 'No liked videos found. Try Subs or refresh.'
      : 'No recent subscription videos found. Try Liked or refresh.');
    return;
  }
  setFeedStatus('');

  const ranked = window.WaitPlayRanking.rankFeedByRelevance(items, lastQuery);
  currentFeedItems = ranked.map((r) => r.item);

  const isDeck = feedViewMode === 'shorts';
  feedList.classList.toggle('deck-mode', isDeck);
  feedList.classList.toggle('list-mode', !isDeck);

  if (isDeck) {
    ranked.forEach(({ item: video, relevance }, index) => {
      const card = document.createElement('article');
      card.className = 'short-card';

      if (video.thumbnail) {
        const bg = document.createElement('img');
        bg.className = 'short-backdrop';
        bg.src = video.thumbnail;
        bg.alt = '';
        bg.loading = 'lazy';
        card.appendChild(bg);
      }

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'short-media-btn';
      playBtn.setAttribute('aria-label', `Play ${video.title || 'video'}`);

      if (video.thumbnail) {
        const img = document.createElement('img');
        img.className = 'short-thumb';
        img.src = video.thumbnail;
        img.alt = '';
        img.loading = 'lazy';
        playBtn.appendChild(img);
      }

      const playOrb = document.createElement('span');
      playOrb.className = 'short-play-orb';
      playOrb.innerHTML =
        '<svg viewBox="0 0 24 24" width="54" height="54" aria-hidden="true">' +
        '<path fill="#FF0000" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"/>' +
        '<path fill="#FFFFFF" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>' +
        '</svg>';
      playBtn.appendChild(playOrb);

      playBtn.addEventListener('click', () => playInlineCard(card, video, { muted: false }));

      card.appendChild(playBtn);

      const badges = document.createElement('div');
      badges.className = 'short-top-badges';

      const leftBadge = document.createElement('span');
      if (relevance > 0) {
        leftBadge.className = 'short-badge short-badge-match';
        leftBadge.textContent = 'Relevant';
      } else {
        leftBadge.className = 'short-badge';
        leftBadge.textContent = `${index + 1} / ${ranked.length}`;
      }
      badges.appendChild(leftBadge);

      if (video.duration) {
        const dur = document.createElement('span');
        dur.className = 'short-badge';
        dur.textContent = video.duration;
        badges.appendChild(dur);
      }
      card.appendChild(badges);

      const scrim = document.createElement('div');
      scrim.className = 'short-scrim';

      const title = document.createElement('div');
      title.className = 'short-title';
      title.textContent = video.title || 'Untitled';

      const meta = document.createElement('div');
      meta.className = 'short-meta';
      const metaParts = [];
      if (video.channelTitle) metaParts.push(video.channelTitle);
      const age = formatRelativeTime(video.publishedAt);
      if (age) metaParts.push(age);
      meta.textContent = metaParts.join(' · ');

      scrim.append(title, meta);
      card.appendChild(scrim);

      const rail = document.createElement('div');
      rail.className = 'short-rail';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'short-rail-btn';
      openBtn.title = 'Open on YouTube';
      openBtn.setAttribute('aria-label', 'Open on YouTube');
      openBtn.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M6.5 3.5h6v6M12.5 3.5L6 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
      openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.waitplayAPI.openExternal(`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`);
      });
      rail.appendChild(openBtn);

      if (index < ranked.length - 1) {
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'short-rail-btn';
        nextBtn.title = 'Next video';
        nextBtn.setAttribute('aria-label', 'Scroll to next video');
        nextBtn.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4.2 6.2L8 10l3.8-3.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
        nextBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const nextCard = card.nextElementSibling;
          if (nextCard) nextCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        rail.appendChild(nextBtn);
      }

      card.appendChild(rail);
      feedList.appendChild(card);
    });
    attachDeckObserver(Array.from(feedList.querySelectorAll('.short-card')));
    observeInlineCards(feedList, Array.from(feedList.querySelectorAll('.short-card')), currentFeedItems);
    feedList.scrollTop = 0;
    return;
  }

  for (let index = 0; index < ranked.length; index += 1) {
    const video = ranked[index].item;
    feedList.appendChild(createHorizontalVideoCard(video, () => playFeedVideoAt(index)));
  }
}

function renderPlaylistTiles(items) {
  feedList.innerHTML = '';
  currentFeedIsPlaylists = true;
  currentFeedItems = [];
  feedList.classList.remove('deck-mode');
  feedList.classList.remove('list-mode');
  if (!items || items.length === 0) {
    setFeedStatus('No playlists.');
    return;
  }
  setFeedStatus('');

  for (const playlist of items) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'media-tile';
    tile.title = playlist.title || '';

    if (playlist.thumbnail) {
      const img = document.createElement('img');
      img.src = playlist.thumbnail;
      img.alt = '';
      img.loading = 'lazy';
      tile.appendChild(img);
    }

    const count = document.createElement('span');
    count.className = 'tile-duration';
    count.textContent = `${playlist.itemCount ?? 0}`;
    tile.appendChild(count);

    const scrim = document.createElement('div');
    scrim.className = 'tile-scrim';
    const title = document.createElement('div');
    title.className = 'tile-title';
    title.textContent = playlist.title || 'Playlist';
    scrim.appendChild(title);
    tile.appendChild(scrim);

    tile.addEventListener('click', () => {
      activePlaylist = { id: playlist.id, title: playlist.title };
      loadCurrentFeed({ forceRefresh: false });
    });

    feedList.appendChild(tile);
  }
}

async function loadCurrentFeed({ forceRefresh = false } = {}) {
  if (!oauthStatus.signedIn) return;
  const requestVersion = ++feedRequestVersion;

  for (const btn of subtabBtns) {
    btn.classList.toggle('active', btn.dataset.subtab === activeSubtab);
  }

  playlistHeader.classList.toggle('hidden', !(activeSubtab === 'playlists' && activePlaylist));
  if (activePlaylist) playlistHeaderTitle.textContent = activePlaylist.title || '';
  if (activePlaylist) playlistHeaderTitle.title = activePlaylist.title || '';

  setFeedStatus('');
  renderSkeletonTiles(6);

  let result;
  if (activeSubtab === 'subscriptions') {
    result = await window.waitplayAPI.getSubscriptionsFeed({ forceRefresh });
  } else if (activeSubtab === 'liked') {
    result = await window.waitplayAPI.getLikedVideos({ forceRefresh });
  } else if (activePlaylist) {
    result = await window.waitplayAPI.getPlaylistItems({ playlistId: activePlaylist.id, forceRefresh });
  } else {
    result = await window.waitplayAPI.getPlaylists({ forceRefresh });
  }
  if (requestVersion !== feedRequestVersion || !oauthStatus.signedIn) return;

  if (!result || !result.ok) {
    const errMsg = result?.error || 'Could not load feed.';
    if (errMsg.includes('Session expired') || errMsg === 'NOT_SIGNED_IN') {
      oauthStatus = await window.waitplayAPI.getOAuthStatus();
      showError(oauthSigninError, errMsg === 'NOT_SIGNED_IN' ? '' : errMsg);
      renderFeedAuthState();
      return;
    }
    feedList.innerHTML = '';
    setFeedStatus(errMsg, true);
    return;
  }

  if (activeSubtab === 'playlists' && !activePlaylist) {
    renderPlaylistTiles(result.items);
  } else {
    renderVideoTiles(result.items);
  }
  if (result.stale) {
    setFeedStatus('Showing cached feed (offline or rate-limited).');
  }
}

function setMode(mode) {
  stopInlinePlayer();
  const prevMode = activeMode;
  const wasPlayingFromFeed = playingFromFeed;
  activeMode = mode === 'feed' ? 'feed' : 'smart';
  localStorage.setItem(MODE_STORAGE_KEY, activeMode);

  if (activeMode === 'smart') {
    playingFromFeed = false;
    smartPlayingVideo = false;
    syncLayout();
    if (prevMode !== 'smart' || wasPlayingFromFeed) pauseWebviewMedia();
    if (!smartItems.length) loadSmartResults();
  } else {
    if (prevMode === 'smart') pauseWebviewMedia();
    syncLayout();
    if (oauthStatus.signedIn && !playingFromFeed && feedList.childElementCount === 0) {
      loadCurrentFeed({ forceRefresh: false });
    }
  }
}

// ── Events ──────────────────────────────────────────────
function buildTimestampedUrl(rawUrl, timeSec) {
  try {
    const parsed = new URL(rawUrl);
    if (!/\/watch\b/i.test(parsed.pathname)) return rawUrl;
    const sec = Math.floor(Number(timeSec) || 0);
    if (sec > 3) {
      parsed.searchParams.set('t', `${sec}s`);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function canonicalVideoKey(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('t');
    return parsed.toString();
  } catch {
    return String(rawUrl || '');
  }
}

let healthyAdvanceTicks = 0;

function recoverWebviewPlayback(reason = 'error', { force = false } = {}) {
  if (!webviewReady) return;
  const currentUrl = (() => {
    try {
      return webview.getURL() || lastPlaybackUrl;
    } catch {
      return lastPlaybackUrl;
    }
  })();
  if (!currentUrl || !/^https:\/\/(?:m\.)?youtube\.com\//i.test(currentUrl)) return;

  const key = canonicalVideoKey(currentUrl);
  const now = Date.now();
  if (!force && now - lastRecoveryTs < 8000) return;

  const attempts = recoveryAttemptsByUrl.get(key) || 0;
  if (!force && attempts >= 3) return;

  lastRecoveryTs = now;
  healthyAdvanceTicks = 0;
  recoveryAttemptsByUrl.set(key, attempts + 1);

  const resumeUrl = buildTimestampedUrl(currentUrl, lastPlaybackTimeSec);
  if (toastLabel && newTopicToast && reason !== 'manual') {
    toastLabel.textContent =
      lastPlaybackTimeSec > 3
        ? `Recovering at ${Math.floor(lastPlaybackTimeSec)}s…`
        : 'Recovering video…';
    pendingSuggestionQuery = '';
    newTopicToast.classList.remove('hidden');
    setTimeout(() => {
      if (!pendingSuggestionQuery) hideNewTopicToast();
    }, 3200);
  }
  navigateWebview(resumeUrl, { noCache: reason !== 'manual' });
}

// Lightweight playback health monitor: records timestamp and auto-recovers YouTube's
// "Something went wrong. Refresh or try again." screen right where the video got stuck.
setInterval(async () => {
  if (!webviewReady || webviewWrap.classList.contains('hidden')) return;
  let url = '';
  try {
    url = webview.getURL() || '';
  } catch {
    return;
  }
  if (!/^https:\/\/(?:m\.)?youtube\.com\/(watch|shorts)\b/i.test(url)) return;

  const key = canonicalVideoKey(url);
  if (key !== canonicalVideoKey(lastPlaybackUrl)) {
    lastPlaybackUrl = url;
    lastPlaybackTimeSec = 0;
    healthyAdvanceTicks = 0;
  }

  try {
    const snap = await webview.executeJavaScript(`(() => {
      const isVisible = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
      };
      const video = document.querySelector('video');
      const time = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const paused = video ? video.paused : true;
      const mediaError = Boolean(video && (video.error || video.networkState === 3));
      const errPattern = /something went wrong|refresh or try again|tap to retry|try again|playback error|an error occurred/i;
      let inlineError = false;
      const nodes = document.querySelectorAll('.ytp-error, .player-error-message, ytm-player-error-message-renderer, tp-yt-paper-dialog, [role="dialog"], .error-screen');
      for (const el of nodes) {
        if (isVisible(el) && errPattern.test(el.innerText || '')) {
          inlineError = true;
          break;
        }
      }
      return { time, paused, hasError: mediaError || inlineError };
    })()`);

    if (snap && Number.isFinite(snap.time) && snap.time > 0) {
      if (!snap.paused && snap.time > lastPlaybackTimeSec + 0.5) {
        healthyAdvanceTicks += 1;
        if (healthyAdvanceTicks >= 3) {
          recoveryAttemptsByUrl.delete(key);
        }
      }
      lastPlaybackTimeSec = snap.time;
    }
    if (snap && snap.hasError) {
      recoverWebviewPlayback('youtube-inline-error');
    }
  } catch {
    // Non-fatal: webview may be navigating
  }
}, 4000);

webview.addEventListener('dom-ready', () => {
  webviewReady = true;
  if (pendingUrl) {
    const url = pendingUrl;
    pendingUrl = null;
    navigateWebview(url);
  }
});

const persistWebviewUrl = () => {
  if (!webviewReady || !window.waitplayAPI.savePlayback) return;
  try {
    const url = webview.getURL() || '';
    if (/^https:\/\/(?:m\.)?youtube\.com\//i.test(url)) {
      window.waitplayAPI.savePlayback({ url });
    }
  } catch {
    // non-fatal
  }
};
webview.addEventListener('did-navigate', persistWebviewUrl);
webview.addEventListener('did-navigate-in-page', persistWebviewUrl);

webview.addEventListener('did-fail-load', (e) => {
  // Ignore aborted navigations (-3) and non-main-frame subresources
  if (!e || !e.isMainFrame || e.errorCode === -3) return;
  recoverWebviewPlayback(`load-failed-${e.errorCode}`);
});

// Dynamic Island Pill expand
btnPillExpand.addEventListener('click', (e) => {
  e.stopPropagation();
  cancelAutoHide();
  window.waitplayAPI.setIslandMode('card');
});
islandPill.addEventListener('dblclick', () => {
  cancelAutoHide();
  window.waitplayAPI.setIslandMode('card');
});
islandPill.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    cancelAutoHide();
    window.waitplayAPI.setIslandMode('card');
  }
});

tabSmart.addEventListener('click', () => {
  setMode('smart');
  if (!smartItems.length) loadSmartResults();
});
tabFeed.addEventListener('click', () => setMode('feed'));

btnCollapse.addEventListener('click', () => {
  cancelAutoHide();
  window.waitplayAPI.setIslandMode('pill');
});

btnHide.addEventListener('click', () => {
  cancelAutoHide();
  stopInlinePlayer();
  window.waitplayAPI.hideWindow();
});

btnKeep.addEventListener('click', () => {
  cancelAutoHide();
});

btnTopicToggle.addEventListener('click', () => {
  const willShow = topicPopover.classList.contains('hidden');
  topicPopover.classList.toggle('hidden', !willShow);
  if (willShow) {
    topicInput.value = lastQuery;
    topicInput.focus();
    topicInput.select();
  }
});

topicPopover.addEventListener('submit', (e) => {
  e.preventDefault();
  const next = topicInput.value.trim();
  if (!next) return;
  lastQuery = next;
  smartUrl = buildSmartSearchUrl(next);
  topicPopover.classList.add('hidden');
  setMode('smart');
  loadSmartResults();
  setStatus(appShell.classList.contains('state-thinking') ? 'thinking' : appShell.classList.contains('state-done') ? 'done' : 'idle');
});

for (const pill of filterPills) {
  pill.addEventListener('click', () => {
    smartFilter = pill.dataset.filter || 'short';
    localStorage.setItem(FILTER_STORAGE_KEY, smartFilter);
    updateFilterPills();
    if (lastQuery) {
      smartUrl = buildSmartSearchUrl(lastQuery);
      if (activeMode === 'smart') {
        loadSmartResults();
      }
    }
  });
}

if (btnLatest) {
  btnLatest.addEventListener('click', () => {
    latestOnly = !latestOnly;
    localStorage.setItem(LATEST_STORAGE_KEY, String(latestOnly));
    updateFilterPills();
    if (lastQuery) {
      smartUrl = buildSmartSearchUrl(lastQuery);
      if (activeMode === 'smart') {
        loadSmartResults();
      }
    }
  });
}

if (btnToastSwitch) {
  btnToastSwitch.addEventListener('click', () => {
    const q = pendingSuggestionQuery || lastQuery;
    hideNewTopicToast();
    if (!q) return;
    lastQuery = q;
    smartUrl = buildSmartSearchUrl(q);
    renderSuggestionChips();
    setMode('smart');
    loadSmartResults();
  });
}

if (btnToastDismiss) {
  btnToastDismiss.addEventListener('click', () => {
    hideNewTopicToast();
  });
}

btnAutoHide.addEventListener('click', () => {
  autoHideEnabled = !autoHideEnabled;
  localStorage.setItem(AUTOHIDE_STORAGE_KEY, String(autoHideEnabled));
  updateAutoHideButton();
  if (!autoHideEnabled) cancelAutoHide();
});

appShell.addEventListener('mouseenter', () => {
  isHoveringWindow = true;
});

appShell.addEventListener('mouseleave', () => {
  isHoveringWindow = false;
  hideLastTick = Date.now();
});

btnBack.addEventListener('click', () => {
  if (activeMode === 'smart' && smartPlayingVideo) {
    smartPlayingVideo = false;
    navigateWebview('about:blank');
    syncLayout();
    return;
  }
  if (activeMode === 'feed' && playingFromFeed) {
    playingFromFeed = false;
    navigateWebview('about:blank');
    syncLayout();
    return;
  }
  if (webviewReady && webview.canGoBack()) webview.goBack();
});

btnReload.addEventListener('click', () => {
  triggerSpin(btnReload);
  if (!webviewReady) return;
  const url = (() => {
    try { return webview.getURL() || ''; } catch { return ''; }
  })();
  if (/^https:\/\/(?:m\.)?youtube\.com\/watch\b/i.test(url) && lastPlaybackTimeSec > 3) {
    recoverWebviewPlayback('manual', { force: true });
    return;
  }
  webview.reload();
});

btnBackToFeed.addEventListener('click', () => {
  if (activeMode === 'smart' && smartPlayingVideo) {
    smartPlayingVideo = false;
    navigateWebview('about:blank');
    syncLayout();
    return;
  }
  playingFromFeed = false;
  navigateWebview('about:blank');
  syncLayout();
});

btnFeedRefresh.addEventListener('click', () => {
  triggerSpin(btnFeedRefresh);
  loadCurrentFeed({ forceRefresh: true });
});

function setSmartViewMode(mode) {
  if (smartViewMode === mode) return;
  smartViewMode = mode;
  localStorage.setItem(SMART_VIEW_STORAGE_KEY, smartViewMode);
  updateSmartView();
}
btnSmartNormal.addEventListener('click', () => setSmartViewMode('normal'));
btnSmartScroll.addEventListener('click', () => setSmartViewMode('scroll'));

btnSmartRefresh.addEventListener('click', () => {
  loadSmartResults({ forceRefresh: true });
});

window.addEventListener('resize', updateCapsuleThumb);

function setFeedViewMode(mode) {
  if (feedViewMode === mode) return;
  feedViewMode = mode;
  localStorage.setItem(FEED_VIEW_STORAGE_KEY, feedViewMode);
  updateFeedViewToggleButton();
  if (!currentFeedIsPlaylists && currentFeedItems.length > 0) {
    renderVideoTiles(currentFeedItems);
  }
}
btnFeedNormal.addEventListener('click', () => setFeedViewMode('grid'));
btnFeedScroll.addEventListener('click', () => setFeedViewMode('shorts'));

if (btnFeedPrev) {
  btnFeedPrev.addEventListener('click', () => {
    playFeedVideoAt(currentFeedIndex - 1);
  });
}

if (btnFeedNext) {
  btnFeedNext.addEventListener('click', () => {
    playFeedVideoAt(currentFeedIndex + 1);
  });
}

document.addEventListener('keydown', (e) => {
  if (activeMode !== 'feed' || islandMode !== 'card') return;
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea') return;
  if (playingFromFeed && currentFeedItems.length > 1) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      playFeedVideoAt(currentFeedIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      playFeedVideoAt(currentFeedIndex - 1);
    }
    return;
  }
  if (!playingFromFeed && feedViewMode === 'shorts' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const cards = Array.from(feedList.querySelectorAll('.short-card'));
    if (cards.length === 0) return;
    e.preventDefault();
    const cardH = cards[0].offsetHeight + 10;
    const current = Math.round(feedList.scrollTop / Math.max(1, cardH));
    const next = Math.max(0, Math.min(cards.length - 1, current + (e.key === 'ArrowDown' ? 1 : -1)));
    cards[next].scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

btnOpenConsole.addEventListener('click', () => window.waitplayAPI.openExternal(GOOGLE_CLOUD_CONSOLE_URL));

btnImportJson.addEventListener('click', async () => {
  showError(oauthSetupError, '');
  const result = await window.waitplayAPI.importOAuthJson();
  if (!result || result.canceled) return;
  if (!result.ok) {
    showError(oauthSetupError, result.error || 'Import failed.');
    return;
  }
  editingCreds = false;
  oauthStatus = result.status;
  renderFeedAuthState();
});

oauthForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showError(oauthSetupError, '');
  const result = await window.waitplayAPI.saveOAuthCredentials({
    clientId: inputClientId.value,
    clientSecret: inputClientSecret.value,
  });
  if (!result || !result.ok) {
    showError(oauthSetupError, result?.error || 'Could not save.');
    return;
  }
  inputClientSecret.value = '';
  editingCreds = false;
  oauthStatus = result.status;
  renderFeedAuthState();
});

btnEditCreds.addEventListener('click', () => {
  editingCreds = true;
  showError(oauthSigninError, '');
  renderFeedAuthState();
});

btnPrivacyPolicy.addEventListener('click', () => {
  window.waitplayAPI.openExternal('https://git-akki.github.io/waitplay/privacy.html');
});

btnUseDefaultClient.addEventListener('click', async () => {
  const result = await window.waitplayAPI.signOutGoogle({ clearCredentials: true });
  if (result?.status) oauthStatus = result.status;
  editingCreds = false;
  renderFeedAuthState();
});

btnGoogleSignin.addEventListener('click', async () => {
  showError(oauthSigninError, '');
  oauthStatus.authInProgress = true;
  renderFeedAuthState();

  const result = await window.waitplayAPI.signInWithGoogle();
  oauthStatus.authInProgress = false;

  if (!result || !result.ok) {
    showError(oauthSigninError, result?.error || 'Sign-in did not complete.');
    oauthStatus = await window.waitplayAPI.getOAuthStatus();
    renderFeedAuthState();
    return;
  }

  oauthStatus = result.status;
  renderFeedAuthState();
  loadCurrentFeed({ forceRefresh: true });
});

btnCancelSignin.addEventListener('click', async () => {
  const result = await window.waitplayAPI.cancelGoogleSignIn();
  if (result?.status) oauthStatus = result.status;
  else oauthStatus.authInProgress = false;
  renderFeedAuthState();
});

btnSignOut.addEventListener('click', async () => {
  ++feedRequestVersion;
  const result = await window.waitplayAPI.signOutGoogle({ clearCredentials: false });
  if (result?.status) oauthStatus = result.status;
  activePlaylist = null;
  playingFromFeed = false;
  feedList.innerHTML = '';
  syncLayout();
});

accountAvatar.addEventListener('error', () => {
  accountAvatar.classList.add('hidden');
  avatarFallback.classList.remove('hidden');
});

for (const btn of subtabBtns) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.subtab;
    if (next === activeSubtab && !activePlaylist) return;
    activeSubtab = next;
    activePlaylist = null;
    loadCurrentFeed({ forceRefresh: false });
  });
}

btnBackPlaylists.addEventListener('click', () => {
  activePlaylist = null;
  loadCurrentFeed({ forceRefresh: false });
});

// ── Main IPC Listeners ──────────────────────────────────
window.waitplayAPI.onThinking(async ({ query, suggestions, sameTopic }) => {
  const eventVersion = ++statusEventVersion;
  cancelAutoHide();
  const nextQuery = typeof query === 'string' ? query : '';
  if (Array.isArray(suggestions) && suggestions.length > 0) {
    lastSuggestions = suggestions;
  } else if (nextQuery) {
    lastSuggestions = [nextQuery];
  }

  const prevQuery = lastQuery;
  const watchingVideo = await isWatchingActiveVideo();
  if (eventVersion !== statusEventVersion) return;
  setStatus('thinking');
  syncLayout();

  // Keep user's video playing right where they left off when AI starts working!
  if (watchingVideo) {
    resumeWebviewMediaIfAutoPaused();
    if (nextQuery && !sameTopic && nextQuery !== prevQuery) {
      showNewTopicToast(nextQuery);
    }
    lastQuery = prevQuery || nextQuery;
    renderSuggestionChips();
    return;
  }

  hideNewTopicToast();
  if (smartPlayingVideo) {
    smartPlayingVideo = false;
    syncLayout();
  }
  const shouldKeepCurrentPage = Boolean(sameTopic && prevQuery && webviewReady);
  lastQuery = nextQuery;
  smartUrl = buildSmartSearchUrl(lastQuery);
  renderSuggestionChips();

  if (activeMode === 'smart' && !shouldKeepCurrentPage) {
    loadSmartResults();
  }
});

window.waitplayAPI.onDone(async () => {
  const eventVersion = ++statusEventVersion;
  setStatus('done');
  if (inlinePlayer) return;
  if (!autoHideEnabled) return;
  if (islandMode === 'pill') {
    startCountdown('pill', DONE_PILL_MS);
    return;
  }
  const playing = await isWebviewMediaPlaying();
  if (eventVersion !== statusEventVersion) return;
  startCountdown('card', playing ? DONE_CARD_PLAYING_MS : DONE_CARD_IDLE_MS);
});

window.waitplayAPI.onIslandMode((mode) => {
  if (mode === 'pill' || mode === 'card') {
    applyIslandModeClass(mode);
    if (mode === 'card') requestAnimationFrame(updateCapsuleThumb);
  }
});

window.waitplayAPI.onPauseMedia(() => {
  pauseWebviewMedia({ fromWaitPlay: true });
});

if (window.waitplayAPI.onWebviewRecover) {
  window.waitplayAPI.onWebviewRecover(({ reason } = {}) => {
    recoverWebviewPlayback(reason || 'render-process-gone');
  });
}

window.waitplayAPI.onState((state) => {
  if (!state) return;
  if (Number.isInteger(state.bridgePort)) bridgePort = state.bridgePort;
  if (Array.isArray(state.lastSuggestions)) {
    lastSuggestions = state.lastSuggestions;
  }
  if (typeof state.lastQuery === 'string') {
    lastQuery = state.lastQuery;
    if (lastQuery) smartUrl = buildSmartSearchUrl(lastQuery);
  }
  renderSuggestionChips();
  if (state.islandMode) applyIslandModeClass(state.islandMode);
  setStatus(state.status);
  syncLayout();
});

// Init
updateAutoHideButton();
updateFilterPills();
updateFeedViewToggleButton();
updateSmartView({ load: false });
requestAnimationFrame(updateCapsuleThumb);
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => requestAnimationFrame(updateCapsuleThumb));
}
(async () => {
  const [state, auth] = await Promise.all([
    window.waitplayAPI.getState(),
    window.waitplayAPI.getOAuthStatus(),
  ]);
  if (auth) oauthStatus = auth;
  if (state) {
    if (Number.isInteger(state.bridgePort)) bridgePort = state.bridgePort;
    if (Array.isArray(state.lastSuggestions)) {
      lastSuggestions = state.lastSuggestions;
    }
    if (typeof state.lastQuery === 'string') {
      lastQuery = state.lastQuery;
      if (lastQuery) smartUrl = buildSmartSearchUrl(lastQuery);
    }
    renderSuggestionChips();
    if (state.islandMode) applyIslandModeClass(state.islandMode);
    setStatus(state.status);
  }
  syncLayout();
  if (activeMode === 'feed' && oauthStatus.signedIn && !playingFromFeed) {
    loadCurrentFeed({ forceRefresh: false });
  } else if (activeMode === 'smart') {
    loadSmartResults();
  }
})();
