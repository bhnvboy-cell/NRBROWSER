import { contextBridge, ipcRenderer } from 'electron';
import type { PagesAPI } from '../shared/types';

if (window.location.protocol === 'nr:') {
  const api: PagesAPI = {
    getHistory: (q) => ipcRenderer.invoke('pages:history:get', q),
    deleteHistoryItem: (id) => ipcRenderer.invoke('pages:history:del', id),
    clearHistory: () => ipcRenderer.invoke('pages:history:clear'),
    getBookmarks: () => ipcRenderer.invoke('pages:bookmarks:get'),
    addBookmark: (url, title) => ipcRenderer.invoke('pages:bookmarks:add', url, title),
    removeBookmark: (url) => ipcRenderer.invoke('pages:bookmarks:remove', url),
    getDownloads: () => ipcRenderer.invoke('pages:downloads:get'),
    onDownloads: (cb) => {
      ipcRenderer.on('pages:downloads:update', (_e, items) => cb(items));
    },
    startTurboDownload: (url) => ipcRenderer.invoke('pages:downloads:turbo', url),
    pauseDownload: (id) => ipcRenderer.invoke('pages:downloads:pause', id),
    resumeDownload: (id) => ipcRenderer.invoke('pages:downloads:resume', id),
    cancelDownload: (id) => ipcRenderer.invoke('pages:downloads:cancel', id),
    rescanDownload: (id) => ipcRenderer.invoke('pages:downloads:rescan', id),
    deleteDownloadFile: (id) => ipcRenderer.invoke('pages:downloads:delete', id),
    openDownload: (savePath) => ipcRenderer.invoke('pages:downloads:open', savePath),
    showDownloadInFolder: (savePath) => ipcRenderer.invoke('pages:downloads:folder', savePath),
    clearDownloads: () => ipcRenderer.invoke('pages:downloads:clear'),
    getSettings: () => ipcRenderer.invoke('pages:settings:get'),
    updateSettings: (patch) => ipcRenderer.invoke('pages:settings:update', patch),
    checkUpdates: () => ipcRenderer.invoke('pages:updates:check'),
    getExtensions: () => ipcRenderer.invoke('pages:ext:list'),
    loadExtension: () => ipcRenderer.invoke('pages:ext:load'),
    removeExtension: (id) => ipcRenderer.invoke('pages:ext:remove', id),
    exportEncryptedSync: (passphrase) => ipcRenderer.invoke('pages:sync:export', passphrase),
    importEncryptedSync: (passphrase) => ipcRenderer.invoke('pages:sync:import', passphrase),
    getPasswords: (query) => ipcRenderer.invoke('pages:passwords:get', query),
    savePassword: (origin, username, password) => ipcRenderer.invoke('pages:passwords:save', origin, username, password),
    deletePassword: (id) => ipcRenderer.invoke('pages:passwords:del', id),
    getCookieDomains: (query) => ipcRenderer.invoke('pages:cookies:domains', query),
    getBlockedCookies: () => ipcRenderer.invoke('pages:cookies:blocked'),
    deleteSiteCookies: (domain) => ipcRenderer.invoke('pages:cookies:delete-site', domain),
    clearAllCookiesAndCache: () => ipcRenderer.invoke('pages:cookies:clear-all'),
    getPerformanceStats: () => ipcRenderer.invoke('pages:perf:stats'),
    optimizeMemoryNow: () => ipcRenderer.invoke('pages:perf:optimize'),
    clearCacheOnly: () => ipcRenderer.invoke('pages:perf:clear-cache'),
    getThreatFeedStatus: () => ipcRenderer.invoke('pages:malware:status'),
    refreshThreatFeed: () => ipcRenderer.invoke('pages:malware:refresh'),
    onThemeChange: (cb) => {
      ipcRenderer.on('pages:theme:update', (_e, theme) => cb(theme));
    },
    navigate: (url) => ipcRenderer.invoke('pages:navigate', url),
  };
  contextBridge.exposeInMainWorld('nrPages', api);
}
