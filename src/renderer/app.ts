import type { BrowserState, ChromeAPI, TabInfo } from '../shared/types';

declare global {
  interface Window {
    nrBrowser: ChromeAPI;
  }
}

const api = window.nrBrowser;
const tabsEl = document.getElementById('tabs') as HTMLDivElement;
const omnibox = document.getElementById('omnibox') as HTMLInputElement;
const securityIcon = document.getElementById('security-icon') as HTMLSpanElement;
const backBtn = document.getElementById('btn-back') as HTMLButtonElement;
const fwdBtn = document.getElementById('btn-forward') as HTMLButtonElement;
const reloadBtn = document.getElementById('btn-reload') as HTMLButtonElement;
const maxBtn = document.getElementById('win-max') as HTMLButtonElement;
const pwaBtn = document.getElementById('btn-pwa') as HTMLButtonElement;
const pwBtn = document.getElementById('btn-passwords') as HTMLButtonElement;
const bmBtn = document.getElementById('btn-bookmark') as HTMLButtonElement;
const shieldBtn = document.getElementById('btn-shield') as HTMLButtonElement;
const zoomBtn = document.getElementById('btn-zoom') as HTMLButtonElement;
const bmBar = document.getElementById('bookmarks-bar') as HTMLDivElement;
const findBar = document.getElementById('findbar') as HTMLDivElement;
const findInput = document.getElementById('find-input') as HTMLInputElement;
const findCount = document.getElementById('find-count') as HTMLSpanElement;
const incBadge = document.getElementById('incognito-badge') as HTMLSpanElement;
const toolbar = document.getElementById('toolbar') as HTMLDivElement;
const toolbarEarth = document.getElementById('toolbar-earth') as HTMLButtonElement;
const wsSelect = document.getElementById('workspace-select') as HTMLSelectElement;
const splitBtn = document.getElementById('btn-split') as HTMLButtonElement;
const notesBtn = document.getElementById('btn-notes') as HTMLButtonElement;

let dragIndex: number | null = null;
let lastBlockedCount = 0;

const RELOAD_SVG = '<svg viewBox="0 0 20 20"><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7M15.5 4v3h-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const STOP_SVG = '<svg viewBox="0 0 20 20"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

