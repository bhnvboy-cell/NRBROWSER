import { app, safeStorage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import initSqlJs, { Database } from 'sql.js';
import type { BookmarkItem, BrowserSettings, DownloadItem, ExtensionInfo, HistoryItem, NoteItem, PasswordEntry, PwaInfo, ThemeId } from '../shared/types';

const VALID_THEMES = new Set<ThemeId>([
  'neo-cosmos', 'solar-light', 'paper-light', 'mint-light',
  'deep-nebula', 'emerald-matrix', 'crimson-flare',
]);

const DEFAULT_SETTINGS: BrowserSettings = {
  searchEngine: 'https://www.google.com/search?q=',
  homepage: 'nr://newtab',
  showBookmarksBar: true,
  defaultZoom: 0,
  adBlockEnabled: true,
  httpsOnly: true,
  cookieShieldEnabled: true,
  blockThirdPartyCookies: true,
  clearCookiesOnExit: false,
  memorySaverEnabled: true,
  popupBlockerEnabled: true,
  corporateTrackingPrevention: true,
  antiMalwareEnabled: true,
  theme: 'neo-cosmos',
};

let db: Database | null = null;
let dbPath = '';

function save(): void {
  if (!db) return;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.writeFileSync(dbPath, Buffer.from(db.export()));
}

function queryAll<T>(sql: string, params: (string | number)[] = []): T[] {
  if (!db) return [];
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) rows.push(stmt.getAsObject() as unknown as T);
  stmt.free();
  return rows;
}

export async function initDb(): Promise<void> {
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(path.dirname(require.resolve('sql.js')), file),
  });
  dbPath = path.join(app.getPath('userData'), 'nr-browser.sqlite');
  const buf = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : undefined;
  db = new SQL.Database(buf);
  db.run(`
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL,
      title TEXT NOT NULL,
      visitedAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS downloads (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      filename TEXT NOT NULL,
      savePath TEXT NOT NULL,
      totalBytes INTEGER NOT NULL,
      receivedBytes INTEGER NOT NULL,
      state TEXT NOT NULL,
      startedAt INTEGER NOT NULL,
      category TEXT DEFAULT 'Other',
      scanStatus TEXT DEFAULT 'pending',
      scanSummary TEXT DEFAULT '',
      sha256 TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pwas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      startUrl TEXT NOT NULL UNIQUE,
      scope TEXT NOT NULL,
      installedAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS permissions (
      origin TEXT NOT NULL,
      permission TEXT NOT NULL,
      granted INTEGER NOT NULL,
      PRIMARY KEY (origin, permission)
    );
    CREATE TABLE IF NOT EXISTS extensions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      path TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS passwords (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      origin TEXT NOT NULL,
      username TEXT NOT NULL,
      passwordEnc TEXT NOT NULL,
      updatedAt INTEGER NOT NULL,
      UNIQUE(origin, username)
    );
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      updatedAt INTEGER NOT NULL
    );
  `);
  // Safe migrations for existing databases
  for (const col of [
    "ALTER TABLE downloads ADD COLUMN category TEXT DEFAULT 'Other'",
    "ALTER TABLE downloads ADD COLUMN scanStatus TEXT DEFAULT 'pending'",
    "ALTER TABLE downloads ADD COLUMN scanSummary TEXT DEFAULT ''",
    "ALTER TABLE downloads ADD COLUMN sha256 TEXT DEFAULT ''",
  ]) {
    try { db.run(col); } catch { /* column already exists */ }
  }
  save();
}

export function addHistory(url: string, title: string): void {
  if (!db || url.startsWith('nr://')) return;
  db.run('INSERT INTO history (url, title, visitedAt) VALUES (?, ?, ?)', [url, title || url, Date.now()]);
  save();
}

export function getHistory(query = ''): HistoryItem[] {
  const q = `%${query.trim()}%`;
  return queryAll<HistoryItem>(
    'SELECT id, url, title, visitedAt FROM history WHERE url LIKE ? OR title LIKE ? ORDER BY visitedAt DESC LIMIT 300',
    [q, q]
  );
}

export function deleteHistoryItem(id: number): void {
  db?.run('DELETE FROM history WHERE id = ?', [id]);
  save();
}

export function clearHistory(): void {
  db?.run('DELETE FROM history');
  save();
}

export function getBookmarks(): BookmarkItem[] {
  return queryAll<BookmarkItem>('SELECT id, url, title, createdAt FROM bookmarks ORDER BY createdAt ASC');
}

