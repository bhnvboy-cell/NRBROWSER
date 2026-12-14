import { BaseWindow, dialog, Input, Menu, Session, WebContentsView } from 'electron';
import * as path from 'path';
import type { BrowserState, FindState, PaletteItem, TabInfo } from '../shared/types';
import { addBookmark, addHistory, getBookmarks, getHistory, getPasswordsForOrigin, getSettings, isBookmarked, removeBookmark, savePassword, updateSettings } from './db';
import { togglePictureInPicture } from './media';
import { detectManifest, installPwa, PwaManifestInfo } from './pwa';
import { checkUrlThreat, isSafeHttpUrl, isSafeNavigationUrl, isTrackerHost } from './security';

const BASE_CHROME_HEIGHT = 82;
const BOOKMARKS_BAR_HEIGHT = 30;
const FIND_BAR_HEIGHT = 40;
const NOTES_WIDTH = 310;
const DEFAULT_WORKSPACES = ['Cosmos', 'Work', 'Study', 'Media'];

interface TabEntry {
  id: number;
  view: WebContentsView;
  title: string;
  url: string;
  favicon?: string;
  pinned: boolean;
  isLoading: boolean;
  hasLoadError: boolean;
  zoomFactor: number;
  pwaManifest: PwaManifestInfo | null;
  workspace: string;
  sleeping: boolean;
  lastActiveAt: number;
}

interface ClosedTab {
  url: string;
  pinned: boolean;
}

export class TabManager {
  private tabs: TabEntry[] = [];
  private activeId: number | null = null;
  private splitTabId: number | null = null;
  private nextId = 1;
  private closedStack: ClosedTab[] = [];
  private find: FindState = { open: false, query: '', activeMatch: 0, totalMatches: 0 };
  private blockedCount = 0;
  private workspaces = [...DEFAULT_WORKSPACES];
  private activeWorkspace = DEFAULT_WORKSPACES[0];
  private activeByWorkspace = new Map<string, number>();
  private notesView: WebContentsView | null = null;
  private notesOpen = false;
  private paletteView: WebContentsView | null = null;
  private paletteOpen = false;
  private sleepTimer: NodeJS.Timeout;

  constructor(
    private readonly win: BaseWindow,
    private readonly chromeView: WebContentsView,
    private readonly tabSession: Session,
    public readonly incognito: boolean,
    private readonly onNewIncognito: () => void,
    private readonly onThemeUpdated?: () => void
  ) {
    this.win.on('resize', () => this.layout());
    this.win.on('maximize', () => this.emitState());
    this.win.on('unmaximize', () => this.emitState());
    this.sleepTimer = setInterval(() => this.autoSleepIdleTabs(), 2 * 60 * 1000);
    this.win.on('closed', () => clearInterval(this.sleepTimer));
  }

  getChromeHeight(): number {
    const settings = getSettings();
    return (
      BASE_CHROME_HEIGHT +
      (settings.showBookmarksBar ? BOOKMARKS_BAR_HEIGHT : 0) +
      (this.find.open ? FIND_BAR_HEIGHT : 0)
    );
  }

  getState(): BrowserState {
    const settings = getSettings();
    const active = this.getActive();
    const wsTabs = this.tabs.filter((t) => t.workspace === this.activeWorkspace);
    return {
      tabs: wsTabs.map((t): TabInfo => ({
        id: t.id,
        title: t.title || 'New Tab',
        url: t.url,
        favicon: t.favicon,
        pinned: t.pinned,
        isLoading: t.isLoading,
        canGoBack: !t.view.webContents.isDestroyed() && t.view.webContents.navigationHistory.canGoBack(),
        canGoForward: !t.view.webContents.isDestroyed() && t.view.webContents.navigationHistory.canGoForward(),
        active: t.id === this.activeId,
        splitSecondary: t.id === this.splitTabId,
        sleeping: t.sleeping,
        workspace: t.workspace,
      })),
      activeTabId: this.activeId,
      isMaximized: !this.win.isDestroyed() && this.win.isMaximized(),
      incognito: this.incognito,
      showBookmarksBar: settings.showBookmarksBar,
      bookmarks: getBookmarks(),
      isBookmarked: active ? isBookmarked(active.url) : false,
      zoomPercent: active ? Math.round(active.zoomFactor * 100) : 100,
      find: { ...this.find },
      pwaInstallable: !this.incognito && active ? active.pwaManifest : null,
      blockedCount: this.blockedCount,
      hasSavedPassword: active ? getPasswordsForOrigin(this.getOrigin(active.url)).length > 0 : false,
      hasLoadError: active ? active.hasLoadError : false,
      splitActive: this.splitTabId !== null,
      notesOpen: this.notesOpen,
      activeWorkspace: this.activeWorkspace,
      workspaces: [...this.workspaces],
      theme: settings.theme,
    };
  }

  incrementBlocked(): void {
    this.blockedCount++;
    this.emitState();
  }

  emitState(): void {
    if (!this.win.isDestroyed() && !this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.send('state:update', this.getState());
    }
  }

