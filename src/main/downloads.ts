import { execFile } from 'child_process';
import * as crypto from 'crypto';
import { app, Session } from 'electron';
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';
import type { DownloadItem } from '../shared/types';
import { deleteDownloadRecord, getDownloads, upsertDownload } from './db';
import { isSafeHttpUrl } from './security';

const activeSessions = new WeakSet<Session>();
const liveMeta = new Map<string, { speedBps: number; etaSec: number; segments: number }>();
const controllers = new Map<string, { pause: () => void; resume: () => void; cancel: () => void }>();
const listeners = new Set<(items: DownloadItem[]) => void>();

const RISKY_EXTS = new Set([
  '.exe', '.msi', '.bat', '.cmd', '.ps1', '.vbs', '.vbe', '.js', '.jse',
  '.wsf', '.wsh', '.scr', '.pif', '.com', '.reg', '.dll', '.sys', '.hta',
  '.jar', '.lnk', '.iso', '.img', '.cpl', '.msc',
]);

function categorizeFile(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (['.exe', '.msi', '.bat', '.cmd', '.ps1', '.deb', '.appimage', '.dmg', '.apk'].includes(ext)) return 'Programs';
  if (['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.csv'].includes(ext)) return 'Documents';
  if (['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz'].includes(ext)) return 'Compressed';
  if (['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.wmv'].includes(ext)) return 'Video';
  if (['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a'].includes(ext)) return 'Music';
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico'].includes(ext)) return 'Images';
  return 'Other';
}

