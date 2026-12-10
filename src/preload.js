const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('omniPull', {
  getSettings: () => ipcRenderer.invoke('get-settings'),
  getChangelog: () => ipcRenderer.invoke('get-changelog'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadAndInstallUpdate: (payload) => ipcRenderer.invoke('download-and-install-update', payload),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  getSessionStatus: () => ipcRenderer.invoke('get-session-status'),
  clearSession: () => ipcRenderer.invoke('clear-session'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  openFolder: (folderPath) => ipcRenderer.invoke('open-folder', folderPath),
  revealFile: (filePath) => ipcRenderer.invoke('reveal-file', filePath),
  openLoginWindow: (url) => ipcRenderer.invoke('open-login-window', url),
  crawlUrl: (options) => ipcRenderer.invoke('crawl-url', options),
  cancelCrawl: () => ipcRenderer.invoke('cancel-crawl'),
  checkExistingFiles: (payload) => ipcRenderer.invoke('check-existing-files', payload),
  downloadItems: (payload) => ipcRenderer.invoke('download-items', payload),
  queueProbeUrl: (url) => ipcRenderer.invoke('queue-probe-url', url),
  queueDownloadItem: (payload) => ipcRenderer.invoke('queue-download-item', payload),
  cancelQueueDownload: () => ipcRenderer.invoke('cancel-queue-download'),

  onCrawlStatus: (callback) => {
    const listener = (_event, msg) => callback(msg);
    ipcRenderer.on('crawl-status', listener);
    return () => ipcRenderer.removeListener('crawl-status', listener);
  },

  onDownloadProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('download-progress', listener);
    return () => ipcRenderer.removeListener('download-progress', listener);
  },

  onQueueProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('queue-progress', listener);
    return () => ipcRenderer.removeListener('queue-progress', listener);
  },

  onUpdateDownloadProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('update-download-progress', listener);
    return () => ipcRenderer.removeListener('update-download-progress', listener);
  }
});