function createEarthSpinner(uid: number): HTMLSpanElement {
  const wrap = document.createElement('span');
  wrap.className = 'earth-spinner';
  wrap.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <clipPath id="ec-${uid}"><circle cx="12" cy="12" r="9"/></clipPath>
      <radialGradient id="eg-${uid}" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#4fc3f7"/>
        <stop offset="55%" stop-color="#1a73e8"/>
        <stop offset="100%" stop-color="#0d3b66"/>
      </radialGradient>
    </defs>
    <circle cx="12" cy="12" r="9" fill="url(#eg-${uid})"/>
    <g clip-path="url(#ec-${uid})">
      <g class="earth-land" fill="#5fd080" opacity="0.92">
        <path d="M2 8q3-2 6 0t2 5q-2 2-5 1t-3-6zM14 6q4-1 6 2t-1 6q-3 1-5-2t0-6zM8 15q3-1 5 2t-2 4q-3 0-4-2t1-4z"/>
        <path d="M26 8q3-2 6 0t2 5q-2 2-5 1t-3-6zM38 6q4-1 6 2t-1 6q-3 1-5-2t0-6zM32 15q3-1 5 2t-2 4q-3 0-4-2t1-4z"/>
      </g>
      <ellipse cx="9" cy="8.5" rx="4.5" ry="2.5" fill="#ffffff" opacity="0.22"/>
    </g>
    <circle cx="12" cy="12" r="9" fill="none" stroke="#8ab4f8" stroke-width="0.9" opacity="0.75"/>
    <g class="earth-orbit">
      <circle cx="12" cy="1.8" r="1.4" fill="#e8eaed"/>
    </g>
  </svg>`;
  return wrap;
}

function render(state: BrowserState): void {
  document.body.classList.toggle('incognito', state.incognito);
  document.documentElement.setAttribute('data-theme', state.theme || 'neo-cosmos');
  incBadge.hidden = !state.incognito;

  if (wsSelect.options.length !== state.workspaces.length) {
    wsSelect.innerHTML = '';
    for (const ws of state.workspaces) {
      const opt = document.createElement('option');
      opt.value = ws;
      opt.textContent = `\u2726 ${ws}`;
      wsSelect.appendChild(opt);
    }
  }
  wsSelect.value = state.activeWorkspace;
  splitBtn.classList.toggle('active', state.splitActive);
  notesBtn.classList.toggle('active', state.notesOpen);

  tabsEl.innerHTML = '';
  state.tabs.forEach((tab: TabInfo, idx: number) => {
    const el = document.createElement('div');
    el.className = `tab${tab.active ? ' active' : ''}${tab.splitSecondary ? ' split-secondary' : ''}${tab.sleeping ? ' sleeping' : ''}${tab.pinned ? ' pinned' : ''}`;
    el.draggable = true;
    el.title = tab.title;

    if (tab.isLoading) {
      el.appendChild(createEarthSpinner(tab.id));
    } else if (tab.favicon) {
      const img = document.createElement('img');
      img.className = 'tab-icon';
      img.src = tab.favicon;
      el.appendChild(img);
    }

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.isLoading ? 'Loading...' : tab.sleeping ? `\u2744 ${tab.title}` : tab.title;
    el.appendChild(title);

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.textContent = '\u2715';
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      void api.closeTab(tab.id);
    });
    el.appendChild(close);

    el.addEventListener('click', () => void api.activateTab(tab.id));
    el.addEventListener('auxclick', (e) => { if (e.button === 1) void api.closeTab(tab.id); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); void api.showTabMenu(tab.id); });
    el.addEventListener('dragstart', () => { dragIndex = idx; });
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      if (dragIndex !== null && dragIndex !== idx) void api.reorderTab(dragIndex, idx);
      dragIndex = null;
    });
    tabsEl.appendChild(el);
  });

  const active = state.tabs.find((t) => t.id === state.activeTabId);
  backBtn.disabled = !active?.canGoBack;
  fwdBtn.disabled = !active?.canGoForward;
  reloadBtn.innerHTML = active?.isLoading ? STOP_SVG : RELOAD_SVG;
  reloadBtn.title = active?.isLoading ? 'Stop loading (Esc)' : 'Reload (Ctrl+R)';
  toolbar.classList.toggle('loading', Boolean(active?.isLoading));
  const isRedEarth = Boolean(active?.isLoading || state.hasLoadError || active?.url.startsWith('http://'));
  toolbarEarth.classList.toggle('state-red', isRedEarth);
  toolbarEarth.title = active?.isLoading
    ? 'Neo-Planet — Connecting...'
    : state.hasLoadError
      ? 'Neo-Planet — Connection failed'
      : active?.url.startsWith('http://')
        ? 'Neo-Planet — Not secure (HTTP)'
        : 'Neo-Planet — Secure & Connected (Click for New Tab)';
  pwBtn.classList.toggle('has-saved', state.hasSavedPassword);
  pwBtn.title = state.hasSavedPassword ? 'Saved login available — click to autofill' : 'Saved passwords';
  if (active && document.activeElement !== omnibox) omnibox.value = active.url;
  if (active?.url.startsWith('https://')) {
    securityIcon.className = 'secure';
    securityIcon.textContent = '\u{1F512}';
    securityIcon.title = 'Connection is secure (HTTPS)';
  } else if (active?.url.startsWith('nr://')) {
    securityIcon.className = 'internal';
    securityIcon.textContent = 'NR';
    securityIcon.title = 'NR BROWSER internal page';
  } else if (active?.url.startsWith('http://')) {
    securityIcon.className = 'insecure';
    securityIcon.textContent = '\u26A0';
    securityIcon.title = 'Not secure (HTTP)';
  } else {
    securityIcon.className = '';
    securityIcon.textContent = '';
    securityIcon.title = '';
  }
  maxBtn.textContent = state.isMaximized ? '\u2752' : '\u25A1';

  bmBtn.classList.toggle('active', state.isBookmarked);
  bmBtn.textContent = state.isBookmarked ? '\u2605' : '\u2606';

  pwaBtn.hidden = !state.pwaInstallable;
  if (state.pwaInstallable) pwaBtn.title = `Install ${state.pwaInstallable.name}`;

  zoomBtn.hidden = state.zoomPercent === 100;
  zoomBtn.textContent = `${state.zoomPercent}%`;
  shieldBtn.textContent = `\u{1F6E1} ${state.blockedCount}`;
  if (state.blockedCount > lastBlockedCount) {
    shieldBtn.classList.remove('pulse');
    void shieldBtn.offsetWidth;
    shieldBtn.classList.add('pulse');
  }
  lastBlockedCount = state.blockedCount;

  bmBar.hidden = !state.showBookmarksBar;
  if (state.showBookmarksBar) {
    bmBar.innerHTML = '';
    for (const bm of state.bookmarks) {
      const b = document.createElement('button');
      b.className = 'bm-btn';
      b.textContent = bm.title;
      b.title = bm.url;
      b.addEventListener('click', () => void api.navigate(bm.url));
      bmBar.appendChild(b);
    }
  }

  findBar.hidden = !state.find.open;
  if (state.find.open) {
    findCount.textContent = `${state.find.activeMatch}/${state.find.totalMatches}`;
  }
}

document.getElementById('new-tab')?.addEventListener('click', () => void api.newTab());
backBtn.addEventListener('click', () => void api.goBack());
fwdBtn.addEventListener('click', () => void api.goForward());
reloadBtn.addEventListener('click', () => void api.reload());
pwaBtn.addEventListener('click', () => void api.installPwa());
pwBtn.addEventListener('click', () => void api.openPasswordMenu());
toolbarEarth.addEventListener('click', () => void api.navigate('nr://newtab'));
wsSelect.addEventListener('change', () => void api.switchWorkspace(wsSelect.value));
document.getElementById('btn-palette')?.addEventListener('click', () => void api.togglePalette());
splitBtn.addEventListener('click', () => void api.toggleSplit());
notesBtn.addEventListener('click', () => void api.toggleNotes());
document.getElementById('btn-bookmarks-page')?.addEventListener('click', () => void api.newTab('nr://bookmarks'));
document.getElementById('btn-history')?.addEventListener('click', () => void api.newTab('nr://history'));
document.getElementById('btn-downloads')?.addEventListener('click', () => void api.newTab('nr://downloads'));
document.getElementById('btn-incognito')?.addEventListener('click', () => void api.newIncognito());
document.getElementById('btn-theme')?.addEventListener('click', () => void api.openThemeMenu());
document.getElementById('btn-pip')?.addEventListener('click', () => void api.togglePip());
bmBtn.addEventListener('click', () => void api.toggleBookmark());
zoomBtn.addEventListener('click', () => void api.setZoom('reset'));
shieldBtn.addEventListener('click', () => void api.newTab('nr://settings'));
document.getElementById('btn-menu')?.addEventListener('click', () => void api.showAppMenu());
document.getElementById('win-min')?.addEventListener('click', () => void api.minimize());
maxBtn.addEventListener('click', () => void api.maximize());
document.getElementById('win-close')?.addEventListener('click', () => void api.closeWindow());

document.getElementById('omnibox-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  if (omnibox.value.trim()) {
    void api.navigate(omnibox.value);
    omnibox.blur();
  }
});

findInput.addEventListener('input', () => void api.findQuery(findInput.value, true));
findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') void api.findQuery(findInput.value, !e.shiftKey);
  if (e.key === 'Escape') void api.findOpen(false);
});
document.getElementById('find-prev')?.addEventListener('click', () => void api.findQuery(findInput.value, false));
document.getElementById('find-next')?.addEventListener('click', () => void api.findQuery(findInput.value, true));
document.getElementById('find-close')?.addEventListener('click', () => void api.findOpen(false));

omnibox.addEventListener('focus', () => omnibox.select());
api.onFocusOmnibox(() => { omnibox.focus(); omnibox.select(); });
api.onFocusFind(() => { findInput.focus(); findInput.select(); });
api.onState(render);
void api.getState().then(render);