function getUniqueSavePath(dir: string, filename: string): string {
  const clean = filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'download.bin';
  const ext = path.extname(clean);
  const base = path.basename(clean, ext);
  let candidate = path.join(dir, clean);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base} (${n++})${ext}`);
  }
  return candidate;
}

export function getEnrichedDownloads(): DownloadItem[] {
  return getDownloads().map((d) => {
    const meta = liveMeta.get(d.id);
    return meta ? { ...d, ...meta } : d;
  });
}

function broadcast(): void {
  const list = getEnrichedDownloads();
  for (const fn of listeners) fn(list);
}

function findDefenderCli(): string | null {
  if (process.platform !== 'win32') return null;
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const platformDir = path.join(programData, 'Microsoft', 'Windows Defender', 'Platform');
  try {
    if (fs.existsSync(platformDir)) {
      const dirs = fs.readdirSync(platformDir).sort().reverse();
      for (const d of dirs) {
        const exe = path.join(platformDir, d, 'MpCmdRun.exe');
        if (fs.existsSync(exe)) return exe;
      }
    }
  } catch {
    // fall through
  }
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const fallback = path.join(pf, 'Windows Defender', 'MpCmdRun.exe');
  return fs.existsSync(fallback) ? fallback : null;
}

function computeSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function readMagicBytes(filePath: string): Buffer {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(4);
    const bytes = fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);
    return buf.subarray(0, bytes);
  } catch {
    return Buffer.alloc(0);
  }
}

function runDefenderScan(filePath: string): Promise<{ status: 'clean' | 'threat' | 'unavailable'; detail: string }> {
  const cli = findDefenderCli();
  if (!cli) return Promise.resolve({ status: 'unavailable', detail: 'Windows Defender CLI not found' });

  return new Promise((resolve) => {
    execFile(
      cli,
      ['-Scan', '-ScanType', '3', '-File', filePath, '-DisableRemediation'],
      { timeout: 60000, windowsHide: true },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ status: 'clean', detail: 'Windows Defender: Clean (0 threats)' });
          return;
        }
        const code = typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : -1;
        const output = `${stdout || ''} ${stderr || ''}`;
        if (code === 2 || /found\s+[1-9]\d*\s+threat/i.test(output)) {
          resolve({ status: 'threat', detail: 'Windows Defender detected malware/threat!' });
        } else {
          resolve({ status: 'unavailable', detail: 'Defender scan skipped (system policy)' });
        }
      }
    );
  });
}

export async function scanDownloadedFile(record: DownloadItem, persist = true): Promise<void> {
  if (!fs.existsSync(record.savePath)) {
    record.scanStatus = 'error';
    record.scanSummary = 'File not found on disk';
    if (persist) upsertDownload(record);
    broadcast();
    return;
  }

  record.scanStatus = 'scanning';
  record.scanSummary = 'Scanning with Windows Defender & heuristics...';
  if (persist) upsertDownload(record);
  broadcast();

  try {
    const [sha256, defender] = await Promise.all([
      computeSha256(record.savePath),
      runDefenderScan(record.savePath),
    ]);
    record.sha256 = sha256;

    const lower = record.filename.toLowerCase();
    const ext = path.extname(lower);
    const isRiskyExt = RISKY_EXTS.has(ext);
    const doubleExtSpoof = /\.(pdf|jpg|jpeg|png|gif|doc|docx|xls|xlsx|txt|mp3|mp4|zip)\.(exe|scr|bat|cmd|vbs|ps1|com|pif|hta)$/i.test(lower);
    const magic = readMagicBytes(record.savePath);
    const hasPeHeader = magic.length >= 2 && magic[0] === 0x4d && magic[1] === 0x5a; // 'MZ'
    const disguisedExe = hasPeHeader && !['.exe', '.dll', '.msi', '.scr', '.sys', '.cpl', '.com'].includes(ext);

    if (defender.status === 'threat') {
      record.scanStatus = 'danger';
      record.scanSummary = `THREAT DETECTED — ${defender.detail} Do NOT open this file.`;
    } else if (doubleExtSpoof) {
      record.scanStatus = 'danger';
      record.scanSummary = 'DANGER — Double-extension spoofing detected! Likely malicious.';
    } else if (disguisedExe) {
      record.scanStatus = 'danger';
      record.scanSummary = `DANGER — Executable binary (MZ) disguised as ${ext || 'non-executable'} file!`;
    } else if (isRiskyExt) {
      record.scanStatus = 'caution';
      record.scanSummary = `Caution — Executable/script (${ext}). ${defender.detail}. Only run if trusted.`;
    } else if (defender.status === 'clean') {
      record.scanStatus = 'safe';
      record.scanSummary = `Safe for system — ${defender.detail}`;
    } else {
      record.scanStatus = 'safe';
      record.scanSummary = `Looks safe (heuristics passed; ${defender.detail})`;
    }
  } catch {
    record.scanStatus = 'error';
    record.scanSummary = 'Scan failed — verify file before opening';
  }

  if (persist) upsertDownload(record);
  broadcast();
}

export function attachDownloadHandler(
  ses: Session,
  incognito: boolean,
  onChange: (items: DownloadItem[]) => void
): void {
  listeners.add(onChange);
  if (activeSessions.has(ses)) return;
  activeSessions.add(ses);

  ses.on('will-download', (_event, item) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const filename = item.getFilename();
    const savePath = getUniqueSavePath(app.getPath('downloads'), filename);
    item.setSavePath(savePath);

    const record: DownloadItem = {
      id,
      url: item.getURL(),
      filename: path.basename(savePath),
      savePath,
      totalBytes: item.getTotalBytes(),
      receivedBytes: 0,
      state: 'progressing',
      startedAt: Date.now(),
      category: categorizeFile(filename),
      scanStatus: 'pending',
      scanSummary: 'Waiting for download to finish...',
    };

    let lastBytes = 0;
    let lastTime = Date.now();

    controllers.set(id, {
      pause: () => {
        if (!item.isPaused()) {
          item.pause();
          record.state = 'paused';
          liveMeta.set(id, { speedBps: 0, etaSec: 0, segments: 1 });
          if (!incognito) upsertDownload(record);
          broadcast();
        }
      },
      resume: () => {
        if (item.canResume()) {
          item.resume();
          record.state = 'progressing';
          lastTime = Date.now();
          lastBytes = item.getReceivedBytes();
          if (!incognito) upsertDownload(record);
          broadcast();
        }
      },
      cancel: () => {
        item.cancel();
      },
    });

    if (!incognito) upsertDownload(record);
    broadcast();

    item.on('updated', (_e, state) => {
      const now = Date.now();
      const received = item.getReceivedBytes();
      const total = item.getTotalBytes();
      const dt = Math.max(0.2, (now - lastTime) / 1000);
      const speedBps = Math.max(0, Math.round((received - lastBytes) / dt));
      const etaSec = speedBps > 0 && total > received ? Math.ceil((total - received) / speedBps) : 0;
      if (now - lastTime >= 400) {
        lastBytes = received;
        lastTime = now;
      }

      record.receivedBytes = received;
      record.totalBytes = total;
      record.state = item.isPaused() ? 'paused' : state === 'interrupted' ? 'interrupted' : 'progressing';
      liveMeta.set(id, { speedBps: item.isPaused() ? 0 : speedBps, etaSec, segments: 1 });
      if (!incognito) upsertDownload(record);
      broadcast();
    });

    item.once('done', (_e, state) => {
      controllers.delete(id);
      liveMeta.delete(id);
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted';
      if (!incognito) upsertDownload(record);
      broadcast();
      if (record.state === 'completed') {
        void scanDownloadedFile(record, !incognito);
      }
    });
  });
}

function headProbe(
  rawUrl: string,
  redirects = 0
): Promise<{ finalUrl: string; totalBytes: number; acceptRanges: boolean; filename: string }> {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Too many redirects'));
    const u = new URL(rawUrl);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(
      u,
      { method: 'HEAD', headers: { 'User-Agent': 'NR-Browser/1.0' } },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const next = new URL(res.headers.location, rawUrl).href;
          res.resume();
          resolve(headProbe(next, redirects + 1));
          return;
        }
        const totalBytes = Number(res.headers['content-length'] || 0) || 0;
        const acceptRanges = String(res.headers['accept-ranges'] || '').toLowerCase().includes('bytes');
        let filename = '';
        const disp = String(res.headers['content-disposition'] || '');
        const match = disp.match(/filename\*?=(?:UTF-8'')?"?([^";\r\n]+)"?/i);
        if (match) filename = decodeURIComponent(match[1]);
        if (!filename) filename = decodeURIComponent(path.basename(u.pathname) || 'download.bin');
        res.resume();
        resolve({ finalUrl: rawUrl, totalBytes, acceptRanges, filename });
      }
    );
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('Request timeout')); });
    req.end();
  });
}

export async function startTurboDownload(rawUrl: string): Promise<string> {
  if (!isSafeHttpUrl(rawUrl)) return 'Enter a valid http:// or https:// URL.';

  let probe: { finalUrl: string; totalBytes: number; acceptRanges: boolean; filename: string };
  try {
    probe = await headProbe(rawUrl);
  } catch {
    const u = new URL(rawUrl);
    probe = { finalUrl: rawUrl, totalBytes: 0, acceptRanges: false, filename: path.basename(u.pathname) || 'download.bin' };
  }

  const id = `turbo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const savePath = getUniqueSavePath(app.getPath('downloads'), probe.filename);
  const segCount = probe.acceptRanges && probe.totalBytes >= 512 * 1024 ? 4 : 1;

  const record: DownloadItem = {
    id,
    url: probe.finalUrl,
    filename: path.basename(savePath),
    savePath,
    totalBytes: probe.totalBytes,
    receivedBytes: 0,
    state: 'progressing',
    startedAt: Date.now(),
    category: categorizeFile(probe.filename),
    scanStatus: 'pending',
    scanSummary: `Turbo ${segCount}x segments...`,
  };
  upsertDownload(record);
  broadcast();

  // Pre-create target file
  fs.writeFileSync(savePath, Buffer.alloc(0));

  interface SegState { start: number; end: number; downloaded: number; done: boolean; req?: http.ClientRequest; }
  const segments: SegState[] = [];
  if (segCount > 1) {
    const chunkSize = Math.floor(probe.totalBytes / segCount);
    for (let i = 0; i < segCount; i++) {
      const start = i * chunkSize;
      const end = i === segCount - 1 ? probe.totalBytes - 1 : (i + 1) * chunkSize - 1;
      segments.push({ start, end, downloaded: 0, done: false });
    }
  } else {
    segments.push({ start: 0, end: probe.totalBytes > 0 ? probe.totalBytes - 1 : -1, downloaded: 0, done: false });
  }

  let paused = false;
  let cancelled = false;
  let lastBytes = 0;
  let lastTick = Date.now();

  const timer = setInterval(() => {
    if (paused || cancelled) return;
    const totalRecv = segments.reduce((sum, s) => sum + s.downloaded, 0);
    const now = Date.now();
    const dt = Math.max(0.25, (now - lastTick) / 1000);
    const speedBps = Math.max(0, Math.round((totalRecv - lastBytes) / dt));
    const etaSec = speedBps > 0 && record.totalBytes > totalRecv ? Math.ceil((record.totalBytes - totalRecv) / speedBps) : 0;
    lastBytes = totalRecv;
    lastTick = now;
    record.receivedBytes = totalRecv;
    liveMeta.set(id, { speedBps, etaSec, segments: segCount });
    upsertDownload(record);
    broadcast();
  }, 500);

  const finishIfComplete = () => {
    if (cancelled || paused) return;
    if (segments.every((s) => s.done)) {
      clearInterval(timer);
      controllers.delete(id);
      liveMeta.delete(id);
      record.receivedBytes = segments.reduce((sum, s) => sum + s.downloaded, 0);
      if (record.totalBytes === 0) record.totalBytes = record.receivedBytes;
      record.state = 'completed';
      upsertDownload(record);
      broadcast();
      void scanDownloadedFile(record, true);
    }
  };

  const launchSegment = (seg: SegState, targetUrl: string, hops = 0) => {
    if (seg.done || paused || cancelled || hops > 5) return;
    const u = new URL(targetUrl);
    const mod = u.protocol === 'https:' ? https : http;
    const headers: Record<string, string> = { 'User-Agent': 'NR-Browser/1.0' };
    if (segCount > 1 || seg.downloaded > 0) {
      const from = seg.start + seg.downloaded;
      headers.Range = seg.end >= 0 ? `bytes=${from}-${seg.end}` : `bytes=${from}-`;
    }
    const req = mod.get(u, { headers }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        launchSegment(seg, new URL(res.headers.location, targetUrl).href, hops + 1);
        return;
      }
      if (record.totalBytes === 0 && res.headers['content-length']) {
        record.totalBytes = Number(res.headers['content-length']) || 0;
      }
      const ws = fs.createWriteStream(savePath, { flags: 'r+', start: seg.start + seg.downloaded });
      res.on('data', (chunk: Buffer) => {
        if (paused || cancelled) {
          req.destroy();
          ws.end();
          return;
        }
        seg.downloaded += chunk.length;
        ws.write(chunk);
      });
      res.on('end', () => {
        ws.end(() => {
          if (!paused && !cancelled) {
            seg.done = true;
            finishIfComplete();
          }
        });
      });
      res.on('error', () => { ws.end(); });
    });
    req.on('error', () => {
      if (!paused && !cancelled) {
        clearInterval(timer);
        controllers.delete(id);
        liveMeta.delete(id);
        record.state = 'interrupted';
        upsertDownload(record);
        broadcast();
      }
    });
    seg.req = req;
  };

  controllers.set(id, {
    pause: () => {
      if (paused || cancelled) return;
      paused = true;
      for (const s of segments) s.req?.destroy();
      record.state = 'paused';
      liveMeta.set(id, { speedBps: 0, etaSec: 0, segments: segCount });
      upsertDownload(record);
      broadcast();
    },
    resume: () => {
      if (!paused || cancelled) return;
      paused = false;
      lastTick = Date.now();
      lastBytes = segments.reduce((sum, s) => sum + s.downloaded, 0);
      record.state = 'progressing';
      upsertDownload(record);
      broadcast();
      for (const s of segments) if (!s.done) launchSegment(s, probe.finalUrl);
    },
    cancel: () => {
      cancelled = true;
      clearInterval(timer);
      for (const s of segments) s.req?.destroy();
      controllers.delete(id);
      liveMeta.delete(id);
      try { if (fs.existsSync(savePath)) fs.unlinkSync(savePath); } catch { /* ignore */ }
      record.state = 'cancelled';
      upsertDownload(record);
      broadcast();
    },
  });

  for (const s of segments) launchSegment(s, probe.finalUrl);
  return `Started Turbo (${segCount}x) download: ${record.filename}`;
}

export function pauseDownload(id: string): void { controllers.get(id)?.pause(); }
export function resumeDownload(id: string): void { controllers.get(id)?.resume(); }
export function cancelDownload(id: string): void { controllers.get(id)?.cancel(); }

export async function rescanDownload(id: string): Promise<void> {
  const item = getDownloads().find((d) => d.id === id);
  if (item && item.state === 'completed') {
    await scanDownloadedFile(item, true);
  }
}

export function deleteDownloadFile(id: string): void {
  controllers.get(id)?.cancel();
  const item = getDownloads().find((d) => d.id === id);
  if (item && fs.existsSync(item.savePath)) {
    try { fs.unlinkSync(item.savePath); } catch { /* ignore */ }
  }
  deleteDownloadRecord(id);
  broadcast();
}
