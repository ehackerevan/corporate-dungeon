'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const fullscreenListeners = new Set();

ipcRenderer.on('desktop:fullscreen-changed', (_event, active) => {
  for (const cb of fullscreenListeners) {
    try {
      cb(Boolean(active));
    } catch {
      // Ignore renderer callback errors
    }
  }
});

contextBridge.exposeInMainWorld('dungeonDesktop', {
  read() {
    return ipcRenderer.sendSync('desktop:read');
  },
  commit(key, value) {
    return ipcRenderer.sendSync('desktop:commit', { key, value });
  },
  toggle() {
    ipcRenderer.send('desktop:toggle-fullscreen');
  },
  onFullscreen(cb) {
    if (typeof cb !== 'function') return () => {};
    fullscreenListeners.add(cb);
    cb(Boolean(ipcRenderer.sendSync('desktop:get-fullscreen')));
    return () => fullscreenListeners.delete(cb);
  },
  quit() {
    ipcRenderer.send('desktop:quit');
  },
  buildMode() {
    return ipcRenderer.sendSync('desktop:build-mode');
  },
});
