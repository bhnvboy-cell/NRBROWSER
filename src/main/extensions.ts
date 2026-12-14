import { dialog, session } from 'electron';
import * as fs from 'fs';
import type { ExtensionInfo } from '../shared/types';
import { deleteExtensionRecord, getSavedExtensions, saveExtension } from './db';

export async function loadSavedExtensions(): Promise<void> {
  for (const ext of getSavedExtensions()) {
    if (fs.existsSync(ext.path)) {
      try {
        await session.defaultSession.loadExtension(ext.path, { allowFileAccess: false });
      } catch {
        // ignore broken extension on startup
      }
    }
  }
}

export async function pickAndLoadExtension(): Promise<ExtensionInfo[]> {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Load unpacked extension (MV3)',
    properties: ['openDirectory'],
  });
  if (canceled || filePaths.length === 0) return listLoadedExtensions();

  const ext = await session.defaultSession.loadExtension(filePaths[0], { allowFileAccess: false });
  saveExtension({ id: ext.id, name: ext.name, version: ext.version, path: ext.path });
  return listLoadedExtensions();
}

export function removeLoadedExtension(id: string): ExtensionInfo[] {
  session.defaultSession.removeExtension(id);
  deleteExtensionRecord(id);
  return listLoadedExtensions();
}

export function listLoadedExtensions(): ExtensionInfo[] {
  return session.defaultSession.getAllExtensions().map((e) => ({
    id: e.id,
    name: e.name,
    version: e.version,
    path: e.path,
  }));
}
