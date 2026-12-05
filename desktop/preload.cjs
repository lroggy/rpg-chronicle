const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ambianceDesktop', {
  navigate: (url) => ipcRenderer.invoke('ambiance:navigate', url),
  onAddress: (listener) => ipcRenderer.on('ambiance:address', (_event, url) => listener(url)),
});