  layout(): void {
    if (this.win.isDestroyed()) return;
    const { width, height } = this.win.getContentBounds();
    const ch = this.getChromeHeight();
    const contentH = Math.max(0, height - ch);
    const notesW = this.notesOpen && this.notesView ? Math.min(NOTES_WIDTH, Math.floor(width * 0.4)) : 0;
    const contentW = Math.max(0, width - notesW);

    this.chromeView.setBounds({ x: 0, y: 0, width, height: ch });

    const active = this.getActive();
    const secondary = this.splitTabId !== null ? this.tabs.find((t) => t.id === this.splitTabId) : undefined;
    if (active && secondary && secondary.id !== active.id) {
      const gap = 3;
      const leftW = Math.max(0, Math.floor((contentW - gap) / 2));
      const rightW = Math.max(0, contentW - leftW - gap);
      active.view.setBounds({ x: 0, y: ch, width: leftW, height: contentH });
      secondary.view.setBounds({ x: leftW + gap, y: ch, width: rightW, height: contentH });
    } else if (active) {
      active.view.setBounds({ x: 0, y: ch, width: contentW, height: contentH });
    }

    if (this.notesOpen && this.notesView) {
      this.notesView.setBounds({ x: contentW, y: ch, width: notesW, height: contentH });
    }

    if (this.paletteOpen && this.paletteView) {
      const pw = Math.min(560, Math.max(320, width - 40));
      const ph = Math.min(410, Math.max(220, height - ch - 40));
      const px = Math.max(0, Math.floor((width - pw) / 2));
      const py = ch + 14;
      this.paletteView.setBounds({ x: px, y: py, width: pw, height: ph });
    }
  }

