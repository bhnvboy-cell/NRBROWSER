import type { PagesAPI, ThemeId } from '../shared/types';

declare global {
  interface Window {
    nrPages: PagesAPI;
  }
}

const api = window.nrPages;
const app = document.getElementById('app') as HTMLElement;
const page = window.location.hostname || 'newtab';

const THEMES: { id: ThemeId; name: string; mode: string; swatch: string }[] = [
  { id: 'neo-cosmos', name: 'Neo Cosmos', mode: 'Dark', swatch: 'linear-gradient(135deg,#121620 50%,#4fc3f7 50%)' },
  { id: 'solar-light', name: 'Solar Light', mode: 'Light', swatch: 'linear-gradient(135deg,#f3f6fb 50%,#1a73e8 50%)' },
  { id: 'paper-light', name: 'Paper Cream', mode: 'Light', swatch: 'linear-gradient(135deg,#f6f2ea 50%,#d97706 50%)' },
  { id: 'mint-light', name: 'Mint Ice', mode: 'Light', swatch: 'linear-gradient(135deg,#eef7f4 50%,#059669 50%)' },
  { id: 'deep-nebula', name: 'Deep Nebula', mode: 'Dark', swatch: 'linear-gradient(135deg,#150f24 50%,#ce93d8 50%)' },
  { id: 'emerald-matrix', name: 'Emerald Matrix', mode: 'Dark', swatch: 'linear-gradient(135deg,#0b1410 50%,#34d399 50%)' },
  { id: 'crimson-flare', name: 'Crimson Flare', mode: 'Dark', swatch: 'linear-gradient(135deg,#1a1012 50%,#ff7043 50%)' },
];

function applyPageTheme(theme: ThemeId): void {
  document.documentElement.setAttribute('data-theme', theme || 'neo-cosmos');
}

api.onThemeChange(applyPageTheme);
void api.getSettings().then((s) => applyPageTheme(s.theme));

