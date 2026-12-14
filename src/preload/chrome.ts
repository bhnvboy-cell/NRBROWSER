import { contextBridge, ipcRenderer } from 'electron';
import type { BrowserState, ChromeAPI } from '../shared/types';

const api: ChromeAPI = {
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => {
    ipcRenderer.on('state:update', (_e, state: BrowserState) => cb(state));
  },
  onFocusOmnibox: (cb) => {
    ipcRenderer.on('omnibox:focus', () => cb());
  },
  onFocusFind: (cb) => {
    ipcRenderer.on('find:focus', () => cb());
  },
  newTab: (url) => ipcRenderer.invoke('tab:new', url),
  newIncognito: () => ipcRenderer.invoke('win:incognito'),
  closeTab: (id) => ipcRenderer.invoke('tab:close', id),
  activateTab: (id) => ipcRenderer.invoke('tab:activate', id),
  pinTab: (id) => ipcRenderer.invoke('tab:pin', id),
  reorderTab: (fromIndex, toIndex) => ipcRenderer.invoke('tab:reorder', fromIndex, toIndex),
  restoreClosedTab: () => ipcRenderer.invoke('tab:restore'),
  showTabMenu: (id) => ipcRenderer.invoke('tab:menu', id),
  showAppMenu: () => ipcRenderer.invoke('app:menu'),
  navigate: (input) => ipcRenderer.invoke('nav:go', input),
  goBack: () => ipcRenderer.invoke('nav:back'),
  goForward: () => ipcRenderer.invoke('nav:forward'),
  reload: () => ipcRenderer.invoke('nav:reload'),
  stop: () => ipcRenderer.invoke('nav:stop'),
  toggleBookmark: () => ipcRenderer.invoke('bookmark:toggle'),
  setZoom: (delta) => ipcRenderer.invoke('zoom:set', delta),
  printPage: () => ipcRenderer.invoke('page:print'),
  findOpen: (open) => ipcRenderer.invoke('find:open', open),
  findQuery: (query, forward) => ipcRenderer.invoke('find:query', query, forward),
  installPwa: () => ipcRenderer.invoke('pwa:install'),
  openPasswordMenu: () => ipcRenderer.invoke('passwords:menu'),
  toggleSplit: () => ipcRenderer.invoke('split:toggle'),
  toggleNotes: () => ipcRenderer.invoke('notes:toggle'),
  togglePalette: () => ipcRenderer.invoke('palette:toggle'),
  openThemeMenu: () => ipcRenderer.invoke('theme:menu'),
  switchWorkspace: (name) => ipcRenderer.invoke('workspace:switch', name),
  togglePip: () => ipcRenderer.invoke('media:pip'),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  maximize: () => ipcRenderer.invoke('win:maximize'),
  closeWindow: () => ipcRenderer.invoke('win:close'),
};

contextBridge.exposeInMainWorld('nrBrowser', api);
