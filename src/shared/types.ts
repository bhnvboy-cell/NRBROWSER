export interface TabInfo {
  id: number;
  title: string;
  url: string;
  favicon?: string;
  pinned: boolean;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  active: boolean;
  splitSecondary?: boolean;
  sleeping?: boolean;
  workspace: string;
}

export interface BookmarkItem {
  id: number;
  url: string;
  title: string;
  createdAt: number;
}

export interface HistoryItem {
  id: number;
  url: string;
  title: string;
  visitedAt: number;
}

export type DownloadScanStatus = 'pending' | 'scanning' | 'safe' | 'caution' | 'danger' | 'error';

export interface DownloadItem {
  id: string;
  url: string;
  filename: string;
  savePath: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted';
  startedAt: number;
  speedBps?: number;
  etaSec?: number;
  segments?: number;
  category?: string;
  scanStatus?: DownloadScanStatus;
  scanSummary?: string;
  sha256?: string;
}

export type ThemeId =
  | 'neo-cosmos'
  | 'solar-light'
  | 'paper-light'
  | 'mint-light'
  | 'deep-nebula'
  | 'emerald-matrix'
  | 'crimson-flare';

export interface BrowserSettings {
  searchEngine: string;
  homepage: string;
  showBookmarksBar: boolean;
  defaultZoom: number;
  adBlockEnabled: boolean;
  httpsOnly: boolean;
  cookieShieldEnabled: boolean;
  blockThirdPartyCookies: boolean;
  clearCookiesOnExit: boolean;
  memorySaverEnabled: boolean;
  popupBlockerEnabled: boolean;
  corporateTrackingPrevention: boolean;
  antiMalwareEnabled: boolean;
  theme: ThemeId;
}

export interface ThreatFeedStatus {
  domainCount: number;
  updatedAt: number | null;
}

export interface PerformanceStats {
  cacheBytes: number;
  memoryMB: number;
  processCount: number;
  sleepingTabs: number;
  totalTabs: number;
}

export interface CookieDomainSummary {
  domain: string;
  count: number;
  insecureCount: number;
}

export interface BlockedCookieEvent {
  domain: string;
  name: string;
  reason: string;
  blockedAt: number;
}

export interface FindState {
  open: boolean;
  query: string;
  activeMatch: number;
  totalMatches: number;
}

export interface PwaInfo {
  id: number;
  name: string;
  startUrl: string;
  scope: string;
  installedAt: number;
}

export interface ExtensionInfo {
  id: string;
  name: string;
  version: string;
  path: string;
}

export interface PasswordEntry {
  id: number;
  origin: string;
  username: string;
  password: string;
  updatedAt: number;
}

export interface NoteItem {
  id: number;
  title: string;
  content: string;
  updatedAt: number;
}

export interface PaletteItem {
  kind: 'tab' | 'workspace' | 'bookmark' | 'history' | 'command';
  title: string;
  subtitle: string;
  action: string;
  payload?: string | number;
}

export interface BrowserState {
  tabs: TabInfo[];
  activeTabId: number | null;
  isMaximized: boolean;
  incognito: boolean;
  showBookmarksBar: boolean;
  bookmarks: BookmarkItem[];
  isBookmarked: boolean;
  zoomPercent: number;
  find: FindState;
  pwaInstallable: { name: string; startUrl: string; scope: string } | null;
  blockedCount: number;
  hasSavedPassword: boolean;
  hasLoadError: boolean;
  splitActive: boolean;
  notesOpen: boolean;
  activeWorkspace: string;
  workspaces: string[];
  theme: ThemeId;
}