export function isBookmarked(url: string): boolean {
  return queryAll<{ id: number }>('SELECT id FROM bookmarks WHERE url = ?', [url]).length > 0;
}

export function addBookmark(url: string, title: string): void {
  if (!db || !url) return;
  db.run('INSERT OR REPLACE INTO bookmarks (url, title, createdAt) VALUES (?, ?, ?)', [
    url,
    title || url,
    Date.now(),
  ]);
  save();
}

export function removeBookmark(url: string): void {
  db?.run('DELETE FROM bookmarks WHERE url = ?', [url]);
  save();
}

export function upsertDownload(item: DownloadItem): void {
  if (!db) return;
  db.run(
    `INSERT OR REPLACE INTO downloads (id, url, filename, savePath, totalBytes, receivedBytes, state, startedAt, category, scanStatus, scanSummary, sha256)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.url,
      item.filename,
      item.savePath,
      item.totalBytes,
      item.receivedBytes,
      item.state,
      item.startedAt,
      item.category ?? 'Other',
      item.scanStatus ?? 'pending',
      item.scanSummary ?? '',
      item.sha256 ?? '',
    ]
  );
  save();
}

export function deleteDownloadRecord(id: string): void {
  db?.run('DELETE FROM downloads WHERE id = ?', [id]);
  save();
}

export function getDownloads(): DownloadItem[] {
  return queryAll<DownloadItem>('SELECT * FROM downloads ORDER BY startedAt DESC LIMIT 100');
}

export function clearDownloads(): void {
  db?.run('DELETE FROM downloads');
  save();
}

export function getSettings(): BrowserSettings {
  const rows = queryAll<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    searchEngine: map.searchEngine ?? DEFAULT_SETTINGS.searchEngine,
    homepage: map.homepage ?? DEFAULT_SETTINGS.homepage,
    showBookmarksBar: map.showBookmarksBar !== undefined ? map.showBookmarksBar === 'true' : DEFAULT_SETTINGS.showBookmarksBar,
    defaultZoom: map.defaultZoom !== undefined ? Number(map.defaultZoom) : DEFAULT_SETTINGS.defaultZoom,
    adBlockEnabled: map.adBlockEnabled !== undefined ? map.adBlockEnabled === 'true' : DEFAULT_SETTINGS.adBlockEnabled,
    httpsOnly: map.httpsOnly !== undefined ? map.httpsOnly === 'true' : DEFAULT_SETTINGS.httpsOnly,
    cookieShieldEnabled: map.cookieShieldEnabled !== undefined ? map.cookieShieldEnabled === 'true' : DEFAULT_SETTINGS.cookieShieldEnabled,
    blockThirdPartyCookies: map.blockThirdPartyCookies !== undefined ? map.blockThirdPartyCookies === 'true' : DEFAULT_SETTINGS.blockThirdPartyCookies,
    clearCookiesOnExit: map.clearCookiesOnExit !== undefined ? map.clearCookiesOnExit === 'true' : DEFAULT_SETTINGS.clearCookiesOnExit,
    memorySaverEnabled: map.memorySaverEnabled !== undefined ? map.memorySaverEnabled === 'true' : DEFAULT_SETTINGS.memorySaverEnabled,
    popupBlockerEnabled: map.popupBlockerEnabled !== undefined ? map.popupBlockerEnabled === 'true' : DEFAULT_SETTINGS.popupBlockerEnabled,
    corporateTrackingPrevention: map.corporateTrackingPrevention !== undefined ? map.corporateTrackingPrevention === 'true' : DEFAULT_SETTINGS.corporateTrackingPrevention,
    antiMalwareEnabled: map.antiMalwareEnabled !== undefined ? map.antiMalwareEnabled === 'true' : DEFAULT_SETTINGS.antiMalwareEnabled,
    theme: map.theme && VALID_THEMES.has(map.theme as ThemeId) ? (map.theme as ThemeId) : DEFAULT_SETTINGS.theme,
  };
}

export function updateSettings(patch: Partial<BrowserSettings>): BrowserSettings {
  if (!db) return getSettings();
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) {
      db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, String(v)]);
    }
  }
  save();
  return getSettings();
}

export function savePwa(name: string, startUrl: string, scope: string): void {
  if (!db) return;
  db.run('INSERT OR REPLACE INTO pwas (name, startUrl, scope, installedAt) VALUES (?, ?, ?, ?)', [
    name,
    startUrl,
    scope,
    Date.now(),
  ]);
  save();
}

export function getPwas(): PwaInfo[] {
  return queryAll<PwaInfo>('SELECT id, name, startUrl, scope, installedAt FROM pwas ORDER BY installedAt DESC');
}

export function getPermission(origin: string, permission: string): boolean | null {
  const rows = queryAll<{ granted: number }>(
    'SELECT granted FROM permissions WHERE origin = ? AND permission = ?',
    [origin, permission]
  );
  return rows.length > 0 ? rows[0].granted === 1 : null;
}

export function setPermission(origin: string, permission: string, granted: boolean): void {
  db?.run('INSERT OR REPLACE INTO permissions (origin, permission, granted) VALUES (?, ?, ?)', [
    origin,
    permission,
    granted ? 1 : 0,
  ]);
  save();
}

export function saveExtension(ext: ExtensionInfo): void {
  db?.run('INSERT OR REPLACE INTO extensions (id, name, version, path) VALUES (?, ?, ?, ?)', [
    ext.id,
    ext.name,
    ext.version,
    ext.path,
  ]);
  save();
}

export function deleteExtensionRecord(id: string): void {
  db?.run('DELETE FROM extensions WHERE id = ?', [id]);
  save();
}

export function getSavedExtensions(): ExtensionInfo[] {
  return queryAll<ExtensionInfo>('SELECT id, name, version, path FROM extensions');
}

function encryptSecret(plain: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return 'dpapi:' + safeStorage.encryptString(plain).toString('base64');
  }
  return 'b64:' + Buffer.from(plain, 'utf8').toString('base64');
}

function decryptSecret(enc: string): string {
  try {
    if (enc.startsWith('dpapi:') && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(enc.slice(6), 'base64'));
    }
    if (enc.startsWith('b64:')) {
      return Buffer.from(enc.slice(4), 'base64').toString('utf8');
    }
  } catch {
    // ignore corrupted entry
  }
  return '';
}

export function savePassword(origin: string, username: string, password: string): void {
  if (!db || !origin || !username || !password) return;
  db.run(
    'INSERT OR REPLACE INTO passwords (origin, username, passwordEnc, updatedAt) VALUES (?, ?, ?, ?)',
    [origin, username, encryptSecret(password), Date.now()]
  );
  save();
}

export function getPasswords(query = ''): PasswordEntry[] {
  const q = `%${query.trim()}%`;
  const rows = queryAll<{ id: number; origin: string; username: string; passwordEnc: string; updatedAt: number }>(
    'SELECT id, origin, username, passwordEnc, updatedAt FROM passwords WHERE origin LIKE ? OR username LIKE ? ORDER BY updatedAt DESC',
    [q, q]
  );
  return rows.map((r) => ({
    id: r.id,
    origin: r.origin,
    username: r.username,
    password: decryptSecret(r.passwordEnc),
    updatedAt: r.updatedAt,
  }));
}

export function getPasswordsForOrigin(origin: string): PasswordEntry[] {
  if (!origin) return [];
  const rows = queryAll<{ id: number; origin: string; username: string; passwordEnc: string; updatedAt: number }>(
    'SELECT id, origin, username, passwordEnc, updatedAt FROM passwords WHERE origin = ? ORDER BY updatedAt DESC',
    [origin]
  );
  return rows.map((r) => ({
    id: r.id,
    origin: r.origin,
    username: r.username,
    password: decryptSecret(r.passwordEnc),
    updatedAt: r.updatedAt,
  }));
}

export function deletePassword(id: number): void {
  db?.run('DELETE FROM passwords WHERE id = ?', [id]);
  save();
}

export function getNotes(): NoteItem[] {
  return queryAll<NoteItem>('SELECT id, title, content, updatedAt FROM notes ORDER BY updatedAt DESC');
}

export function createNote(title = 'Untitled Note', content = ''): NoteItem {
  const now = Date.now();
  db?.run('INSERT INTO notes (title, content, updatedAt) VALUES (?, ?, ?)', [title, content, now]);
  save();
  const rows = queryAll<NoteItem>('SELECT id, title, content, updatedAt FROM notes ORDER BY id DESC LIMIT 1');
  return rows[0] ?? { id: 0, title, content, updatedAt: now };
}

export function updateNote(id: number, title: string, content: string): void {
  db?.run('UPDATE notes SET title = ?, content = ?, updatedAt = ? WHERE id = ?', [title, content, Date.now(), id]);
  save();
}

export function deleteNote(id: number): void {
  db?.run('DELETE FROM notes WHERE id = ?', [id]);
  save();
}
