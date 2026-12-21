const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('waitplayAPI', {
  onThinking: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('waitplay:thinking', handler);
    return () => ipcRenderer.removeListener('waitplay:thinking', handler);
  },
  onDone: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('waitplay:done', handler);
    return () => ipcRenderer.removeListener('waitplay:done', handler);
  },
  onState: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('waitplay:state', handler);
    return () => ipcRenderer.removeListener('waitplay:state', handler);
  },
  onIslandMode: (callback) => {
    const handler = (_event, mode) => callback(mode);
    ipcRenderer.on('waitplay:island-mode', handler);
    return () => ipcRenderer.removeListener('waitplay:island-mode', handler);
  },
  onPauseMedia: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('waitplay:pause-media', handler);
    return () => ipcRenderer.removeListener('waitplay:pause-media', handler);
  },
  onWebviewRecover: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('waitplay:webview-recover', handler);
    return () => ipcRenderer.removeListener('waitplay:webview-recover', handler);
  },
  setIslandMode: (mode) => ipcRenderer.send('waitplay:set-island-mode', mode),
  toggleCollapse: () => ipcRenderer.send('waitplay:toggle-collapse'),
  hideWindow: () => ipcRenderer.send('waitplay:hide'),
  minimizeWindow: () => ipcRenderer.send('waitplay:minimize'),
  savePlayback: (payload) => ipcRenderer.send('waitplay:save-playback', payload),
  getState: () => ipcRenderer.invoke('waitplay:get-state'),
  getOAuthStatus: () => ipcRenderer.invoke('waitplay:oauth-status'),
  saveOAuthCredentials: (payload) => ipcRenderer.invoke('waitplay:oauth-save-credentials', payload),
  importOAuthJson: () => ipcRenderer.invoke('waitplay:oauth-import-json'),
  signInWithGoogle: () => ipcRenderer.invoke('waitplay:oauth-sign-in'),
  cancelGoogleSignIn: () => ipcRenderer.invoke('waitplay:oauth-cancel-sign-in'),
  signOutGoogle: (opts) => ipcRenderer.invoke('waitplay:oauth-sign-out', opts),
  getSubscriptionsFeed: (opts) => ipcRenderer.invoke('waitplay:feed-subscriptions', opts),
  getSmartSearch: (opts) => ipcRenderer.invoke('waitplay:smart-search', opts),
  getLikedVideos: (opts) => ipcRenderer.invoke('waitplay:feed-liked', opts),
  getPlaylists: (opts) => ipcRenderer.invoke('waitplay:feed-playlists', opts),
  getPlaylistItems: (payload) => ipcRenderer.invoke('waitplay:feed-playlist-items', payload),
  openExternal: (url) => ipcRenderer.invoke('waitplay:open-external', url),
});