document.querySelectorAll('#nav a').forEach((a) => {
  if (a.getAttribute('href') === `nr://${page}`) a.classList.add('active');
});

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function renderNewTab(): Promise<void> {
  document.title = 'New Tab - NR BROWSER';
  const hero = el('div', 'newtab-hero');
  const globe = el('div', 'hero-earth');
  globe.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <clipPath id="hero-clip"><circle cx="50" cy="50" r="30"/></clipPath>
      <radialGradient id="hero-ocean" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#64ffda"/>
        <stop offset="52%" stop-color="#1a73e8"/>
        <stop offset="100%" stop-color="#091d3e"/>
      </radialGradient>
      <radialGradient id="hero-shade" cx="72%" cy="68%" r="65%">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.48"/>
        <stop offset="65%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="50" cy="50" rx="44" ry="13" transform="rotate(-22 50 50)" fill="none" stroke="rgba(100,255,218,0.35)" stroke-width="2"/>
    <circle cx="50" cy="50" r="30" fill="url(#hero-ocean)"/>
    <g clip-path="url(#hero-clip)">
      <g class="hero-earth-land" fill="#5fd080" opacity="0.9">
        <path d="M12 36q10-8 20-2t8 16q-8 8-18 4t-10-18zM48 26q14-4 22 8t-4 20q-12 4-18-6t0-22zM28 60q12-4 18 6t-6 14q-12 0-16-8t4-12z"/>
        <path d="M92 36q10-8 20-2t8 16q-8 8-18 4t-10-18zM128 26q14-4 22 8t-4 20q-12 4-18-6t0-22zM108 60q12-4 18 6t-6 14q-12 0-16-8t4-12z"/>
      </g>
      <g class="hero-earth-clouds" fill="#ffffff" opacity="0.22">
        <ellipse cx="32" cy="34" rx="14" ry="4"/>
        <ellipse cx="64" cy="58" rx="16" ry="4"/>
        <ellipse cx="112" cy="34" rx="14" ry="4"/>
        <ellipse cx="144" cy="58" rx="16" ry="4"/>
      </g>
      <circle cx="50" cy="50" r="30" fill="url(#hero-shade)"/>
      <ellipse cx="39" cy="37" rx="14" ry="8" fill="#ffffff" opacity="0.18"/>
    </g>
    <circle cx="50" cy="50" r="30" fill="none" stroke="#4fc3f7" stroke-width="1.4" opacity="0.75"/>
    <path d="M9 66.5 A44 13 -22 0 0 91 33.5" fill="none" stroke="rgba(79,195,247,0.85)" stroke-width="2.2" stroke-linecap="round"/>
    <g class="hero-earth-orbit">
      <circle cx="50" cy="7" r="3" fill="#64ffda"/>
    </g>
  </svg>`;
  hero.appendChild(globe);
  hero.appendChild(el('h1', '', 'NR BROWSER'));

  const clockEl = el('div', 'neo-clock', '');
  const updateClock = () => {
    const now = new Date();
    const hr = now.getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    clockEl.textContent = `${greet} \u2022 ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };
  updateClock();
  setInterval(updateClock, 15000);
  hero.appendChild(clockEl);

  const form = el('form');
  const input = el('input', 'search-box');
  input.placeholder = 'Search the cosmos or enter a URL';
  form.appendChild(input);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (input.value.trim()) void api.navigate(input.value);
  });
  hero.appendChild(form);

  const dock = el('div', 'orbit-dock');
  for (const [label, href] of [
    ['\u2605 Bookmarks', 'nr://bookmarks'],
    ['\u{1F552} History', 'nr://history'],
    ['\u2B07 Downloads', 'nr://downloads'],
    ['\u{1F511} Passwords', 'nr://passwords'],
    ['\u{1F9E9} Extensions', 'nr://extensions'],
    ['\u2699 Settings', 'nr://settings'],
  ]) {
    const tile = el('a', 'orbit-tile', label);
    tile.href = href;
    dock.appendChild(tile);
  }
  hero.appendChild(dock);

  const shortcuts = el('div', 'shortcuts');
  const bms = await api.getBookmarks();
  for (const bm of bms.slice(0, 8)) {
    const a = el('a', 'shortcut', bm.title);
    a.href = bm.url;
    shortcuts.appendChild(a);
  }
  hero.appendChild(shortcuts);
  app.replaceChildren(hero);
  input.focus();
}

async function renderHistory(q = ''): Promise<void> {
  document.title = 'History - NR BROWSER';
  const items = await api.getHistory(q);
  const top = el('div', 'toolbar-row');
  const search = el('input');
  search.placeholder = 'Search history...';
  search.value = q;
  search.addEventListener('input', () => void renderHistory(search.value));
  const clear = el('button', '', 'Clear all');
  clear.addEventListener('click', async () => { await api.clearHistory(); void renderHistory(); });
  top.append(search, clear);

  const list = el('div');
  for (const item of items) {
    const row = el('div', 'row');
    const main = el('div', 'row-main');
    const title = el('a', 'row-title', item.title);
    title.href = item.url;
    title.style.color = '#8ab4f8';
    title.style.textDecoration = 'none';
    main.append(title, el('div', 'row-sub', `${item.url} \u2022 ${new Date(item.visitedAt).toLocaleString()}`));
    const del = el('button', '', 'Delete');
    del.addEventListener('click', async () => { await api.deleteHistoryItem(item.id); void renderHistory(search.value); });
    row.append(main, del);
    list.appendChild(row);
  }
  app.replaceChildren(el('h1', '', 'History'), top, list);
}

async function renderBookmarks(): Promise<void> {
  document.title = 'Bookmarks - NR BROWSER';
  const items = await api.getBookmarks();
  const list = el('div');
  for (const item of items) {
    const row = el('div', 'row');
    const main = el('div', 'row-main');
    const title = el('a', 'row-title', item.title);
    title.href = item.url;
    title.style.color = '#8ab4f8';
    title.style.textDecoration = 'none';
    main.append(title, el('div', 'row-sub', item.url));
    const del = el('button', '', 'Remove');
    del.addEventListener('click', async () => { await api.removeBookmark(item.url); void renderBookmarks(); });
    row.append(main, del);
    list.appendChild(row);
  }
  app.replaceChildren(el('h1', '', 'Bookmarks'), list);
}

