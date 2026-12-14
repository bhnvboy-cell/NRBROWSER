import { app, BaseWindow, session, shell, WebContents, WebContentsView } from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { savePwa } from './db';
import { isSafeHttpUrl } from './security';

export interface PwaManifestInfo {
  name: string;
  startUrl: string;
  scope: string;
}

export async function detectManifest(wc: WebContents): Promise<PwaManifestInfo | null> {
  const url = wc.getURL();
  if (!url.startsWith('http://') && !url.startsWith('https://')) return null;
  try {
    const result = await wc.executeJavaScript(`(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      if (!link || !link.href) return null;
      const res = await fetch(link.href, { credentials: 'include' });
      if (!res.ok) return null;
      const m = await res.json();
      const startUrl = new URL(m.start_url || location.href, link.href).href;
      const scope = new URL(m.scope || './', link.href).href;
      return { name: m.short_name || m.name || document.title || location.hostname, startUrl, scope };
    })()`);
    const info = result as PwaManifestInfo | null;
    if (!info || !isSafeHttpUrl(info.startUrl) || !isSafeHttpUrl(info.scope)) return null;
    return info;
  } catch {
    return null;
  }
}

export function createDesktopShortcut(info: PwaManifestInfo): void {
  if (!isSafeHttpUrl(info.startUrl)) return;
  const cleanName = info.name.replace(/[\r\n"]/g, ' ').trim();
  const safeName = cleanName.replace(/[<>:"/\\|?*]/g, '_').slice(0, 60) || 'NR-App';
  const cleanUrl = new URL(info.startUrl).href;
  const args = `--app=${cleanUrl}`;

  if (process.platform === 'win32') {
    const linkPath = path.join(app.getPath('desktop'), `${safeName}.lnk`);
    shell.writeShortcutLink(linkPath, 'create', {
      target: process.execPath,
      args,
      description: cleanName,
    });
  } else if (process.platform === 'linux') {
    const desktopEntry = [
      '[Desktop Entry]',
      'Type=Application',
      `Name=${cleanName}`,
      `Exec="${process.execPath}" "${args}"`,
      'Terminal=false',
      'Categories=Network;WebBrowser;',
    ].join('\n');
    const appsDir = path.join(os.homedir(), '.local', 'share', 'applications');
    fs.mkdirSync(appsDir, { recursive: true });
    fs.writeFileSync(path.join(appsDir, `${safeName}.desktop`), desktopEntry, { mode: 0o755 });
  }
}

export function openPwaWindow(startUrl: string, title = 'NR App'): void {
  if (!isSafeHttpUrl(startUrl)) return;
  const win = new BaseWindow({
    width: 1100,
    height: 760,
    minWidth: 400,
    minHeight: 360,
    autoHideMenuBar: true,
    title,
    backgroundColor: '#202124',
  });

  const view = new WebContentsView({
    webPreferences: {
      session: session.defaultSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.contentView.addChildView(view);

  const layout = () => {
    if (win.isDestroyed()) return;
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  win.on('resize', layout);
  layout();

  view.webContents.on('page-title-updated', (_e, t) => { if (!win.isDestroyed()) win.setTitle(t); });
  view.webContents.on('will-navigate', (event, navUrl) => {
    if (!isSafeHttpUrl(navUrl)) event.preventDefault();
  });
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeHttpUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  void view.webContents.loadURL(startUrl).catch(() => {});
  win.show();
  win.focus();
}

export function installPwa(info: PwaManifestInfo): void {
  if (!isSafeHttpUrl(info.startUrl) || !isSafeHttpUrl(info.scope)) return;
  savePwa(info.name, info.startUrl, info.scope);
  createDesktopShortcut(info);
  openPwaWindow(info.startUrl, info.name);
}
