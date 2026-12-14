import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

export function initAutoUpdater(): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  void autoUpdater.checkForUpdatesAndNotify().catch(() => {});
}

export async function checkForUpdates(): Promise<string> {
  if (!app.isPackaged) return 'Updates only run in packaged builds.';
  try {
    const res = await autoUpdater.checkForUpdates();
    return res?.updateInfo.version && res.updateInfo.version !== app.getVersion()
      ? `Update ${res.updateInfo.version} available (downloading...)`
      : `Up to date (${app.getVersion()})`;
  } catch (err) {
    return `Update check failed: ${err instanceof Error ? err.message : 'unknown error'}`;
  }
}