function fmtBytes(n: number): string {
  if (!n || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function fmtEta(sec: number): string {
  if (!sec || sec <= 0) return '';
  if (sec < 60) return `${sec}s left`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s left`;
}

async function renderDownloads(): Promise<void> {
  document.title = 'Downloads - NR BROWSER';
  let selectedCat = 'All';
  let latestItems: Awaited<ReturnType<PagesAPI['getDownloads']>> = [];
  let turboStatusText = '';

  const turboRow = el('div', 'toolbar-row');
  const urlIn = el('input');
  urlIn.placeholder = 'Paste direct file URL for 4x IDM Turbo Download...';
  const turboBtn = el('button', '', '\u26A1 Turbo Download');
  const clearBtn = el('button', '', 'Clear list');
  const turboMsg = el('div', 'row-sub', '');
  turboRow.append(urlIn, turboBtn, clearBtn);

  const catsWrap = el('div', 'dl-cats');
  const listWrap = el('div');

  const drawList = () => {
    turboMsg.textContent = turboStatusText;
    catsWrap.innerHTML = '';
    for (const cat of ['All', 'Programs', 'Documents', 'Compressed', 'Video', 'Music', 'Images', 'Other']) {
      const btn = el('button', 'dl-cat' + (selectedCat === cat ? ' active' : ''), cat);
      btn.addEventListener('click', () => { selectedCat = cat; drawList(); });
      catsWrap.appendChild(btn);
    }

    const filtered = selectedCat === 'All'
      ? latestItems
      : latestItems.filter((d) => (d.category || 'Other') === selectedCat);

    listWrap.innerHTML = '';
    if (filtered.length === 0) {
      listWrap.appendChild(el('div', 'row-sub', 'No downloads in this category yet.'));
      return;
    }

    for (const d of filtered) {
      const card = el('div', 'dl-card');
      const head = el('div', 'dl-head');
      head.appendChild(el('div', 'dl-title', d.filename));
      const badges = el('div', 'dl-badges');
      badges.appendChild(el('span', 'dl-badge cat', d.category || 'Other'));
      if (d.segments && d.segments > 1) badges.appendChild(el('span', 'dl-badge turbo', `\u26A1 ${d.segments}x`));
      if (d.scanStatus === 'safe') badges.appendChild(el('span', 'dl-badge safe', '\u2713 Safe'));
      else if (d.scanStatus === 'caution') badges.appendChild(el('span', 'dl-badge caution', '\u26A0 Caution'));
      else if (d.scanStatus === 'danger') badges.appendChild(el('span', 'dl-badge danger', '\u26D4 Threat'));
      else if (d.scanStatus === 'scanning') badges.appendChild(el('span', 'dl-badge scanning', 'Scanning...'));
      head.appendChild(badges);
      card.appendChild(head);

      const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100)) : d.state === 'completed' ? 100 : 0;
      const barWrap = el('div', 'dl-bar-wrap');
      const bar = el('div', `dl-bar${d.scanStatus === 'danger' ? ' danger' : d.state === 'paused' ? ' paused' : ''}`);
      bar.style.width = `${pct}%`;
      barWrap.appendChild(bar);
      card.appendChild(barWrap);

      const speedStr = d.state === 'progressing' && d.speedBps ? ` \u2022 ${fmtBytes(d.speedBps)}/s` : '';
      const etaStr = d.state === 'progressing' && d.etaSec ? ` \u2022 ${fmtEta(d.etaSec)}` : '';
      const sizeStr = d.totalBytes > 0 ? `${fmtBytes(d.receivedBytes)} / ${fmtBytes(d.totalBytes)} (${pct}%)` : fmtBytes(d.receivedBytes);
      card.appendChild(el('div', 'dl-meta', `${d.state.toUpperCase()} \u2022 ${sizeStr}${speedStr}${etaStr}`));

      if (d.scanSummary) {
        card.appendChild(el('div', `dl-scan ${d.scanStatus || ''}`, d.scanSummary));
      }

      const actions = el('div', 'dl-actions');
      if (d.state === 'progressing') {
        const pauseBtn = el('button', '', 'Pause');
        pauseBtn.addEventListener('click', () => void api.pauseDownload(d.id));
        const cancelBtn = el('button', 'danger', 'Cancel');
        cancelBtn.addEventListener('click', () => void api.cancelDownload(d.id));
        actions.append(pauseBtn, cancelBtn);
      } else if (d.state === 'paused') {
        const resumeBtn = el('button', '', 'Resume');
        resumeBtn.addEventListener('click', () => void api.resumeDownload(d.id));
        const cancelBtn = el('button', 'danger', 'Cancel');
        cancelBtn.addEventListener('click', () => void api.cancelDownload(d.id));
        actions.append(resumeBtn, cancelBtn);
      } else if (d.state === 'completed') {
        const openBtn = el('button', '', d.scanStatus === 'danger' ? 'Blocked' : 'Open');
        openBtn.disabled = d.scanStatus === 'danger';
        openBtn.addEventListener('click', () => void api.openDownload(d.savePath));
        const dirBtn = el('button', '', 'Folder');
        dirBtn.addEventListener('click', () => void api.showDownloadInFolder(d.savePath));
        const scanBtn = el('button', '', 'Re-Scan');
        scanBtn.addEventListener('click', () => void api.rescanDownload(d.id));
        actions.append(openBtn, dirBtn, scanBtn);
        if (d.sha256) {
          const vtBtn = el('button', '', 'VirusTotal');
          vtBtn.addEventListener('click', () => void api.navigate(`https://www.virustotal.com/gui/file/${d.sha256}`));
          actions.appendChild(vtBtn);
        }
      }
      const delBtn = el('button', 'danger', 'Delete File');
      delBtn.addEventListener('click', () => void api.deleteDownloadFile(d.id));
      actions.appendChild(delBtn);

      card.appendChild(actions);
      listWrap.appendChild(card);
    }
  };

  turboBtn.addEventListener('click', async () => {
    if (!urlIn.value.trim()) return;
    turboBtn.disabled = true;
    turboStatusText = await api.startTurboDownload(urlIn.value.trim());
    urlIn.value = '';
    turboBtn.disabled = false;
    drawList();
  });
  clearBtn.addEventListener('click', async () => {
    await api.clearDownloads();
    latestItems = [];
    drawList();
  });

  app.replaceChildren(el('h1', '', 'IDM Turbo Downloads & Virus Shield'), turboRow, turboMsg, catsWrap, listWrap);

  api.onDownloads((items) => {
    latestItems = items;
    drawList();
  });
  latestItems = await api.getDownloads();
  drawList();
}

