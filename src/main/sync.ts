import * as crypto from 'crypto';
import { dialog } from 'electron';
import * as fs from 'fs';
import { addBookmark, getBookmarks, getPwas, getSettings, savePwa, updateSettings } from './db';

interface SyncEnvelope {
  v: 1;
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

function encryptPayload(payload: object, passphrase: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const envelope: SyncEnvelope = {
    v: 1,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  };
  return JSON.stringify(envelope);
}

function decryptPayload(raw: string, passphrase: string): {
  bookmarks?: { url: string; title: string }[];
  pwas?: { name: string; startUrl: string; scope: string }[];
  settings?: Record<string, unknown>;
} {
  const env = JSON.parse(raw) as SyncEnvelope;
  if (env.v !== 1) throw new Error('Unsupported sync version');
  const key = crypto.scryptSync(passphrase, Buffer.from(env.salt, 'base64'), 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(env.data, 'base64')), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

export async function exportEncryptedSync(passphrase: string): Promise<string> {
  if (passphrase.length < 6) return 'Passphrase must be at least 6 characters.';
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Export Encrypted Sync Bundle',
    defaultPath: 'nr-browser-sync.nrsync',
    filters: [{ name: 'NR Sync Bundle', extensions: ['nrsync'] }],
  });
  if (canceled || !filePath) return 'Export cancelled.';

  const payload = { bookmarks: getBookmarks(), pwas: getPwas(), settings: getSettings() };
  fs.writeFileSync(filePath, encryptPayload(payload, passphrase), 'utf8');
  return `Exported ${payload.bookmarks.length} bookmarks & ${payload.pwas.length} apps.`;
}

export async function importEncryptedSync(passphrase: string): Promise<string> {
  if (passphrase.length < 6) return 'Passphrase must be at least 6 characters.';
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Import Encrypted Sync Bundle',
    filters: [{ name: 'NR Sync Bundle', extensions: ['nrsync'] }],
    properties: ['openFile'],
  });
  if (canceled || filePaths.length === 0) return 'Import cancelled.';

  try {
    const data = decryptPayload(fs.readFileSync(filePaths[0], 'utf8'), passphrase);
    for (const bm of data.bookmarks ?? []) addBookmark(bm.url, bm.title);
    for (const pwa of data.pwas ?? []) savePwa(pwa.name, pwa.startUrl, pwa.scope);
    if (data.settings) updateSettings(data.settings);
    return `Imported ${(data.bookmarks ?? []).length} bookmarks & ${(data.pwas ?? []).length} apps.`;
  } catch {
    return 'Decryption failed (wrong passphrase or corrupted file).';
  }
}