  createTab(rawUrl?: string, activate = true, pinned = false): number {
    const settings = getSettings();
    const url = this.resolveInput(rawUrl ?? settings.homepage);
    const id = this.nextId++;
    const zoomFactor = Math.max(0.25, Math.min(3, 1 + settings.defaultZoom * 0.1));

    const view = new WebContentsView({
      webPreferences: {
        session: this.tabSession,
        preload: path.join(__dirname, '../preload/pages.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const entry: TabEntry = {
      id,
      view,
      title: 'New Tab',
      url,
      pinned,
      isLoading: true,
      hasLoadError: false,
      zoomFactor,
      pwaManifest: null,
      workspace: this.activeWorkspace,
      sleeping: false,
      lastActiveAt: Date.now(),
    };

    const insertIdx = pinned ? this.tabs.filter((t) => t.pinned).length : this.tabs.length;
    this.tabs.splice(insertIdx, 0, entry);

    const wc = view.webContents;
    wc.on('page-title-updated', (_e, title) => {
      if (entry.sleeping) return;
      entry.title = title;
      this.emitState();
    });
    wc.on('page-favicon-updated', (_e, favicons) => {
      if (entry.sleeping) return;
      entry.favicon = favicons[0];
      this.emitState();
    });
    wc.on('did-start-loading', () => {
      if (entry.sleeping) return;
      entry.isLoading = true;
      entry.hasLoadError = false;
      this.emitState();
    });
    wc.on('did-stop-loading', () => {
      if (entry.sleeping) return;
      entry.isLoading = false;
      const loadedUrl = wc.getURL();
      if (loadedUrl && loadedUrl !== 'about:blank') entry.url = loadedUrl;
      wc.setZoomFactor(entry.zoomFactor);
      if (!this.incognito) {
        addHistory(entry.url, entry.title || entry.url);
        void detectManifest(wc).then((m) => {
          entry.pwaManifest = m;
          this.emitState();
        });
      }
      this.emitState();
    });
    wc.on('did-navigate', (_e, navUrl) => {
      if (entry.sleeping || navUrl === 'about:blank') return;
      entry.url = navUrl;
      this.emitState();
    });
    wc.on('did-navigate-in-page', (_e, navUrl) => {
      entry.url = navUrl;
      this.emitState();
    });
    wc.on('found-in-page', (_e, result) => {
      this.find.activeMatch = result.activeMatchOrdinal;
      this.find.totalMatches = result.matches;
      this.emitState();
    });
    wc.on('will-navigate', (event, navUrl) => {
      const fromInternal = wc.getURL().startsWith('nr://');
      if (!isSafeNavigationUrl(navUrl, fromInternal)) {
        event.preventDefault();
        return;
      }
      const threat = checkUrlThreat(navUrl);
      if (threat.dangerous) {
        event.preventDefault();
        this.showThreatInterstitial(entry, navUrl, threat.reason);
      }
    });
    wc.setWindowOpenHandler(({ url: targetUrl, disposition }) => {
      if (!isSafeHttpUrl(targetUrl)) {
        this.incrementBlocked();
        return { action: 'deny' };
      }
      if (getSettings().popupBlockerEnabled) {
        try {
          const host = new URL(targetUrl).hostname;
          if (disposition === 'new-window' || isTrackerHost(host)) {
            this.incrementBlocked();
            return { action: 'deny' };
          }
        } catch {
          this.incrementBlocked();
          return { action: 'deny' };
        }
      }
      this.createTab(targetUrl, true);
      return { action: 'deny' };
    });
    wc.on('before-input-event', (event, input) => {
      if (this.handleShortcut(input)) event.preventDefault();
    });

    wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      entry.isLoading = false;
      entry.hasLoadError = true;
      entry.title = 'Unable to connect';
      this.emitState();
      const safeUrl = validatedURL.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      const safeErr = `${errorDescription} (${errorCode})`.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Unable to connect</title><style>body{font-family:system-ui,sans-serif;background:#202124;color:#e8eaed;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}main{max-width:520px;padding:24px}h1{font-size:20px;margin:0 0 12px}p{color:#9aa0a6;word-break:break-all}code{color:#f28b82}button{margin-top:16px;padding:8px 16px;background:#8ab4f8;color:#202124;border:0;border-radius:6px;cursor:pointer;font-weight:600}</style></head><body><main><h1>This site can\u2019t be reached</h1><p>${safeUrl}</p><p><code>${safeErr}</code></p><button onclick="location.href='${safeUrl}'">Try again</button></main></body></html>`;
      void wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
    });

    const initialThreat = checkUrlThreat(url);
    if (initialThreat.dangerous) {
      this.showThreatInterstitial(entry, url, initialThreat.reason);
    } else {
      void wc.loadURL(url).catch(() => {});
    }
    if (activate || this.activeId === null) {
      this.activateTab(id);
    } else {
      this.emitState();
    }
    return id;
  }

  activateTab(id: number): void {
    const target = this.tabs.find((t) => t.id === id);
    if (!target) return;
    if (target.workspace !== this.activeWorkspace) {
      this.switchWorkspace(target.workspace, id);
      return;
    }
    if (this.splitTabId === id && this.activeId !== null && this.activeId !== id) {
      const prevPrimary = this.activeId;
      this.activeId = id;
      this.splitTabId = prevPrimary;
      this.activeByWorkspace.set(this.activeWorkspace, id);
      this.layout();
      target.view.webContents.focus();
      this.emitState();
      return;
    }
    const prev = this.getActive();
    if (prev && prev.id !== id) {
      prev.view.webContents.stopFindInPage('clearSelection');
      this.win.contentView.removeChildView(prev.view);
    }
    if (prev?.id !== id) {
      this.win.contentView.addChildView(target.view);
      this.ensureOverlayZOrder();
    }
    this.activeId = id;
    this.activeByWorkspace.set(this.activeWorkspace, id);
    target.lastActiveAt = Date.now();
    if (target.sleeping) {
      target.sleeping = false;
      target.isLoading = true;
      void target.view.webContents.loadURL(target.url).catch(() => {});
    }
    this.layout();
    target.view.webContents.focus();
    if (this.find.open && this.find.query) {
      target.view.webContents.findInPage(this.find.query);
    }
    this.emitState();
  }

  closeTab(id: number): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const [removed] = this.tabs.splice(idx, 1);

    if (!this.incognito && removed.url) {
      this.closedStack.push({ url: removed.url, pinned: removed.pinned });
      if (this.closedStack.length > 25) this.closedStack.shift();
    }
    if (removed.id === this.activeId || removed.id === this.splitTabId) {
      this.win.contentView.removeChildView(removed.view);
    }
    if (removed.id === this.splitTabId) {
      this.splitTabId = null;
    }
    removed.view.webContents.close();

    if (this.tabs.length === 0) {
      this.win.close();
      return;
    }
    if (removed.id === this.activeId) {
      if (this.splitTabId !== null) {
        const promoted = this.splitTabId;
        this.splitTabId = null;
        this.activeId = promoted;
        this.activeByWorkspace.set(this.activeWorkspace, promoted);
        this.layout();
        this.emitState();
        return;
      }
      const sameWs = this.tabs.filter((t) => t.workspace === this.activeWorkspace);
      if (sameWs.length > 0) {
        this.activeId = null;
        this.activateTab(sameWs[sameWs.length - 1].id);
      } else {
        const fallback = this.tabs[0];
        this.activeId = null;
        this.switchWorkspace(fallback.workspace, fallback.id);
      }
    } else {
      this.layout();
      this.emitState();
    }
  }

  restoreClosedTab(): void {
    const last = this.closedStack.pop();
    if (last) this.createTab(last.url, true, last.pinned);
  }

  pinTab(id: number): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const [tab] = this.tabs.splice(idx, 1);
    tab.pinned = !tab.pinned;
    const pinnedCount = this.tabs.filter((t) => t.pinned).length;
    this.tabs.splice(pinnedCount, 0, tab);
    this.emitState();
  }

