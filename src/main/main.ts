import { app, BaseWindow, globalShortcut, ipcMain, IpcMainInvokeEvent, Menu, nativeTheme, net, protocol, session, shell, WebContents, WebContentsView } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';
import type { BrowserSettings, PaletteItem, ThemeId } from '../shared/types';
import {
  addBookmark,
  clearDownloads,
  clearHistory,
  createNote,
  deleteHistoryItem,
  deleteNote,
  deletePassword,
  getBookmarks,
  getDownloads,
  getHistory,
  getNotes,
  getPasswords,
  getSettings,
  initDb,
  removeBookmark,
  savePassword,
  updateNote,
  updateSettings,
} from './db';
import {
  attachDownloadHandler,
  cancelDownload,
  deleteDownloadFile,
  getEnrichedDownloads,
  pauseDownload,
  rescanDownload,
  resumeDownload,
  startTurboDownload,
} from './downloads';
import { listLoadedExtensions, loadSavedExtensions, pickAndLoadExtension, removeLoadedExtension } from './extensions';
import { attachMediaHandlers, configureMediaAndGpuFlags, registerMediaKeys } from './media';
import { openPwaWindow } from './pwa';
import { asBool, asInt, asString, attachSecurityHandlers, getBlockedCookieLog, getThreatFeedStatus, isSafeHttpUrl, loadLocalThreatFeed, refreshThreatFeed } from './security';
import { exportEncryptedSync, importEncryptedSync } from './sync';
import { TabManager } from './tabs';
import { checkForUpdates, initAutoUpdater } from './updater';

app.enableSandbox();
configureMediaAndGpuFlags();

