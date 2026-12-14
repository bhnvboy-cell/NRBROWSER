import { app, dialog, Session } from 'electron';
import * as fs from 'fs';
import * as https from 'https';
import * as path from 'path';
import type { BlockedCookieEvent, BrowserSettings, ThreatFeedStatus } from '../shared/types';
import { getPermission, getSettings, setPermission } from './db';

const TRACKER_HOSTS = new Set([
  // Google / DoubleClick
  'doubleclick.net',
  'googlesyndication.com',
  'google-analytics.com',
  'googletagmanager.com',
  'googletagservices.com',
  'googleadservices.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  // Social trackers & pixels
  'connect.facebook.net',
  'pixel.facebook.com',
  'ads.twitter.com',
  'ads-twitter.com',
  'analytics.twitter.com',
  'analytics.tiktok.com',
  'ads.tiktok.com',
  'tr.snapchat.com',
  'sc-static.net',
  'ct.pinterest.com',
  'ads.linkedin.com',
  'px.ads.linkedin.com',
  'alb.reddit.com',
  'events.redditmedia.com',
  // Ad networks & exchanges
  'amazon-adsystem.com',
  'bat.bing.com',
  'ads.yahoo.com',
  'analytics.yahoo.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'criteo.net',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'adnxs.com',
  'zedo.com',
  'revcontent.com',
  'casalemedia.com',
  'indexww.com',
  '3lift.com',
  'sharethrough.com',
  'smartadserver.com',
  'advertising.com',
  'adform.net',
  'adsrvr.org',
  'bidswitch.net',
  'contextweb.com',
  'lijit.com',
  'media.net',
  'mgid.com',
  'moatads.com',
  'doubleverify.com',
  'adsafeprotected.com',
  'rlcdn.com',
  'bluekai.com',
  'krxd.net',
  'demdex.net',
  'exelator.com',
  'eyeota.net',
  'tapad.com',
  'turn.com',
  'yieldmo.com',
  'zemanta.com',
  'teads.tv',
  'spotxchange.com',
  'springserve.com',
  // Analytics, session replay & attribution
  'scorecardresearch.com',
  'quantserve.com',
  'hotjar.com',
  'hotjar.io',
  'fullstory.com',
  'clarity.ms',
  'mouseflow.com',
  'crazyegg.com',
  'luckyorange.com',
  'mixpanel.com',
  'segment.io',
  'segment.com',
  'amplitude.com',
  'heapanalytics.com',
  'kissmetrics.com',
  'chartbeat.com',
  'chartbeat.net',
  'parsely.com',
  'omtrdc.net',
  '2o7.net',
  'newrelic.com',
  'nr-data.net',
  'branch.io',
  'app.link',
  'adjust.com',
  'appsflyer.com',
  'kochava.com',
  'addthis.com',
  'sharethis.com',
]);

const CORPORATE_TRACKER_HOSTS = new Set([
  // Big-Tech telemetry & logging
  'app-measurement.com',
  'firebaselogging-pa.googleapis.com',
  'fundingchoicesmessages.google.com',
  'clientservices.googleapis.com',
  'telemetry.microsoft.com',
  'vortex.data.microsoft.com',
  'settings-win.data.microsoft.com',
  'browser.events.data.msn.com',
  'mobile.events.data.microsoft.com',
  'dc.services.visualstudio.com',
  'in.appcenter.ms',
  'an.facebook.com',
  'fls-na.amazon.com',
  'unagi-na.amazon.com',
  'metrics.icloud.com',
  'xp.apple.com',
  'securemetrics.apple.com',
  'telemetry.mozilla.org',
  // Enterprise marketing & CRM trackers
  'oracleinfinity.io',
  'everesttech.net',
  'dpm.demdex.net',
  'sc.omtrdc.net',
  'exacttarget.com',
  'pardot.com',
  'marketo.net',
  'mktoutil.com',
  'track.hubspot.com',
  'js.hs-analytics.net',
  'js.hs-scripts.com',
  'js.hs-banner.com',
  'js.hscollectedforms.net',
  // Data brokers & B2B / cross-device surveillance graphs
  'liveramp.com',
  'pippio.com',
  'crwdcntrl.net',
  'lotame.com',
  'acxiom.com',
  'neustar.biz',
  'agkn.com',
  'drawbridge.com',
  'fullcontact.com',
  'clearbit.com',
  '6sc.co',
  '6sense.com',
  'demandbase.com',
  'ws.zoominfo.com',
  'zoominfo.com',
  'id5-sync.com',
  'uidapi.com',
  'intentiq.com',
  'permutive.com',
]);

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
  'ttclid',
  'twclid',
  'li_fat_id',
  'mc_cid',
  'mc_eid',
  'yclid',
  'igshid',
  's_kwcid',
  'mkt_tok',
  '_hsenc',
  '_hsmi',
  'vero_id',
  'ref_src',
  'ref_url',
]);

