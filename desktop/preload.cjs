const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ambianceDesktop', {
  navigate: (url) => ipcRenderer.invoke('ambiance:navigate', url),
  duration: (url) => ipcRenderer.invoke('ambiance:duration', url),
  onAddress: (listener) => ipcRenderer.on('ambiance:address', (_event, url) => listener(url)),
  position: (bounds) => ipcRenderer.send('ambiance:position', bounds),
  setVolume: (percent) => ipcRenderer.send('ambiance:volume', percent),
  setFade: (percent) => ipcRenderer.send('ambiance:fade', percent),
});
