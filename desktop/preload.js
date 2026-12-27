const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bunkerDesktop', {
  isDesktop: true,
  supportsRealYouTube: true,
  supportsOverlay: true,
  version: '1.1.0',
  setTitleBarColors: (colors) => {
    if (!colors || typeof colors !== 'object') return;
    ipcRenderer.send('bunker:titlebar-colors', {
      color: typeof colors.color === 'string' ? colors.color : '#0d0f12',
      symbolColor: typeof colors.symbolColor === 'string' ? colors.symbolColor : '#d8dee9',
    });
  },
  setVoiceShortcuts: (shortcuts) => {
    if (!shortcuts || typeof shortcuts !== 'object') return;
    ipcRenderer.send('bunker:voice-shortcuts', {
      mute: typeof shortcuts.mute === 'string' ? shortcuts.mute : '',
      deafen: typeof shortcuts.deafen === 'string' ? shortcuts.deafen : '',
      overlay: typeof shortcuts.overlay === 'string' ? shortcuts.overlay : '',
    });
  },
  onVoiceShortcut: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const listener = (_event, action) => cb(action);
    ipcRenderer.on('bunker:voice-shortcut-fired', listener);
    return () => ipcRenderer.removeListener('bunker:voice-shortcut-fired', listener);
  },
  updateVoiceOverlay: (state) => {
    if (!state || typeof state !== 'object') return;
    ipcRenderer.send('bunker:voice-overlay-state', state);
  },
  getPlayingGame: () => ipcRenderer.invoke('bunker:get-playing-game'),
  onPlayingGame: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const listener = (_event, gameName) => cb(typeof gameName === 'string' ? gameName : '');
    ipcRenderer.on('bunker:playing-game', listener);
    return () => ipcRenderer.removeListener('bunker:playing-game', listener);
  },
  getAutoStart: () => ipcRenderer.invoke('bunker:get-autostart'),
  setAutoStart: (opts) =>
    ipcRenderer.invoke('bunker:set-autostart', {
      enabled: Boolean(opts?.enabled),
      minimized: Boolean(opts?.minimized),
    }),
});
