const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bunkerOverlay', {
  onState: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const listener = (_event, state) => cb(state);
    ipcRenderer.on('bunker:overlay-render', listener);
    return () => ipcRenderer.removeListener('bunker:overlay-render', listener);
  },
});