const CLIENT_HINT_HEADERS = [
  'x-client-data',
  'sec-ch-ua-full-version',
  'sec-ch-ua-full-version-list',
  'sec-ch-ua-model',
  'sec-ch-ua-platform-version',
  'sec-ch-ua-arch',
  'sec-ch-ua-bitness',
  'sec-ch-ua-wow64',
];

const MALWARE_AND_MINER_HOSTS = new Set([
  // Browser cryptojackers / coinminers
  'coinhive.com',
  'coin-hive.com',
  'authedmine.com',
  'cryptoloot.pro',
  'crypto-loot.com',
  'jsecoin.com',
  'minero.cc',
  'webminepool.com',
  'ppoi.org',
  'monerominer.rocks',
  '2giga.link',
  'cnhv.co',
  'coinerra.com',
  'minemytraffic.com',
  'load.jsecoin.com',
  // Official Safe Browsing / anti-malware test domains
  'malware.testing.google.test',
  'testsafebrowsing.appspot.com',
]);

const dynamicMalwareHosts = new Set<string>();
let threatFeedUpdatedAt: number | null = null;

function getThreatFeedPath(): string {
  return path.join(app.getPath('userData'), 'threat-feed.txt');
}

export function loadLocalThreatFeed(): void {
  try {
    const fp = getThreatFeedPath();
    if (!fs.existsSync(fp)) return;
    const stat = fs.statSync(fp);
    threatFeedUpdatedAt = stat.mtimeMs;
    const lines = fs.readFileSync(fp, 'utf8').split(/\r?\n/);
    dynamicMalwareHosts.clear();
    for (const line of lines) {
      const h = line.trim().toLowerCase();
      if (h && !h.startsWith('#')) dynamicMalwareHosts.add(h);
    }
  } catch {
    // ignore
  }
}

export function getThreatFeedStatus(): ThreatFeedStatus {
  return {
    domainCount: MALWARE_AND_MINER_HOSTS.size + dynamicMalwareHosts.size,
    updatedAt: threatFeedUpdatedAt,
  };
}

function fetchText(url: string, redirects = 0): Promise<string> {
  return new Promise((resolve, reject) => {
    if (redirects > 4) return reject(new Error('Too many redirects'));
    const req = https.get(url, { headers: { 'User-Agent': 'NR-Browser/1.0' } }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        resolve(fetchText(new URL(res.headers.location, url).href, redirects + 1));
        return;
      }
      if (!res.statusCode || res.statusCode >= 400) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (c: Buffer) => {
        total += c.length;
        if (total <= 12 * 1024 * 1024) chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error('Timeout')));
  });
}

export async function refreshThreatFeed(): Promise<string> {
  const sources = [
    'https://phishing.army/download/phishing_army_blocklist.txt',
    'https://urlhaus.abuse.ch/downloads/hostfile/',
  ];
  const collected = new Set<string>();
  let okCount = 0;

  for (const src of sources) {
    try {
      const text = await fetchText(src);
      okCount++;
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        // Support both plain domain lists and hosts-file format ("127.0.0.1 evil.com")
        const parts = line.split(/\s+/);
        const host = (parts.length >= 2 && /^(0\.0\.0\.0|127\.0\.0\.1)$/.test(parts[0]) ? parts[1] : parts[0]).toLowerCase();
        if (host && host.includes('.') && !isLocalHost(host) && /^[a-z0-9.-]+$/.test(host)) {
          collected.add(host);
        }
      }
    } catch {
      // continue to next source
    }
  }

  if (okCount === 0 || collected.size === 0) {
    return 'Could not reach threat feeds (check your internet connection).';
  }

  const fp = getThreatFeedPath();
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, [...collected].join('\n'), 'utf8');
  dynamicMalwareHosts.clear();
  for (const h of collected) dynamicMalwareHosts.add(h);
  threatFeedUpdatedAt = Date.now();
  return `Updated local threat database: ${collected.size.toLocaleString()} malicious & phishing domains.`;
}