export interface ChromeAPI {
  getState: () => Promise<BrowserState>;
  onState: (cb: (state: BrowserState) => void) => void;
  onFocusOmnibox: (cb: () => void) => void;
  onFocusFind: (cb: () => void) => void;
  newTab: (url?: string) => Promise<void>;
  newIncognito: () => Promise<void>;
  closeTab: (id: number) => Promise<void>;
  activateTab: (id: number) => Promise<void>;
  pinTab: (id: number) => Promise<void>;
  reorderTab: (fromIndex: number, toIndex: number) => Promise<void>;
  restoreClosedTab: () => Promise<void>;
  showTabMenu: (id: number) => Promise<void>;
  showAppMenu: () => Promise<void>;
  navigate: (input: string) => Promise<void>;
  goBack: () => Promise<void>;
  goForward: () => Promise<void>;
  reload: () => Promise<void>;
  stop: () => Promise<void>;
  toggleBookmark: () => Promise<void>;
  setZoom: (delta: number | 'reset') => Promise<void>;
  printPage: () => Promise<void>;
  findOpen: (open: boolean) => Promise<void>;
  findQuery: (query: string, forward?: boolean) => Promise<void>;
  installPwa: () => Promise<void>;
  openPasswordMenu: () => Promise<void>;
  toggleSplit: () => Promise<void>;
  toggleNotes: () => Promise<void>;
  togglePalette: () => Promise<void>;
  openThemeMenu: () => Promise<void>;
  switchWorkspace: (name: string) => Promise<void>;
  togglePip: () => Promise<void>;
  minimize: () => Promise<void>;
  maximize: () => Promise<void>;
  closeWindow: () => Promise<void>;
}

export interface PagesAPI {
  getHistory: (query?: string) => Promise<HistoryItem[]>;
  deleteHistoryItem: (id: number) => Promise<void>;
  clearHistory: () => Promise<void>;
  getBookmarks: () => Promise<BookmarkItem[]>;
  addBookmark: (url: string, title: string) => Promise<void>;
  removeBookmark: (url: string) => Promise<void>;
  getDownloads: () => Promise<DownloadItem[]>;
  onDownloads: (cb: (items: DownloadItem[]) => void) => void;
  startTurboDownload: (url: string) => Promise<string>;
  pauseDownload: (id: string) => Promise<void>;
  resumeDownload: (id: string) => Promise<void>;
  cancelDownload: (id: string) => Promise<void>;
  rescanDownload: (id: string) => Promise<void>;
  deleteDownloadFile: (id: string) => Promise<void>;
  openDownload: (savePath: string) => Promise<void>;
  showDownloadInFolder: (savePath: string) => Promise<void>;
  clearDownloads: () => Promise<void>;
  getSettings: () => Promise<BrowserSettings>;
  updateSettings: (patch: Partial<BrowserSettings>) => Promise<BrowserSettings>;
  checkUpdates: () => Promise<string>;
  getExtensions: () => Promise<ExtensionInfo[]>;
  loadExtension: () => Promise<ExtensionInfo[]>;
  removeExtension: (id: string) => Promise<ExtensionInfo[]>;
  exportEncryptedSync: (passphrase: string) => Promise<string>;
  importEncryptedSync: (passphrase: string) => Promise<string>;
  getPasswords: (query?: string) => Promise<PasswordEntry[]>;
  savePassword: (origin: string, username: string, password: string) => Promise<void>;
  deletePassword: (id: number) => Promise<void>;
  getCookieDomains: (query?: string) => Promise<CookieDomainSummary[]>;
  getBlockedCookies: () => Promise<BlockedCookieEvent[]>;
  deleteSiteCookies: (domain: string) => Promise<void>;
  clearAllCookiesAndCache: () => Promise<string>;
  getPerformanceStats: () => Promise<PerformanceStats>;
  optimizeMemoryNow: () => Promise<string>;
  clearCacheOnly: () => Promise<string>;
  getThreatFeedStatus: () => Promise<ThreatFeedStatus>;
  refreshThreatFeed: () => Promise<string>;
  onThemeChange: (cb: (theme: ThemeId) => void) => void;
  navigate: (url: string) => Promise<void>;
}
