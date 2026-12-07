/**
 * What the desktop app adds to the page: `window.friendlyConnect`. Its shape is
 * `DesktopBridge` in `src/desktop.ts`; keep the two in step. In a browser the
 * object does not exist, and the app behaves exactly as `npm run dev` does.
 *
 * CommonJS because a sandboxed preload cannot be an ES module.
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('friendlyConnect', {
  openToLan: () => ipcRenderer.invoke('open-to-lan'),

  onUpdateReady: (listener) => {
    const relay = (_event, version) => listener(version)
    ipcRenderer.on('update-ready', relay)
    // The download may have finished before this page subscribed.
    ipcRenderer.invoke('update-pending').then((version) => {
      if (version) listener(version)
    })
    return () => ipcRenderer.off('update-ready', relay)
  },

  installUpdate: () => ipcRenderer.invoke('install-update'),
})