function isMalwareHost(hostname: string): boolean {
  const parts = hostname.toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const candidate = parts.slice(i).join('.');
    if (MALWARE_AND_MINER_HOSTS.has(candidate) || dynamicMalwareHosts.has(candidate)) return true;
  }
  return false;
}

export function checkUrlThreat(rawUrl: string): { dangerous: boolean; reason: string } {
  if (!getSettings().antiMalwareEnabled) return { dangerous: false, reason: '' };
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { dangerous: false, reason: '' };
    }
    const host = parsed.hostname.toLowerCase();
    if (isMalwareHost(host)) {
      return { dangerous: true, reason: 'Blocked: Known malware, phishing, or cryptojacking domain.' };
    }
    if (parsed.username || parsed.password) {
      return { dangerous: true, reason: 'Blocked: Phishing URL credential spoofing (@ trick) detected.' };
    }
    if (host.includes('xn--')) {
      return { dangerous: true, reason: 'Blocked: Suspicious Punycode / lookalike domain (homograph phishing risk).' };
    }
    const isPublicIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(host) && !isLocalHost(host);
    if (isPublicIpv4 && /\.(exe|msi|bat|cmd|ps1|vbs|scr|hta|pif|com)$/i.test(parsed.pathname)) {
      return { dangerous: true, reason: 'Blocked: Direct executable download from an untrusted raw IP address.' };
    }
  } catch {
    // ignore malformed URLs
  }
  return { dangerous: false, reason: '' };
}

function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '::1' ||
    h === '[::1]' ||
    h.endsWith('.local') ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

const PROMPTABLE = new Set(['media', 'notifications', 'geolocation', 'clipboard-read', 'display-capture']);
const AUTO_ALLOW = new Set(['fullscreen', 'mediaKeySystem']);
const attachedSessions = new WeakSet<Session>();
const blockedCookieLog: BlockedCookieEvent[] = [];

const TRACKER_COOKIE_PREFIXES = [
  '_fbp', '_fbc', '_ga', '_gid', '_gat', '_gcl_', '_ttp', '_tt_enable_cookie',
  '_pin_unauth', '_uetsid', '_uetvid', '__gads', '__gpi', 'ajs_anonymous_id',
  '_hjsession', '_hjfirstseen', 'mp_', 'amp_', 'criteo', 'cto_bundle',
];