  reorderTab(fromIndex: number, toIndex: number): void {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= this.tabs.length || toIndex >= this.tabs.length) {
      return;
    }
    const moving = this.tabs[fromIndex];
    if (moving.pinned !== this.tabs[toIndex].pinned) return;
    this.tabs.splice(fromIndex, 1);
    this.tabs.splice(toIndex, 0, moving);
    this.emitState();
  }

  showTabMenu(id: number): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    Menu.buildFromTemplate([
      { label: tab.pinned ? 'Unpin tab' : 'Pin tab', click: () => this.pinTab(id) },
      { label: 'Duplicate tab', click: () => this.createTab(tab.url, true) },
      { type: 'separator' },
      { label: 'Reopen closed tab', enabled: !this.incognito && this.closedStack.length > 0, click: () => this.restoreClosedTab() },
      { label: 'Close tab', click: () => this.closeTab(id) },
    ]).popup();
  }

  showAppMenu(): void {
    const settings = getSettings();
    const activeManifest = !this.incognito ? this.getActive()?.pwaManifest : null;
    Menu.buildFromTemplate([
      { label: 'New tab', accelerator: 'CmdOrCtrl+T', click: () => this.createTab() },
      { label: 'New Incognito window', accelerator: 'CmdOrCtrl+Shift+N', click: () => this.onNewIncognito() },
      { type: 'separator' },
      { label: 'History', accelerator: 'CmdOrCtrl+H', click: () => this.createTab('nr://history') },
      { label: 'Bookmarks', accelerator: 'CmdOrCtrl+Shift+O', click: () => this.createTab('nr://bookmarks') },
      {
        label: 'Show bookmarks bar',
        type: 'checkbox',
        checked: settings.showBookmarksBar,
        accelerator: 'CmdOrCtrl+Shift+B',
        click: () => this.toggleBookmarksBar(),
      },
      { label: 'Downloads', accelerator: 'CmdOrCtrl+J', click: () => this.createTab('nr://downloads') },
      { label: 'Passwords', click: () => this.createTab('nr://passwords') },
      { type: 'separator' },
      { label: 'Find in page', accelerator: 'CmdOrCtrl+F', click: () => this.openFind() },
      { label: 'Picture-in-Picture', accelerator: 'Alt+P', click: () => this.togglePip() },
      ...(activeManifest ? [{ label: `Install ${activeManifest.name}...`, click: () => this.installActivePwa() }] : []),
      { label: 'Print...', accelerator: 'CmdOrCtrl+P', click: () => this.printPage() },
      {
        label: 'Zoom',
        submenu: [
          { label: 'Zoom in', accelerator: 'CmdOrCtrl+=', click: () => this.setZoom(0.1) },
          { label: 'Zoom out', accelerator: 'CmdOrCtrl+-', click: () => this.setZoom(-0.1) },
          { label: 'Reset zoom', accelerator: 'CmdOrCtrl+0', click: () => this.setZoom('reset') },
        ],
      },
      { type: 'separator' },
      { label: 'Extensions', click: () => this.createTab('nr://extensions') },
      { label: 'Settings', click: () => this.createTab('nr://settings') },
    ]).popup();
  }

  navigate(input: string): void {
    const active = this.getActive();
    if (!active) return;
    const targetUrl = this.resolveInput(input);
    const threat = checkUrlThreat(targetUrl);
    if (threat.dangerous) {
      this.showThreatInterstitial(active, targetUrl, threat.reason);
      return;
    }
    void active.view.webContents.loadURL(targetUrl).catch(() => {});
    active.view.webContents.focus();
  }

  private showThreatInterstitial(entry: TabEntry, blockedUrl: string, reason: string): void {
    this.incrementBlocked();
    entry.isLoading = false;
    entry.hasLoadError = true;
    entry.title = 'Dangerous Site Blocked';
    entry.url = blockedUrl;
    this.emitState();
    const safeUrl = blockedUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const safeReason = reason.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Dangerous Site Blocked</title><style>body{font-family:system-ui,sans-serif;background:radial-gradient(ellipse at top,#4a0e14,#1a0709 65%);color:#fdecea;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}main{max-width:560px;padding:32px;border-radius:16px;background:rgba(30,10,12,0.88);border:1px solid rgba(255,82,82,0.45);box-shadow:0 12px 40px rgba(0,0,0,0.6)}h1{font-size:24px;margin:0 0 12px;color:#ff8a80}p{color:#f5c6cb;line-height:1.5;word-break:break-all}.reason{padding:10px 14px;border-radius:8px;background:rgba(255,82,82,0.14);border:1px solid rgba(255,82,82,0.3);color:#ffd6d6;font-weight:600;margin:14px 0}button{margin-top:16px;padding:10px 20px;background:#64ffda;color:#0e121b;border:0;border-radius:8px;cursor:pointer;font-weight:700;font-size:14px}button:hover{filter:brightness(1.08)}</style></head><body><main><h1>\u26D4 Dangerous Site Blocked</h1><p>NR BROWSER Anti-Malware Shield stopped this page from loading to protect your system:</p><p><strong>${safeUrl}</strong></p><div class="reason">${safeReason}</div><button onclick="history.length>1?history.back():location.href='nr://newtab'">\u2190 Back to Safety</button></main></body></html>`;
    void entry.view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
  }

  goBack(): void {
    const nav = this.getActive()?.view.webContents.navigationHistory;
    if (nav?.canGoBack()) nav.goBack();
  }

  goForward(): void {
    const nav = this.getActive()?.view.webContents.navigationHistory;
    if (nav?.canGoForward()) nav.goForward();
  }

  reload(): void {
    const wc = this.getActive()?.view.webContents;
    if (!wc) return;
    if (wc.isLoading()) wc.stop();
    else wc.reload();
  }

  stop(): void {
    this.getActive()?.view.webContents.stop();
  }

  toggleBookmark(): void {
    const active = this.getActive();
    if (!active || !active.url) return;
    if (isBookmarked(active.url)) removeBookmark(active.url);
    else addBookmark(active.url, active.title || active.url);
    this.emitState();
  }

  toggleBookmarksBar(): void {
    const curr = getSettings().showBookmarksBar;
    updateSettings({ showBookmarksBar: !curr });
    this.layout();
    this.emitState();
  }

  setZoom(delta: number | 'reset'): void {
    const active = this.getActive();
    if (!active) return;
    active.zoomFactor =
      delta === 'reset' ? 1 : Math.max(0.25, Math.min(3, Number((active.zoomFactor + delta).toFixed(2))));
    active.view.webContents.setZoomFactor(active.zoomFactor);
    this.emitState();
  }

  printPage(): void {
    this.getActive()?.view.webContents.print();
  }

  togglePip(): void {
    togglePictureInPicture(this.getActive()?.view.webContents);
  }

  installActivePwa(): void {
    const m = this.getActive()?.pwaManifest;
    if (m && !this.incognito) installPwa(m);
  }

  showPasswordMenu(): void {
    const active = this.getActive();
    const origin = active ? this.getOrigin(active.url) : '';
    const saved = origin ? getPasswordsForOrigin(origin) : [];
    const items: Electron.MenuItemConstructorOptions[] = [];

    if (origin && saved.length > 0) {
      for (const cred of saved) {
        items.push({
          label: `Autofill: ${cred.username}`,
          click: () => void this.autofillCredentials(cred.username, cred.password),
        });
      }
      items.push({ type: 'separator' });
    }

    if (origin && !this.incognito) {
      items.push({
        label: 'Save login from this page',
        click: () => void this.captureAndSaveLogin(origin),
      });
      items.push({ type: 'separator' });
    }

    items.push({
      label: 'Manage saved passwords...',
      click: () => this.createTab('nr://passwords'),
    });

    Menu.buildFromTemplate(items).popup();
  }

  private async autofillCredentials(username: string, password: string): Promise<void> {
    const wc = this.getActive()?.view.webContents;
    if (!wc || wc.isDestroyed()) return;
    const u = JSON.stringify(username);
    const p = JSON.stringify(password);
    await wc
      .executeJavaScript(
        `(() => {
          const setVal = (el, val) => {
            if (!el) return;
            const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
            if (proto && proto.set) proto.set.call(el, val);
            else el.value = val;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          const pw = document.querySelector('input[type="password"]');
          if (!pw) return false;
          const form = pw.closest('form') || document;
          const inputs = [...form.querySelectorAll('input')].filter(i => i.offsetParent !== null);
          const pwIdx = inputs.indexOf(pw);
          const user = inputs.slice(0, Math.max(0, pwIdx)).reverse().find(i => ['text', 'email', 'tel', ''].includes(i.type));
          setVal(user, ${u});
          setVal(pw, ${p});
          return true;
        })()`
      )
      .catch(() => {});
  }

  private async captureAndSaveLogin(origin: string): Promise<void> {
    const wc = this.getActive()?.view.webContents;
    if (!wc || wc.isDestroyed()) return;
    try {
      const res = (await wc.executeJavaScript(
        `(() => {
          const pw = [...document.querySelectorAll('input[type="password"]')].find(i => i.value);
          if (!pw) return null;
          const form = pw.closest('form') || document;
          const inputs = [...form.querySelectorAll('input')].filter(i => i !== pw && i.value && ['text', 'email', 'tel', ''].includes(i.type));
          const user = inputs[inputs.length - 1];
          return { username: user ? user.value.trim() : '', password: pw.value };
        })()`
      )) as { username: string; password: string } | null;

      if (!res || !res.username || !res.password) {
        await dialog.showMessageBox({
          type: 'info',
          title: 'Save Password',
          message: 'Type your username and password into the page form first, then click the key icon to save them locally.',
        });
        return;
      }
      savePassword(origin, res.username, res.password);
      this.emitState();
      await dialog.showMessageBox({
        type: 'info',
        title: 'Password Saved',
        message: `Saved encrypted login for ${res.username} on ${origin}.`,
      });
    } catch {
      // ignore
    }
  }

  private getOrigin(rawUrl: string): string {
    try {
      const u = new URL(rawUrl);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
    } catch {
      return '';
    }
  }

  toggleSplit(): void {
    if (this.splitTabId !== null) {
      const sec = this.tabs.find((t) => t.id === this.splitTabId);
      if (sec) this.win.contentView.removeChildView(sec.view);
      this.splitTabId = null;
      this.layout();
      this.emitState();
      return;
    }
    const wsTabs = this.tabs.filter((t) => t.workspace === this.activeWorkspace && t.id !== this.activeId);
    const secondId = wsTabs.length > 0 ? wsTabs[0].id : this.createTab('nr://newtab', false);
    const sec = this.tabs.find((t) => t.id === secondId);
    if (!sec) return;
    this.splitTabId = secondId;
    this.win.contentView.addChildView(sec.view);
    this.ensureOverlayZOrder();
    this.layout();
    this.emitState();
  }

  switchWorkspace(name: string, targetTabId?: number): void {
    if (!this.workspaces.includes(name)) return;
    if (name === this.activeWorkspace && targetTabId === undefined) return;

    if (this.activeId !== null) {
      this.activeByWorkspace.set(this.activeWorkspace, this.activeId);
      const curr = this.getActive();
      if (curr) this.win.contentView.removeChildView(curr.view);
    }
    if (this.splitTabId !== null) {
      const sec = this.tabs.find((t) => t.id === this.splitTabId);
      if (sec) this.win.contentView.removeChildView(sec.view);
      this.splitTabId = null;
    }

    this.activeWorkspace = name;
    this.activeId = null;
    const wsTabs = this.tabs.filter((t) => t.workspace === name);
    const preferred = targetTabId ?? this.activeByWorkspace.get(name);
    const next = wsTabs.find((t) => t.id === preferred) ?? wsTabs[0];
    if (next) {
      this.activateTab(next.id);
    } else {
      this.createTab('nr://newtab', true);
    }
  }

  toggleNotes(force?: boolean): void {
    const next = force !== undefined ? force : !this.notesOpen;
    if (next === this.notesOpen) return;
    this.notesOpen = next;
    if (next) {
      if (!this.notesView) {
        this.notesView = new WebContentsView({
          webPreferences: {
            preload: path.join(__dirname, '../preload/overlay.js'),
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
        this.notesView.webContents.on('before-input-event', (event, input) => {
          if (this.handleShortcut(input)) event.preventDefault();
        });
        void this.notesView.webContents.loadFile(path.join(__dirname, '../renderer/notes.html'));
      }
      this.win.contentView.addChildView(this.notesView);
      this.ensureOverlayZOrder();
      this.layout();
      this.notesView.webContents.focus();
    } else if (this.notesView) {
      this.win.contentView.removeChildView(this.notesView);
      this.layout();
      this.getActive()?.view.webContents.focus();
    }
    this.emitState();
  }

  togglePalette(force?: boolean): void {
    const next = force !== undefined ? force : !this.paletteOpen;
    if (next === this.paletteOpen) return;
    this.paletteOpen = next;
    if (next) {
      if (!this.paletteView) {
        this.paletteView = new WebContentsView({
          webPreferences: {
            preload: path.join(__dirname, '../preload/overlay.js'),
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
        void this.paletteView.webContents.loadFile(path.join(__dirname, '../renderer/palette.html'));
      }
      this.win.contentView.addChildView(this.paletteView);
      this.layout();
      this.paletteView.webContents.focus();
      void this.paletteView.webContents.executeJavaScript('window.focusPalette && window.focusPalette()').catch(() => {});
    } else if (this.paletteView) {
      this.win.contentView.removeChildView(this.paletteView);
      this.getActive()?.view.webContents.focus();
    }
  }

  queryPalette(raw: string): PaletteItem[] {
    const q = raw.trim().toLowerCase();
    const out: PaletteItem[] = [];

    const commands: PaletteItem[] = [
      { kind: 'command', title: 'Toggle Split-Screen (Dual Orbit)', subtitle: 'Ctrl+\\ — View two sites side-by-side', action: 'split' },
      { kind: 'command', title: 'Toggle Quick Notes Sidebar', subtitle: 'Ctrl+Shift+M — Local scratchpad', action: 'notes' },
      { kind: 'command', title: 'Cryo-Sleep Inactive Tabs (Free RAM)', subtitle: 'Suspend background tabs to save memory', action: 'sleep' },
      { kind: 'command', title: 'Theme: Solar Light', subtitle: 'Switch to clean daylight theme', action: 'theme', payload: 'solar-light' },
      { kind: 'command', title: 'Theme: Neo Cosmos (Dark)', subtitle: 'Switch to default dark cosmos theme', action: 'theme', payload: 'neo-cosmos' },
      { kind: 'command', title: 'Theme: Paper Light', subtitle: 'Switch to warm cream paper theme', action: 'theme', payload: 'paper-light' },
      { kind: 'command', title: 'Theme: Deep Nebula (Dark)', subtitle: 'Switch to cosmic violet theme', action: 'theme', payload: 'deep-nebula' },
      { kind: 'command', title: 'New Tab', subtitle: 'Ctrl+T', action: 'newtab' },
      { kind: 'command', title: 'New Incognito Window', subtitle: 'Ctrl+Shift+N', action: 'incognito' },
      { kind: 'command', title: 'Open Passwords Vault', subtitle: 'nr://passwords', action: 'url', payload: 'nr://passwords' },
      { kind: 'command', title: 'Open Bookmarks', subtitle: 'nr://bookmarks', action: 'url', payload: 'nr://bookmarks' },
      { kind: 'command', title: 'Open History', subtitle: 'nr://history', action: 'url', payload: 'nr://history' },
      { kind: 'command', title: 'Open Downloads', subtitle: 'nr://downloads', action: 'url', payload: 'nr://downloads' },
      { kind: 'command', title: 'Open Extensions', subtitle: 'nr://extensions', action: 'url', payload: 'nr://extensions' },
      { kind: 'command', title: 'Open Settings', subtitle: 'nr://settings', action: 'url', payload: 'nr://settings' },
      { kind: 'command', title: 'Picture-in-Picture', subtitle: 'Alt+P', action: 'pip' },
    ];

    for (const ws of this.workspaces) {
      const item: PaletteItem = {
        kind: 'workspace',
        title: `Galaxy: ${ws}`,
        subtitle: ws === this.activeWorkspace ? 'Current workspace' : 'Switch workspace',
        action: 'workspace',
        payload: ws,
      };
      if (!q || item.title.toLowerCase().includes(q) || 'workspace'.includes(q)) out.push(item);
    }

    for (const t of this.tabs) {
      if (!q || t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q)) {
        out.push({ kind: 'tab', title: t.title || 'New Tab', subtitle: `[${t.workspace}] ${t.url}`, action: 'tab', payload: t.id });
      }
    }

    for (const c of commands) {
      if (!q || c.title.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q)) out.push(c);
    }

    for (const bm of getBookmarks()) {
      if (!q || bm.title.toLowerCase().includes(q) || bm.url.toLowerCase().includes(q)) {
        out.push({ kind: 'bookmark', title: bm.title, subtitle: bm.url, action: 'url', payload: bm.url });
      }
    }

    if (q) {
      for (const h of getHistory(q).slice(0, 6)) {
        out.push({ kind: 'history', title: h.title, subtitle: h.url, action: 'url', payload: h.url });
      }
      out.push({ kind: 'command', title: `Go to / Search "${raw.trim()}"`, subtitle: 'Open in current tab', action: 'navigate', payload: raw.trim() });
    }

    return out.slice(0, 24);
  }

  runPaletteItem(item: PaletteItem): void {
    this.togglePalette(false);
    if (item.action === 'tab' && typeof item.payload === 'number') this.activateTab(item.payload);
    else if (item.action === 'workspace' && typeof item.payload === 'string') this.switchWorkspace(item.payload);
    else if (item.action === 'url' && typeof item.payload === 'string') this.createTab(item.payload, true);
    else if (item.action === 'navigate' && typeof item.payload === 'string') this.navigate(item.payload);
    else if (item.action === 'split') this.toggleSplit();
    else if (item.action === 'notes') this.toggleNotes();
    else if (item.action === 'sleep') this.sleepInactiveTabsNow();
    else if (item.action === 'theme' && typeof item.payload === 'string') {
      updateSettings({ theme: item.payload as BrowserState['theme'] });
      this.onThemeUpdated?.();
    }
    else if (item.action === 'newtab') this.createTab();
    else if (item.action === 'incognito') this.onNewIncognito();
    else if (item.action === 'pip') this.togglePip();
  }

  sleepInactiveTabsNow(): number {
    let count = 0;
    for (const t of this.tabs) {
      if (this.canSleepTab(t)) {
        this.putTabToSleep(t);
        count++;
      }
    }
    if (count > 0) this.emitState();
    return count;
  }

  getTabCounts(): { total: number; sleeping: number } {
    return {
      total: this.tabs.length,
      sleeping: this.tabs.filter((t) => t.sleeping).length,
    };
  }

  private canSleepTab(t: TabEntry): boolean {
    if (t.sleeping || t.pinned) return false;
    if (t.id === this.activeId || t.id === this.splitTabId) return false;
    if (t.url.startsWith('nr://') || t.url === 'about:blank') return false;
    if (t.view.webContents.isDestroyed() || t.view.webContents.isCurrentlyAudible()) return false;
    return true;
  }

  private putTabToSleep(t: TabEntry): void {
    t.sleeping = true;
    t.isLoading = false;
    void t.view.webContents.loadURL('about:blank').catch(() => {});
  }

  private autoSleepIdleTabs(): void {
    if (!getSettings().memorySaverEnabled) return;
    const cutoff = Date.now() - 15 * 60 * 1000;
    let slept = false;
    for (const t of this.tabs) {
      if (t.lastActiveAt < cutoff && this.canSleepTab(t)) {
        this.putTabToSleep(t);
        slept = true;
      }
    }
    if (slept) this.emitState();
  }

  getActivePageInfo(): { title: string; url: string } {
    const active = this.getActive();
    return { title: active?.title ?? '', url: active?.url ?? '' };
  }

  private ensureOverlayZOrder(): void {
    if (this.paletteOpen && this.paletteView) {
      this.win.contentView.removeChildView(this.paletteView);
      this.win.contentView.addChildView(this.paletteView);
    }
  }

  getActiveWebContents() {
    return this.getActive()?.view.webContents;
  }

  openFind(): void {
    this.find.open = true;
    this.layout();
    this.emitState();
    this.chromeView.webContents.focus();
    this.chromeView.webContents.send('find:focus');
  }

  findOpen(open: boolean): void {
    this.find.open = open;
    if (!open) {
      this.find.query = '';
      this.find.activeMatch = 0;
      this.find.totalMatches = 0;
      this.getActive()?.view.webContents.stopFindInPage('clearSelection');
    }
    this.layout();
    this.emitState();
    if (open) {
      this.chromeView.webContents.focus();
      this.chromeView.webContents.send('find:focus');
    } else {
      this.getActive()?.view.webContents.focus();
    }
  }

  findQuery(query: string, forward = true): void {
    const wc = this.getActive()?.view.webContents;
    this.find.query = query;
    if (!wc || !query) {
      this.find.activeMatch = 0;
      this.find.totalMatches = 0;
      wc?.stopFindInPage('clearSelection');
      this.emitState();
      return;
    }
    wc.findInPage(query, { forward, findNext: true });
  }

  handleShortcut(input: Input): boolean {
    if (input.type !== 'keyDown') return false;
    const ctrl = input.control || input.meta;
    const key = input.key.toLowerCase();

    if (ctrl && !input.shift && key === 't') { this.createTab(); return true; }
    if (ctrl && input.shift && key === 't') { this.restoreClosedTab(); return true; }
    if (ctrl && input.shift && key === 'n') { this.onNewIncognito(); return true; }
    if (ctrl && input.shift && key === 'b') { this.toggleBookmarksBar(); return true; }
    if (ctrl && input.shift && key === 'o') { this.createTab('nr://bookmarks'); return true; }
    if (ctrl && !input.shift && key === 'w') { if (this.activeId !== null) this.closeTab(this.activeId); return true; }
    if (ctrl && !input.shift && key === 'h') { this.createTab('nr://history'); return true; }
    if (ctrl && !input.shift && key === 'j') { this.createTab('nr://downloads'); return true; }
    if (ctrl && !input.shift && key === 'd') { this.toggleBookmark(); return true; }
    if (ctrl && !input.shift && key === 'k') { this.togglePalette(); return true; }
    if (ctrl && !input.shift && key === '\\') { this.toggleSplit(); return true; }
    if (ctrl && input.shift && key === 'm') { this.toggleNotes(); return true; }
    if (ctrl && !input.shift && key === 'f') { this.openFind(); return true; }
    if (ctrl && !input.shift && key === 'p') { this.printPage(); return true; }
    if (ctrl && (key === '=' || key === '+')) { this.setZoom(0.1); return true; }
    if (ctrl && key === '-') { this.setZoom(-0.1); return true; }
    if (ctrl && key === '0') { this.setZoom('reset'); return true; }
    if (ctrl && key === 'tab') { this.cycleTab(input.shift ? -1 : 1); return true; }
    if (ctrl && key >= '1' && key <= '9') {
      const idx = key === '9' ? this.tabs.length - 1 : Number(key) - 1;
      if (this.tabs[idx]) this.activateTab(this.tabs[idx].id);
      return true;
    }
    if ((ctrl && key === 'l') || key === 'f6') {
      this.chromeView.webContents.focus();
      this.chromeView.webContents.send('omnibox:focus');
      return true;
    }
    if ((ctrl && key === 'r') || key === 'f5') { this.reload(); return true; }
    if (input.alt && key === 'p') { this.togglePip(); return true; }
    if (input.alt && key === 'arrowleft') { this.goBack(); return true; }
    if (input.alt && key === 'arrowright') { this.goForward(); return true; }
    if (key === 'escape') {
      if (this.paletteOpen) this.togglePalette(false);
      else if (this.find.open) this.findOpen(false);
      else this.stop();
      return true;
    }
    return false;
  }

  private cycleTab(delta: number): void {
    if (this.tabs.length < 2 || this.activeId === null) return;
    const idx = this.tabs.findIndex((t) => t.id === this.activeId);
    this.activateTab(this.tabs[(idx + delta + this.tabs.length) % this.tabs.length].id);
  }

  private getActive(): TabEntry | undefined {
    return this.tabs.find((t) => t.id === this.activeId);
  }

  private resolveInput(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return getSettings().homepage;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
    if (!/\s/.test(trimmed) && (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?(\/|$)/i.test(trimmed) || trimmed.includes('.'))) {
      const scheme = /^(localhost|(\d{1,3}\.){3}\d{1,3})/i.test(trimmed) ? 'http://' : 'https://';
      return scheme + trimmed;
    }
    return getSettings().searchEngine + encodeURIComponent(trimmed);
  }
}