async function renderSettings(): Promise<void> {
  document.title = 'Settings - NR BROWSER';
  const s = await api.getSettings();
  applyPageTheme(s.theme);
  const wrap = el('div');

  const themeTitle = el('div', 'row-title', 'Appearance & Themes (Light & Dark)');
  const themeGrid = el('div', 'theme-grid');
  let activeTheme = s.theme;
  const drawThemeGrid = () => {
    themeGrid.innerHTML = '';
    for (const t of THEMES) {
      const card = el('button', 'theme-card' + (t.id === activeTheme ? ' active' : ''));
      const sw = el('span', 'theme-swatch');
      sw.style.background = t.swatch;
      const meta = el('div');
      meta.append(el('div', 'row-title', t.name), el('div', 'row-sub', t.mode));
      card.append(sw, meta);
      card.addEventListener('click', async () => {
        activeTheme = t.id;
        applyPageTheme(t.id);
        drawThemeGrid();
        await api.updateSettings({ theme: t.id });
      });
      themeGrid.appendChild(card);
    }
  };
  drawThemeGrid();

  const row1 = el('div', 'setting');
  row1.appendChild(el('span', '', 'Search engine'));
  const sel = el('select');
  for (const [label, val] of [
    ['Google', 'https://www.google.com/search?q='],
    ['DuckDuckGo', 'https://duckduckgo.com/?q='],
    ['Bing', 'https://www.bing.com/search?q='],
  ]) {
    const opt = el('option', '', label);
    opt.value = val;
    if (s.searchEngine === val) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener('change', () => void api.updateSettings({ searchEngine: sel.value }));
  row1.appendChild(sel);

  const row2 = el('div', 'setting');
  row2.appendChild(el('span', '', 'Homepage / New Tab URL'));
  const home = el('input');
  home.type = 'text';
  home.value = s.homepage;
  home.addEventListener('change', () => void api.updateSettings({ homepage: home.value.trim() || 'nr://newtab' }));
  row2.appendChild(home);

  const row3 = el('div', 'setting');
  row3.appendChild(el('span', '', 'Show bookmarks bar'));
  const bm = el('input');
  bm.type = 'checkbox';
  bm.checked = s.showBookmarksBar;
  bm.addEventListener('change', () => void api.updateSettings({ showBookmarksBar: bm.checked }));
  row3.appendChild(bm);

  const row4 = el('div', 'setting');
  row4.appendChild(el('span', '', 'Ad & tracker blocker'));
  const ab = el('input');
  ab.type = 'checkbox';
  ab.checked = s.adBlockEnabled;
  ab.addEventListener('change', () => void api.updateSettings({ adBlockEnabled: ab.checked }));
  row4.appendChild(ab);

  const row4b = el('div', 'setting');
  row4b.appendChild(el('span', '', 'HTTPS-Only mode (upgrade HTTP to HTTPS)'));
  const httpsOnly = el('input');
  httpsOnly.type = 'checkbox';
  httpsOnly.checked = s.httpsOnly;
  httpsOnly.addEventListener('change', () => void api.updateSettings({ httpsOnly: httpsOnly.checked }));
  row4b.appendChild(httpsOnly);

  const row4c = el('div', 'setting');
  row4c.appendChild(el('span', '', 'Cookie Shield (inspect & block dangerous/XSS/tracker cookies)'));
  const cShield = el('input');
  cShield.type = 'checkbox';
  cShield.checked = s.cookieShieldEnabled;
  cShield.addEventListener('change', () => void api.updateSettings({ cookieShieldEnabled: cShield.checked }));
  row4c.appendChild(cShield);

  const row4d = el('div', 'setting');
  row4d.appendChild(el('span', '', 'Block third-party cross-site cookies'));
  const c3p = el('input');
  c3p.type = 'checkbox';
  c3p.checked = s.blockThirdPartyCookies;
  c3p.addEventListener('change', () => void api.updateSettings({ blockThirdPartyCookies: c3p.checked }));
  row4d.appendChild(c3p);

  const row4e = el('div', 'setting');
  row4e.appendChild(el('span', '', 'Clear all cookies on exit'));
  const cExit = el('input');
  cExit.type = 'checkbox';
  cExit.checked = s.clearCookiesOnExit;
  cExit.addEventListener('change', () => void api.updateSettings({ clearCookiesOnExit: cExit.checked }));
  row4e.appendChild(cExit);

  const row4f = el('div', 'setting');
  row4f.appendChild(el('span', '', 'Pop-up blocker (block intrusive & ad pop-ups)'));
  const pop = el('input');
  pop.type = 'checkbox';
  pop.checked = s.popupBlockerEnabled;
  pop.addEventListener('change', () => void api.updateSettings({ popupBlockerEnabled: pop.checked }));
  row4f.appendChild(pop);

  const row4h = el('div', 'setting');
  row4h.appendChild(el('span', '', 'Corporate Tracking Prevention (data brokers, telemetry, Client Hints, strict Referer)'));
  const corp = el('input');
  corp.type = 'checkbox';
  corp.checked = s.corporateTrackingPrevention;
  corp.addEventListener('change', () => void api.updateSettings({ corporateTrackingPrevention: corp.checked }));
  row4h.appendChild(corp);

  const row4i = el('div', 'setting');
  row4i.appendChild(el('span', '', 'Web Anti-Malware & Phishing Shield (malware, cryptojackers, phishing tricks)'));
  const antiMal = el('input');
  antiMal.type = 'checkbox';
  antiMal.checked = s.antiMalwareEnabled;
  antiMal.addEventListener('change', () => void api.updateSettings({ antiMalwareEnabled: antiMal.checked }));
  row4i.appendChild(antiMal);

  const row4j = el('div', 'setting');
  const feedStatusEl = el('span', '', 'Local Anti-Malware Threat Database');
  const feedBtn = el('button', '', 'Update Threat Database');
  const drawFeedStatus = async () => {
    const st = await api.getThreatFeedStatus();
    const when = st.updatedAt ? ` (updated ${new Date(st.updatedAt).toLocaleString()})` : ' (built-in list — click Update to fetch URLHaus + Phishing Army)';
    feedStatusEl.textContent = `Local Threat Database: ${st.domainCount.toLocaleString()} domains${when}`;
  };
  feedBtn.addEventListener('click', async () => {
    feedBtn.disabled = true;
    feedStatusEl.textContent = 'Downloading URLHaus & Phishing Army lists locally...';
    feedStatusEl.textContent = await api.refreshThreatFeed();
    feedBtn.disabled = false;
  });
  row4j.append(feedStatusEl, feedBtn);

  const row4g = el('div', 'setting');
  row4g.appendChild(el('span', '', 'Memory Saver / Cryo-Sleep (suspend idle tabs after 15 min)'));
  const memSave = el('input');
  memSave.type = 'checkbox';
  memSave.checked = s.memorySaverEnabled;
  memSave.addEventListener('change', () => void api.updateSettings({ memorySaverEnabled: memSave.checked }));
  row4g.appendChild(memSave);

  // Speed, Cache & Memory Dashboard
  const perfHeader = el('h1', '', '\u26A1 Fast Internet, Cache & Memory');
  perfHeader.style.marginTop = '24px';
  const perfStatsEl = el('div', 'row-sub', 'Measuring memory & cache...');
  const perfMsgEl = el('div', 'row-sub', 'Active optimizations: HTTP/3 QUIC, Async DNS, Back/Forward Cache, Parallel Downloads, 256 MB Disk Cache, Startup Preconnect.');
  const perfBtns = el('div', 'toolbar-row');
  perfBtns.style.marginTop = '10px';
  const optBtn = el('button', '', '\u2744 Optimize Memory & Clear Cache');
  const cacheBtn = el('button', '', 'Clear Cache Only');
  const refreshPerfBtn = el('button', '', 'Refresh Stats');
  perfBtns.append(optBtn, cacheBtn, refreshPerfBtn);

  const drawPerf = async () => {
    const st = await api.getPerformanceStats();
    perfStatsEl.textContent = `RAM: ${st.memoryMB} MB (${st.processCount} processes) \u2022 Disk Cache: ${fmtBytes(st.cacheBytes)} \u2022 Tabs: ${st.totalTabs} (${st.sleepingTabs} in Cryo-Sleep)`;
  };
  optBtn.addEventListener('click', async () => {
    perfMsgEl.textContent = await api.optimizeMemoryNow();
    void drawPerf();
  });
  cacheBtn.addEventListener('click', async () => {
    perfMsgEl.textContent = await api.clearCacheOnly();
    void drawPerf();
  });
  refreshPerfBtn.addEventListener('click', () => void drawPerf());

  const row5 = el('div', 'setting');
  const updateStatus = el('span', '', 'Updates');
  const updateBtn = el('button', '', 'Check for updates');
  updateBtn.addEventListener('click', async () => {
    updateBtn.disabled = true;
    updateStatus.textContent = await api.checkUpdates();
    updateBtn.disabled = false;
  });
  row5.append(updateStatus, updateBtn);

  const row6 = el('div', 'setting');
  const syncPass = el('input');
  syncPass.type = 'password';
  syncPass.placeholder = 'Sync passphrase (min 6 chars)';
  const syncOut = el('div', 'row-sub', '');
  const expBtn = el('button', '', 'Export Sync');
  const impBtn = el('button', '', 'Import Sync');
  expBtn.addEventListener('click', async () => { syncOut.textContent = await api.exportEncryptedSync(syncPass.value); });
  impBtn.addEventListener('click', async () => { syncOut.textContent = await api.importEncryptedSync(syncPass.value); });
  row6.append(el('span', '', 'Encrypted Sync (AES-256-GCM)'), syncPass, expBtn, impBtn);

  // Cookie Shield Log & Stored Cookies Manager
  const cookieHeader = el('h1', '', 'Cookie Shield & Site Data');
  cookieHeader.style.marginTop = '28px';

  const cookieTop = el('div', 'toolbar-row');
  const cookieSearch = el('input');
  cookieSearch.placeholder = 'Filter stored cookies by domain...';
  const clearCookiesBtn = el('button', '', 'Clear All Cookies & Cache');
  const cookieMsg = el('div', 'row-sub', '');
  cookieTop.append(cookieSearch, clearCookiesBtn);

  const blockedBox = el('div');
  const domainsBox = el('div');

  const drawCookies = async () => {
    const [blocked, domains] = await Promise.all([
      api.getBlockedCookies(),
      api.getCookieDomains(cookieSearch.value),
    ]);

    blockedBox.innerHTML = '';
    if (blocked.length > 0) {
      blockedBox.appendChild(el('div', 'row-title', `Recently Blocked Dangerous / Tracker Cookies (${blocked.length})`));
      for (const b of blocked.slice(0, 12)) {
        const r = el('div', 'row');
        const m = el('div', 'row-main');
        m.append(
          el('div', 'row-title', `\u26D4 ${b.name} (${b.domain})`),
          el('div', 'row-sub', `${b.reason} \u2022 ${new Date(b.blockedAt).toLocaleTimeString()}`)
        );
        r.appendChild(m);
        blockedBox.appendChild(r);
      }
    } else {
      blockedBox.appendChild(el('div', 'row-sub', 'Cookie Shield active — 0 dangerous/tracker cookies blocked in this session yet.'));
    }

    domainsBox.innerHTML = '';
    if (domains.length === 0) {
      domainsBox.appendChild(el('div', 'row-sub', 'No stored cookies found.'));
    } else {
      for (const d of domains) {
        const r = el('div', 'row');
        const m = el('div', 'row-main');
        const warn = d.insecureCount > 0 ? ` \u2022 ${d.insecureCount} without Secure/HttpOnly` : ' \u2022 All Secure/HttpOnly';
        m.append(el('div', 'row-title', d.domain), el('div', 'row-sub', `${d.count} cookie(s)${warn}`));
        const del = el('button', '', 'Delete Site');
        del.addEventListener('click', async () => {
          await api.deleteSiteCookies(d.domain);
          void drawCookies();
        });
        r.append(m, del);
        domainsBox.appendChild(r);
      }
    }
  };

  cookieSearch.addEventListener('input', () => void drawCookies());
  clearCookiesBtn.addEventListener('click', async () => {
    cookieMsg.textContent = await api.clearAllCookiesAndCache();
    void drawCookies();
  });

  wrap.append(
    themeTitle, themeGrid,
    row1, row2, row3, row4, row4b, row4c, row4d, row4e, row4f, row4h, row4i, row4j, row4g,
    row5, row6, syncOut,
    perfHeader, perfStatsEl, perfBtns, perfMsgEl,
    cookieHeader, cookieTop, cookieMsg, blockedBox, domainsBox
  );
  app.replaceChildren(el('h1', '', 'Settings'), wrap);
  void drawFeedStatus();
  void drawPerf();
  void drawCookies();
}

async function renderExtensions(): Promise<void> {
  document.title = 'Extensions - NR BROWSER';
  const draw = (items: Awaited<ReturnType<PagesAPI['getExtensions']>>) => {
    const top = el('div', 'toolbar-row');
    const loadBtn = el('button', '', 'Load unpacked (MV3)');
    loadBtn.addEventListener('click', async () => draw(await api.loadExtension()));
    top.appendChild(loadBtn);

    const list = el('div');
    for (const ext of items) {
      const row = el('div', 'row');
      const main = el('div', 'row-main');
      main.append(el('div', 'row-title', `${ext.name} v${ext.version}`), el('div', 'row-sub', `${ext.id} \u2022 ${ext.path}`));
      const rem = el('button', '', 'Remove');
      rem.addEventListener('click', async () => draw(await api.removeExtension(ext.id)));
      row.append(main, rem);
      list.appendChild(row);
    }
    app.replaceChildren(el('h1', '', 'Extensions (MV3)'), top, list);
  };
  draw(await api.getExtensions());
}

async function renderPasswords(q = ''): Promise<void> {
  document.title = 'Passwords - NR BROWSER';
  const items = await api.getPasswords(q);

  const addRow = el('div', 'toolbar-row');
  const siteIn = el('input');
  siteIn.placeholder = 'Site (e.g. github.com)';
  const userIn = el('input');
  userIn.placeholder = 'Username / Email';
  const passIn = el('input');
  passIn.type = 'password';
  passIn.placeholder = 'Password';
  const saveBtn = el('button', '', 'Save login');
  saveBtn.addEventListener('click', async () => {
    if (!siteIn.value.trim() || !userIn.value.trim() || !passIn.value) return;
    await api.savePassword(siteIn.value.trim(), userIn.value.trim(), passIn.value);
    void renderPasswords(q);
  });
  addRow.append(siteIn, userIn, passIn, saveBtn);

  const searchRow = el('div', 'toolbar-row');
  const search = el('input');
  search.placeholder = 'Search saved logins...';
  search.value = q;
  search.addEventListener('input', () => void renderPasswords(search.value));
  searchRow.appendChild(search);

  const list = el('div');
  if (items.length === 0) {
    list.appendChild(el('div', 'row-sub', 'No saved passwords yet. Add one above or click the key icon in the address bar on any login page.'));
  }
  for (const item of items) {
    const row = el('div', 'row');
    const main = el('div', 'row-main');
    const title = el('div', 'row-title', item.origin);
    let shown = false;
    const sub = el('div', 'row-sub', `${item.username} \u2022 \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022`);
    main.append(title, sub);

    const toggle = el('button', '', 'Show');
    toggle.addEventListener('click', () => {
      shown = !shown;
      toggle.textContent = shown ? 'Hide' : 'Show';
      sub.textContent = shown ? `${item.username} \u2022 ${item.password}` : `${item.username} \u2022 \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022`;
    });
    const copy = el('button', '', 'Copy');
    copy.addEventListener('click', async () => {
      await navigator.clipboard.writeText(item.password);
      copy.textContent = 'Copied!';
      setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
    });
    const del = el('button', '', 'Delete');
    del.addEventListener('click', async () => {
      await api.deletePassword(item.id);
      void renderPasswords(search.value);
    });
    row.append(main, toggle, copy, del);
    list.appendChild(row);
  }

  app.replaceChildren(
    el('h1', '', 'Passwords (Encrypted Locally)'),
    addRow,
    searchRow,
    list
  );
}

if (page === 'history') void renderHistory();
else if (page === 'bookmarks') void renderBookmarks();
else if (page === 'downloads') void renderDownloads();
else if (page === 'passwords') void renderPasswords();
else if (page === 'extensions') void renderExtensions();
else if (page === 'settings') void renderSettings();
else void renderNewTab();