const DANGEROUS_XSS_RE = /<script|javascript:|onerror\s*=|onload\s*=|eval\s*\(|document\.cookie/i;
const DANGEROUS_INJ_RE = /(\bunion\b\s+\bselect\b|\bdrop\b\s+\btable\b|'\s*or\s*'1'\s*=\s*'1|powershell\b|cmd\.exe)/i;

function getBaseDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  if (['co.uk', 'org.uk', 'com.au', 'co.in', 'co.jp', 'com.br'].includes(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function recordBlockedCookie(domain: string, name: string, reason: string): void {
  blockedCookieLog.unshift({ domain, name: name || '(unnamed)', reason, blockedAt: Date.now() });
  if (blockedCookieLog.length > 100) blockedCookieLog.length = 100;
}

export function getBlockedCookieLog(): BlockedCookieEvent[] {
  return [...blockedCookieLog];
}

function inspectSetCookie(raw: string, isThirdParty: boolean, settings: BrowserSettings): { block: boolean; name: string; reason: string } {
  const firstPart = raw.split(';', 1)[0] ?? '';
  const eqIdx = firstPart.indexOf('=');
  const name = (eqIdx >= 0 ? firstPart.slice(0, eqIdx) : firstPart).trim();
  const value = eqIdx >= 0 ? firstPart.slice(eqIdx + 1) : '';
  let decoded = value;
  try { decoded = decodeURIComponent(value); } catch { /* use raw */ }

  if (settings.cookieShieldEnabled) {
    if (raw.length > 4096 || /[\r\n\0]/.test(raw)) {
      return { block: true, name, reason: 'Dangerous: oversized cookie bomb or control-char injection' };
    }
    if (DANGEROUS_XSS_RE.test(decoded) || DANGEROUS_XSS_RE.test(name)) {
      return { block: true, name, reason: 'Dangerous: XSS / script injection payload' };
    }
    if (DANGEROUS_INJ_RE.test(decoded)) {
      return { block: true, name, reason: 'Dangerous: SQL / command injection payload' };
    }
    const lowerName = name.toLowerCase();
    if (settings.adBlockEnabled && TRACKER_COOKIE_PREFIXES.some((p) => lowerName === p || lowerName.startsWith(p))) {
      return { block: true, name, reason: 'Tracker / fingerprinting cookie' };
    }
  }

  if (settings.blockThirdPartyCookies && isThirdParty) {
    return { block: true, name, reason: 'Third-party cross-site cookie' };
  }

  return { block: false, name, reason: '' };
}

export function isTrackerHost(hostname: string): boolean {
  const parts = hostname.toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (TRACKER_HOSTS.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

function isCorporateTrackerHost(hostname: string): boolean {
  const parts = hostname.toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (CORPORATE_TRACKER_HOSTS.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

export function attachSecurityHandlers(ses: Session, incognito: boolean, onBlocked: () => void): void {
  if (attachedSessions.has(ses)) return;
  attachedSessions.add(ses);

  const memPerms = new Map<string, boolean>();
  const pending = new Map<string, Promise<boolean>>();

  ses.setPermissionRequestHandler((wc, permission, callback) => {
    if (AUTO_ALLOW.has(permission)) {
      callback(true);
      return;
    }
    if (!PROMPTABLE.has(permission)) {
      callback(false);
      return;
    }
    let origin = '';
    try {
      origin = new URL(wc.getURL()).origin;
    } catch {
      callback(false);
      return;
    }
    if (origin.startsWith('nr://')) {
      callback(true);
      return;
    }

    const key = `${origin}|${permission}`;
    const saved = incognito ? (memPerms.get(key) ?? null) : getPermission(origin, permission);
    if (saved !== null) {
      callback(saved);
      return;
    }

    let prompt = pending.get(key);
    if (!prompt) {
      prompt = dialog
        .showMessageBox({
          type: 'question',
          buttons: ['Allow', 'Block'],
          defaultId: 1,
          cancelId: 1,
          title: 'Permission Request',
          message: `${origin} wants to use ${permission}`,
        })
        .then(({ response }) => {
          const allow = response === 0;
          if (incognito) memPerms.set(key, allow);
          else setPermission(origin, permission, allow);
          pending.delete(key);
          return allow;
        });
      pending.set(key, prompt);
    }
    void prompt.then(callback);
  });

  ses.webRequest.onBeforeRequest((details, callback) => {
    const settings = getSettings();
    try {
      const parsed = new URL(details.url);
      if (parsed.hostname) {
        if (settings.antiMalwareEnabled && isMalwareHost(parsed.hostname) && details.resourceType !== 'mainFrame') {
          onBlocked();
          callback({ cancel: true });
          return;
        }
        if (settings.adBlockEnabled && isTrackerHost(parsed.hostname)) {
          onBlocked();
          callback({ cancel: true });
          return;
        }
        if (settings.corporateTrackingPrevention) {
          if (
            isCorporateTrackerHost(parsed.hostname) ||
            (parsed.hostname.endsWith('facebook.com') && parsed.pathname.startsWith('/tr'))
          ) {
            onBlocked();
            callback({ cancel: true });
            return;
          }
          // Block third-party ping / beacon tracking requests
          if (details.resourceType === 'ping') {
            const pageUrl = details.webContents?.getURL() || details.referrer || '';
            const pageHost = pageUrl.startsWith('http') ? new URL(pageUrl).hostname : '';
            if (pageHost && getBaseDomain(parsed.hostname) !== getBaseDomain(pageHost)) {
              onBlocked();
              callback({ cancel: true });
              return;
            }
          }
        }
      }

      if (details.resourceType === 'mainFrame') {
        let changed = false;
        if (settings.httpsOnly && parsed.protocol === 'http:' && !isLocalHost(parsed.hostname)) {
          parsed.protocol = 'https:';
          changed = true;
        }
        if ((settings.adBlockEnabled || settings.corporateTrackingPrevention) && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
          for (const key of [...parsed.searchParams.keys()]) {
            if (TRACKING_PARAMS.has(key.toLowerCase())) {
              parsed.searchParams.delete(key);
              changed = true;
            }
          }
        }
        if (changed) {
          callback({ redirectURL: parsed.toString() });
          return;
        }
      }
    } catch {
      // ignore malformed URLs
    }
    callback({});
  });

  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const settings = getSettings();
    const headers = { ...details.requestHeaders };
    if (settings.adBlockEnabled || settings.corporateTrackingPrevention) {
      headers['Sec-GPC'] = '1';
      headers['DNT'] = '1';
    }
    if (settings.corporateTrackingPrevention) {
      // Strip high-entropy Client Hints & Google X-Client-Data fingerprinting headers
      for (const k of Object.keys(headers)) {
        if (CLIENT_HINT_HEADERS.includes(k.toLowerCase())) {
          delete headers[k];
        }
      }
    }
    try {
      const reqHost = new URL(details.url).hostname;
      const pageUrl = details.webContents?.getURL() || details.referrer || '';
      const pageHost = pageUrl.startsWith('http') ? new URL(pageUrl).hostname : '';
      const isCrossSite = Boolean(reqHost && pageHost && getBaseDomain(reqHost) !== getBaseDomain(pageHost));

      if (isCrossSite && settings.blockThirdPartyCookies && details.resourceType !== 'mainFrame') {
        delete headers.Cookie;
        delete headers.cookie;
      }

      // Strict cross-site Referrer stripping (prevent corporate surveillance of exact visited pages)
      if (isCrossSite && settings.corporateTrackingPrevention) {
        const refKey = Object.keys(headers).find((k) => k.toLowerCase() === 'referer');
        if (refKey) {
          if (details.resourceType === 'mainFrame') {
            headers[refKey] = new URL(pageUrl).origin + '/';
          } else {
            delete headers[refKey];
          }
        }
      }
    } catch {
      // ignore
    }
    callback({ requestHeaders: headers });
  });

  ses.webRequest.onHeadersReceived((details, callback) => {
    const headers = details.responseHeaders;
    if (!headers) {
      callback({});
      return;
    }
    const setCookieKey = Object.keys(headers).find((k) => k.toLowerCase() === 'set-cookie');
    if (!setCookieKey || !Array.isArray(headers[setCookieKey])) {
      callback({});
      return;
    }

    const settings = getSettings();
    if (!settings.cookieShieldEnabled && !settings.blockThirdPartyCookies) {
      callback({});
      return;
    }

    let reqHost = '';
    let isThirdParty = false;
    try {
      reqHost = new URL(details.url).hostname;
      if (details.resourceType !== 'mainFrame') {
        const pageUrl = details.webContents?.getURL() || details.referrer || '';
        const pageHost = pageUrl.startsWith('http') ? new URL(pageUrl).hostname : '';
        if (reqHost && pageHost && getBaseDomain(reqHost) !== getBaseDomain(pageHost)) {
          isThirdParty = true;
        }
      }
    } catch {
      // ignore
    }

    const kept: string[] = [];
    let blockedAny = false;
    for (const raw of headers[setCookieKey]) {
      const verdict = inspectSetCookie(raw, isThirdParty, settings);
      if (verdict.block) {
        blockedAny = true;
        recordBlockedCookie(reqHost || 'unknown', verdict.name, verdict.reason);
        onBlocked();
      } else {
        kept.push(raw);
      }
    }

    if (!blockedAny) {
      callback({});
      return;
    }

    const nextHeaders = { ...headers };
    if (kept.length > 0) nextHeaders[setCookieKey] = kept;
    else delete nextHeaders[setCookieKey];
    callback({ responseHeaders: nextHeaders });
  });
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeNavigationUrl(raw: string, allowNr = true): boolean {
  if (raw === 'about:blank') return true;
  try {
    const u = new URL(raw);
    if (u.protocol === 'http:' || u.protocol === 'https:') return true;
    if (allowNr && u.protocol === 'nr:') return true;
    return false;
  } catch {
    return false;
  }
}

export function asString(val: unknown, maxLen = 2048): string {
  if (typeof val !== 'string' || val.length > maxLen) throw new Error('Invalid string');
  return val;
}

export function asInt(val: unknown, min = 0, max = 100000): number {
  if (typeof val !== 'number' || !Number.isInteger(val) || val < min || val > max) {
    throw new Error('Invalid integer');
  }
  return val;
}

export function asBool(val: unknown): boolean {
  if (typeof val !== 'boolean') throw new Error('Invalid boolean');
  return val;
}