protocol.registerSchemesAsPrivileged([
  { scheme: 'nr', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const managers = new Map<number, TabManager>();

function getWindowFromSender(sender: WebContents): BaseWindow | undefined {
  return BaseWindow.getAllWindows().find((w) =>
    w.contentView.children.some((v) => v instanceof WebContentsView && v.webContents.id === sender.id)
  );
}

function getManager(event: IpcMainInvokeEvent): TabManager | undefined {
  const win = getWindowFromSender(event.sender);
  return win ? managers.get(win.id) : undefined;
}

function assertChromeSender(event: IpcMainInvokeEvent): void {
  const url = event.sender.getURL();
  if (!url.startsWith('file://') || !url.endsWith('/dist/renderer/index.html')) {
    throw new Error('Forbidden');
  }
}

function assertInternalPage(event: IpcMainInvokeEvent): void {
  if (!event.sender.getURL().startsWith('nr://')) {
    throw new Error('Forbidden');
  }
}

function assertOverlaySender(event: IpcMainInvokeEvent): void {
  const url = event.sender.getURL();
  if (!url.startsWith('file://') || (!url.endsWith('/dist/renderer/notes.html') && !url.endsWith('/dist/renderer/palette.html'))) {
    throw new Error('Forbidden');
  }
}

const THEME_OPTIONS: { id: ThemeId; label: string; isLight: boolean }[] = [
  { id: 'neo-cosmos', label: 'Neo Cosmos (Dark)', isLight: false },
  { id: 'solar-light', label: 'Solar Light (Light)', isLight: true },
  { id: 'paper-light', label: 'Paper Cream (Light)', isLight: true },
  { id: 'mint-light', label: 'Mint Ice (Light)', isLight: true },
  { id: 'deep-nebula', label: 'Deep Nebula (Dark)', isLight: false },
  { id: 'emerald-matrix', label: 'Emerald Matrix (Dark)', isLight: false },
  { id: 'crimson-flare', label: 'Crimson Flare (Dark)', isLight: false },
];

function applyThemeEverywhere(): void {
  const theme = getSettings().theme;
  const info = THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0];
  nativeTheme.themeSource = info.isLight ? 'light' : 'dark';
  broadcastAll();
  for (const w of BaseWindow.getAllWindows()) {
    for (const v of w.contentView.children) {
      if (v instanceof WebContentsView && !v.webContents.isDestroyed()) {
        const u = v.webContents.getURL();
        if (u.startsWith('nr://')) {
          v.webContents.send('pages:theme:update', theme);
        }
      }
    }
  }
}

function broadcastAll(): void {
  for (const mgr of managers.values()) mgr.emitState();
}

function extractLaunchUrl(argv: string[]): string | undefined {
  const arg = argv.slice(1).find((a) => !a.startsWith('--') && (/^https?:\/\//i.test(a) || /\.(html?|pdf)$/i.test(a)));
  if (!arg) return undefined;
  return /^https?:\/\//i.test(arg) ? arg : fs.existsSync(arg) ? pathToFileURL(path.resolve(arg)).toString() : undefined;
}

function createBrowserWindow(incognito = false, initialUrl?: string): void {
  const iconPath = path.join(__dirname, '../../build/icon.png');
  const win = new BaseWindow({
    width: 1280,
    height: 800,
    minWidth: 500,
    minHeight: 400,
    frame: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: incognito ? '#171224' : '#121620',
    title: incognito ? 'NR BROWSER (Incognito)' : 'NR BROWSER',
  });

  const tabSession = incognito
    ? session.fromPartition(`incognito-${Date.now()}`, { cache: false })
    : session.defaultSession;

  attachMediaHandlers(tabSession);
  attachSecurityHandlers(tabSession, incognito, () => {
    for (const m of managers.values()) {
      if (m.incognito === incognito) m.incrementBlocked();
    }
  });

  attachDownloadHandler(tabSession, incognito, (items) => {
    for (const mgr of managers.values()) {
      mgr.emitState();
    }
    for (const w of BaseWindow.getAllWindows()) {
      for (const v of w.contentView.children) {
        if (v instanceof WebContentsView && v.webContents.getURL().startsWith('nr://')) {
          v.webContents.send('pages:downloads:update', items);
        }
      }
    }
  });

  const chromeView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, '../preload/chrome.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const winId = win.id;
  const mgr = new TabManager(win, chromeView, tabSession, incognito, () => createBrowserWindow(true), applyThemeEverywhere);
  managers.set(winId, mgr);

  win.contentView.addChildView(chromeView);
  chromeView.setBounds({ x: 0, y: 0, width: 1280, height: mgr.getChromeHeight() });

  chromeView.webContents.on('before-input-event', (event, input) => {
    if (mgr.handleShortcut(input)) event.preventDefault();
  });

  win.on('closed', () => {
    managers.delete(winId);
  });

  void chromeView.webContents.loadFile(path.join(__dirname, '../renderer/index.html'));
  chromeView.webContents.once('did-finish-load', () => {
    mgr.createTab(initialUrl ?? (incognito ? 'nr://newtab' : undefined));
  });
  win.show();
  win.focus();
}

function registerIpc(): void {
  ipcMain.handle('state:get', (e) => { assertChromeSender(e); return getManager(e)?.getState(); });
  ipcMain.handle('tab:new', (e, url?: unknown) => {
    assertChromeSender(e);
    getManager(e)?.createTab(url === undefined ? undefined : asString(url));
  });
  ipcMain.handle('win:incognito', (e) => { assertChromeSender(e); createBrowserWindow(true); });
  ipcMain.handle('tab:close', (e, id: unknown) => { assertChromeSender(e); getManager(e)?.closeTab(asInt(id, 1)); });
  ipcMain.handle('tab:activate', (e, id: unknown) => { assertChromeSender(e); getManager(e)?.activateTab(asInt(id, 1)); });
  ipcMain.handle('tab:pin', (e, id: unknown) => { assertChromeSender(e); getManager(e)?.pinTab(asInt(id, 1)); });
  ipcMain.handle('tab:reorder', (e, from: unknown, to: unknown) => {
    assertChromeSender(e);
    getManager(e)?.reorderTab(asInt(from, 0), asInt(to, 0));
  });
  ipcMain.handle('tab:restore', (e) => { assertChromeSender(e); getManager(e)?.restoreClosedTab(); });
  ipcMain.handle('tab:menu', (e, id: unknown) => { assertChromeSender(e); getManager(e)?.showTabMenu(asInt(id, 1)); });
  ipcMain.handle('app:menu', (e) => { assertChromeSender(e); getManager(e)?.showAppMenu(); });
  ipcMain.handle('nav:go', (e, input: unknown) => { assertChromeSender(e); getManager(e)?.navigate(asString(input)); });
  ipcMain.handle('nav:back', (e) => { assertChromeSender(e); getManager(e)?.goBack(); });
  ipcMain.handle('nav:forward', (e) => { assertChromeSender(e); getManager(e)?.goForward(); });
  ipcMain.handle('nav:reload', (e) => { assertChromeSender(e); getManager(e)?.reload(); });
  ipcMain.handle('nav:stop', (e) => { assertChromeSender(e); getManager(e)?.stop(); });
  ipcMain.handle('bookmark:toggle', (e) => { assertChromeSender(e); getManager(e)?.toggleBookmark(); });
  ipcMain.handle('zoom:set', (e, delta: unknown) => {
    assertChromeSender(e);
    if (delta !== 'reset' && typeof delta !== 'number') throw new Error('Invalid zoom');
    getManager(e)?.setZoom(delta);
  });
  ipcMain.handle('page:print', (e) => { assertChromeSender(e); getManager(e)?.printPage(); });
  ipcMain.handle('find:open', (e, open: unknown) => { assertChromeSender(e); getManager(e)?.findOpen(asBool(open)); });
  ipcMain.handle('find:query', (e, q: unknown, fwd?: unknown) => {
    assertChromeSender(e);
    getManager(e)?.findQuery(asString(q, 512), fwd === undefined ? true : asBool(fwd));
  });
  ipcMain.handle('pwa:install', (e) => { assertChromeSender(e); getManager(e)?.installActivePwa(); });
  ipcMain.handle('passwords:menu', (e) => { assertChromeSender(e); getManager(e)?.showPasswordMenu(); });
  ipcMain.handle('split:toggle', (e) => { assertChromeSender(e); getManager(e)?.toggleSplit(); });
  ipcMain.handle('notes:toggle', (e) => { assertChromeSender(e); getManager(e)?.toggleNotes(); });
  ipcMain.handle('palette:toggle', (e) => { assertChromeSender(e); getManager(e)?.togglePalette(); });
  ipcMain.handle('theme:menu', (e) => {
    assertChromeSender(e);
    const current = getSettings().theme;
    Menu.buildFromTemplate(
      THEME_OPTIONS.map((t) => ({
        label: t.label,
        type: 'radio',
        checked: t.id === current,
        click: () => {
          updateSettings({ theme: t.id });
          applyThemeEverywhere();
        },
      }))
    ).popup();
  });
  ipcMain.handle('workspace:switch', (e, name: unknown) => {
    assertChromeSender(e);
    getManager(e)?.switchWorkspace(asString(name, 64));
  });
  ipcMain.handle('media:pip', (e) => { assertChromeSender(e); getManager(e)?.togglePip(); });

  // Overlay IPC (Notes sidebar & Command Palette)
  ipcMain.handle('overlay:notes:get', (e) => { assertOverlaySender(e); return getNotes(); });
  ipcMain.handle('overlay:notes:create', (e) => { assertOverlaySender(e); return createNote(); });
  ipcMain.handle('overlay:notes:update', (e, id: unknown, title: unknown, content: unknown) => {
    assertOverlaySender(e);
    updateNote(asInt(id, 1), asString(title, 256), asString(content, 50000));
  });
  ipcMain.handle('overlay:notes:delete', (e, id: unknown) => {
    assertOverlaySender(e);
    deleteNote(asInt(id, 1));
  });
  ipcMain.handle('overlay:active-page', (e) => {
    assertOverlaySender(e);
    return getManager(e)?.getActivePageInfo() ?? { title: '', url: '' };
  });
  ipcMain.handle('overlay:notes:close', (e) => { assertOverlaySender(e); getManager(e)?.toggleNotes(false); });
  ipcMain.handle('overlay:palette:query', (e, q: unknown) => {
    assertOverlaySender(e);
    return getManager(e)?.queryPalette(asString(q, 256)) ?? [];
  });
  ipcMain.handle('overlay:palette:run', (e, item: PaletteItem) => {
    assertOverlaySender(e);
    if (item && typeof item === 'object' && typeof item.action === 'string') {
      getManager(e)?.runPaletteItem(item);
    }
  });
  ipcMain.handle('overlay:palette:close', (e) => { assertOverlaySender(e); getManager(e)?.togglePalette(false); });
  ipcMain.handle('win:minimize', (e) => { assertChromeSender(e); getWindowFromSender(e.sender)?.minimize(); });
  ipcMain.handle('win:maximize', (e) => {
    assertChromeSender(e);
    const win = getWindowFromSender(e.sender);
    if (win) win.isMaximized() ? win.unmaximize() : win.maximize();
  });
  ipcMain.handle('win:close', (e) => { assertChromeSender(e); getWindowFromSender(e.sender)?.close(); });

  // Internal nr:// pages IPC
  ipcMain.handle('pages:history:get', (e, q?: unknown) => { assertInternalPage(e); return getHistory(q === undefined ? undefined : asString(q, 512)); });
  ipcMain.handle('pages:history:del', (e, id: unknown) => { assertInternalPage(e); deleteHistoryItem(asInt(id, 1)); });
  ipcMain.handle('pages:history:clear', (e) => { assertInternalPage(e); clearHistory(); });
  ipcMain.handle('pages:bookmarks:get', (e) => { assertInternalPage(e); return getBookmarks(); });
  ipcMain.handle('pages:bookmarks:add', (e, url: unknown, title: unknown) => {
    assertInternalPage(e); addBookmark(asString(url), asString(title, 512)); broadcastAll();
  });
  ipcMain.handle('pages:bookmarks:remove', (e, url: unknown) => {
    assertInternalPage(e); removeBookmark(asString(url)); broadcastAll();
  });
  ipcMain.handle('pages:downloads:get', (e) => { assertInternalPage(e); return getEnrichedDownloads(); });
  ipcMain.handle('pages:downloads:turbo', (e, url: unknown) => {
    assertInternalPage(e);
    return startTurboDownload(asString(url, 2048).trim());
  });
  ipcMain.handle('pages:downloads:pause', (e, id: unknown) => { assertInternalPage(e); pauseDownload(asString(id, 128)); });
  ipcMain.handle('pages:downloads:resume', (e, id: unknown) => { assertInternalPage(e); resumeDownload(asString(id, 128)); });
  ipcMain.handle('pages:downloads:cancel', (e, id: unknown) => { assertInternalPage(e); cancelDownload(asString(id, 128)); });
  ipcMain.handle('pages:downloads:rescan', (e, id: unknown) => { assertInternalPage(e); return rescanDownload(asString(id, 128)); });
  ipcMain.handle('pages:downloads:delete', (e, id: unknown) => { assertInternalPage(e); deleteDownloadFile(asString(id, 128)); });
  ipcMain.handle('pages:downloads:open', (e, savePath: unknown) => {
    assertInternalPage(e);
    const target = asString(savePath, 1024);
    const rec = getDownloads().find((d) => d.savePath === target);
    if (!rec) throw new Error('Unknown download');
    if (rec.scanStatus === 'danger') throw new Error('Blocked dangerous file');
    return shell.openPath(target);
  });
  ipcMain.handle('pages:downloads:folder', (e, savePath: unknown) => {
    assertInternalPage(e);
    const target = asString(savePath, 1024);
    if (!getDownloads().some((d) => d.savePath === target)) throw new Error('Unknown download');
    shell.showItemInFolder(target);
  });
  ipcMain.handle('pages:downloads:clear', (e) => { assertInternalPage(e); clearDownloads(); });
  ipcMain.handle('pages:settings:get', (e) => { assertInternalPage(e); return getSettings(); });
  ipcMain.handle('pages:settings:update', (e, patch: Partial<BrowserSettings>) => {
    assertInternalPage(e);
    if (!patch || typeof patch !== 'object') throw new Error('Invalid settings');
    const clean: Partial<BrowserSettings> = {};
    if (patch.searchEngine !== undefined) clean.searchEngine = asString(patch.searchEngine, 512);
    if (patch.homepage !== undefined) clean.homepage = asString(patch.homepage, 512);
    if (patch.showBookmarksBar !== undefined) clean.showBookmarksBar = asBool(patch.showBookmarksBar);
    if (patch.defaultZoom !== undefined) clean.defaultZoom = asInt(patch.defaultZoom, -5, 10);
    if (patch.adBlockEnabled !== undefined) clean.adBlockEnabled = asBool(patch.adBlockEnabled);
    if (patch.httpsOnly !== undefined) clean.httpsOnly = asBool(patch.httpsOnly);
    if (patch.cookieShieldEnabled !== undefined) clean.cookieShieldEnabled = asBool(patch.cookieShieldEnabled);
    if (patch.blockThirdPartyCookies !== undefined) clean.blockThirdPartyCookies = asBool(patch.blockThirdPartyCookies);
    if (patch.clearCookiesOnExit !== undefined) clean.clearCookiesOnExit = asBool(patch.clearCookiesOnExit);
    if (patch.memorySaverEnabled !== undefined) clean.memorySaverEnabled = asBool(patch.memorySaverEnabled);
    if (patch.popupBlockerEnabled !== undefined) clean.popupBlockerEnabled = asBool(patch.popupBlockerEnabled);
    if (patch.corporateTrackingPrevention !== undefined) clean.corporateTrackingPrevention = asBool(patch.corporateTrackingPrevention);
    if (patch.antiMalwareEnabled !== undefined) clean.antiMalwareEnabled = asBool(patch.antiMalwareEnabled);
    if (patch.theme !== undefined) {
      const candidate = asString(patch.theme, 32) as ThemeId;
      if (THEME_OPTIONS.some((t) => t.id === candidate)) clean.theme = candidate;
    }
    const next = updateSettings(clean);
    for (const mgr of managers.values()) mgr.layout();
    if (clean.theme !== undefined) applyThemeEverywhere();
    else broadcastAll();
    return next;
  });
  ipcMain.handle('pages:updates:check', (e) => { assertInternalPage(e); return checkForUpdates(); });
  ipcMain.handle('pages:ext:list', (e) => { assertInternalPage(e); return listLoadedExtensions(); });
  ipcMain.handle('pages:ext:load', (e) => { assertInternalPage(e); return pickAndLoadExtension(); });
  ipcMain.handle('pages:ext:remove', (e, id: unknown) => { assertInternalPage(e); return removeLoadedExtension(asString(id, 128)); });
  ipcMain.handle('pages:sync:export', (e, pass: unknown) => { assertInternalPage(e); return exportEncryptedSync(asString(pass, 256)); });
  ipcMain.handle('pages:sync:import', async (e, pass: unknown) => {
    assertInternalPage(e);
    const msg = await importEncryptedSync(asString(pass, 256));
    for (const mgr of managers.values()) mgr.layout();
    broadcastAll();
    return msg;
  });
  ipcMain.handle('pages:passwords:get', (e, q?: unknown) => {
    assertInternalPage(e);
    return getPasswords(q === undefined ? undefined : asString(q, 512));
  });
  ipcMain.handle('pages:passwords:save', (e, origin: unknown, username: unknown, password: unknown) => {
    assertInternalPage(e);
    const o = asString(origin, 512).trim();
    const normalized = /^https?:\/\//i.test(o) ? new URL(o).origin : `https://${o}`;
    savePassword(normalized, asString(username, 256).trim(), asString(password, 512));
    broadcastAll();
  });
  ipcMain.handle('pages:passwords:del', (e, id: unknown) => {
    assertInternalPage(e);
    deletePassword(asInt(id, 1));
    broadcastAll();
  });
  ipcMain.handle('pages:cookies:domains', async (e, q?: unknown) => {
    assertInternalPage(e);
    const query = (q === undefined ? '' : asString(q, 256)).trim().toLowerCase();
    const all = await session.defaultSession.cookies.get({});
    const map = new Map<string, { count: number; insecureCount: number }>();
    for (const c of all) {
      const dom = (c.domain || '').replace(/^\./, '');
      if (query && !dom.toLowerCase().includes(query)) continue;
      const cur = map.get(dom) ?? { count: 0, insecureCount: 0 };
      cur.count++;
      if (!c.secure || !c.httpOnly) cur.insecureCount++;
      map.set(dom, cur);
    }
    return [...map.entries()]
      .map(([domain, stats]) => ({ domain, count: stats.count, insecureCount: stats.insecureCount }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 150);
  });
  ipcMain.handle('pages:cookies:blocked', (e) => {
    assertInternalPage(e);
    return getBlockedCookieLog();
  });
  ipcMain.handle('pages:cookies:delete-site', async (e, domain: unknown) => {
    assertInternalPage(e);
    const target = asString(domain, 256).replace(/^\./, '').toLowerCase();
    const all = await session.defaultSession.cookies.get({});
    for (const c of all) {
      const dom = (c.domain || '').replace(/^\./, '').toLowerCase();
      if (dom === target || dom.endsWith(`.${target}`)) {
        const scheme = c.secure ? 'https' : 'http';
        const url = `${scheme}://${dom}${c.path || '/'}`;
        await session.defaultSession.cookies.remove(url, c.name).catch(() => {});
      }
    }
  });
  ipcMain.handle('pages:cookies:clear-all', async (e) => {
    assertInternalPage(e);
    await session.defaultSession.clearStorageData({ storages: ['cookies'] });
    await session.defaultSession.clearCache();
    return 'Cleared all cookies and cache.';
  });
  ipcMain.handle('pages:perf:stats', async (e) => {
    assertInternalPage(e);
    const cacheBytes = await session.defaultSession.getCacheSize();
    const metrics = app.getAppMetrics();
    const totalKB = metrics.reduce((sum, m) => sum + (m.memory?.workingSetSize || 0), 0);
    let totalTabs = 0;
    let sleepingTabs = 0;
    for (const mgr of managers.values()) {
      const c = mgr.getTabCounts();
      totalTabs += c.total;
      sleepingTabs += c.sleeping;
    }
    return {
      cacheBytes,
      memoryMB: Math.round(totalKB / 1024),
      processCount: metrics.length,
      sleepingTabs,
      totalTabs,
    };
  });
  ipcMain.handle('pages:perf:optimize', async (e) => {
    assertInternalPage(e);
    let slept = 0;
    for (const mgr of managers.values()) slept += mgr.sleepInactiveTabsNow();
    await session.defaultSession.clearCache();
    await session.defaultSession.clearCodeCaches({});
    return `Optimized! Put ${slept} idle tab(s) into Cryo-Sleep & cleared HTTP/JS caches.`;
  });
  ipcMain.handle('pages:perf:clear-cache', async (e) => {
    assertInternalPage(e);
    await session.defaultSession.clearCache();
    await session.defaultSession.clearCodeCaches({});
    return 'HTTP & JS code cache cleared (cookies & logins preserved).';
  });
  ipcMain.handle('pages:malware:status', (e) => {
    assertInternalPage(e);
    return getThreatFeedStatus();
  });
  ipcMain.handle('pages:malware:refresh', (e) => {
    assertInternalPage(e);
    return refreshThreatFeed();
  });
  ipcMain.handle('pages:navigate', (e, url: unknown) => {
    assertInternalPage(e);
    getManager(e)?.navigate(asString(url));
  });
}

function registerNrProtocol(): void {
  const rendererDir = path.join(__dirname, '../renderer');
  protocol.handle('nr', (req) => {
    const parsed = new URL(req.url);
    const file = parsed.pathname === '/pages.css' ? 'pages.css' : parsed.pathname === '/pages.js' ? 'pages.js' : 'pages.html';
    return net.fetch(pathToFileURL(path.join(rendererDir, file)).toString());
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const appArg = argv.find((a) => a.startsWith('--app='));
    if (appArg) {
      const target = appArg.slice('--app='.length);
      if (isSafeHttpUrl(target)) openPwaWindow(target);
      return;
    }
    const url = extractLaunchUrl(argv);
    const first = managers.values().next().value;
    if (first && url) {
      first.createTab(url, true);
    } else {
      createBrowserWindow(false, url);
    }
  });
}

app.whenReady().then(async () => {
  await initDb();
  loadLocalThreatFeed();
  applyThemeEverywhere();
  await loadSavedExtensions();
  registerNrProtocol();
  registerIpc();
  initAutoUpdater();
  // Preconnect search engine & top bookmarks for faster initial loads
  try {
    const origins = new Set<string>();
    origins.add(new URL(getSettings().searchEngine).origin);
    for (const bm of getBookmarks().slice(0, 3)) {
      if (isSafeHttpUrl(bm.url)) origins.add(new URL(bm.url).origin);
    }
    for (const origin of origins) {
      session.defaultSession.preconnect({ url: origin, numSockets: 2 });
    }
  } catch {
    // ignore preconnect errors
  }
  registerMediaKeys(() => {
    const focused = BaseWindow.getFocusedWindow();
    const mgr = focused ? managers.get(focused.id) : managers.values().next().value;
    return mgr?.getActiveWebContents();
  });
  const appArg = process.argv.find((a) => a.startsWith('--app='));
  if (appArg) {
    const target = appArg.slice('--app='.length);
    if (isSafeHttpUrl(target)) openPwaWindow(target);
    else createBrowserWindow(false);
  } else {
    createBrowserWindow(false, extractLaunchUrl(process.argv));
  }
  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) createBrowserWindow(false);
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (getSettings().clearCookiesOnExit) {
    void session.defaultSession.clearStorageData({ storages: ['cookies'] });
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
