# NR BROWSER

A fast, privacy-first, Chromium-based desktop web browser built with **Electron** and **TypeScript**, featuring a signature **Neo-Planet** interface, built-in security shields, an IDM-style multi-segment download manager, and 7 Light & Dark themes.

👉 **Download Windows Installer (`NR-BROWSER-Setup.exe`) & Portable `.exe`**: [GitHub Releases](https://github.com/bhnvboy-cell/NRBROWSER/releases)

![NR BROWSER Screenshot](docs/screenshot.png)

---

## Key Features

### Unique Neo-Planet Interface & Productivity
- **Color-Shifting Neo-Planet Status Globe**: Always visible on the top toolbar—spins rapidly in **red** while connecting, on insecure HTTP sites, or on blocked/failed pages, and transitions smoothly to a glowing **cyan-emerald Neo-Planet** when loaded and secure.
- **Right-Side Navigation Pill & Neo-Dock**: Ergonomic right-side Back, Forward, and Reload controls paired with glowing vector quick-actions for Command Palette, Split-Screen, Quick Notes, Bookmarks, History, Downloads, Incognito, Theme Switcher, Picture-in-Picture, and Shield.
- **Split-Screen / Dual Orbit (`Ctrl+\`)**: View two live websites side-by-side in a single window.
- **Workspaces / Galaxies**: Switch between isolated tab spaces (**Cosmos**, **Work**, **Study**, **Media**) from the top-left titlebar selector.
- **Command Palette (`Ctrl+K`)**: Spotlight-style launcher to jump to open tabs across all Galaxies, switch workspaces/themes, search bookmarks & history, or run browser commands.
- **Slide-Out Quick Notes Sidebar (`Ctrl+Shift+M`)**: Auto-saving local SQLite scratchpad alongside any webpage, with one-click **+ Link** to drop the active tab's title and URL into your note.
- **7 Light & Dark Themes**: Switch instantly via the toolbar **◐** icon, `Ctrl+K`, or `nr://settings` (auto-syncs `prefers-color-scheme` for websites):
  - **Light**: *Solar Light*, *Paper Cream*, *Mint Ice*
  - **Dark**: *Neo Cosmos* (default), *Deep Nebula*, *Emerald Matrix*, *Crimson Flare*

### Security & Privacy Shields
- **Web Anti-Malware & Phishing Shield**:
  - Blocks known malware, phishing, and browser cryptojacking/coinminer domains before pages or scripts load.
  - Detects `@` credential-spoofing URLs, Punycode/lookalike homograph domains, and direct executable downloads from untrusted raw IP addresses.
  - Displays a full-page red **Dangerous Site Blocked** interstitial and supports one-click offline **URLHaus + Phishing Army** threat database updates in `nr://settings`.
- **Real-Time Pre-Storage Cookie Shield**:
  - Inspects every incoming `Set-Cookie` header before storage and blocks XSS/script injection, SQL/command injection, oversized cookie bombs, tracking cookies, and third-party cross-site cookies.
  - Includes a live Blocked Cookie Log, per-site cookie viewer/deleter, and **Clear all cookies on exit** in `nr://settings`.
- **Corporate Tracking Prevention**:
  - Blocks ~90 ad/analytics domains plus big-tech telemetry, enterprise CRM trackers, data brokers, and third-party `ping`/`sendBeacon` requests.
  - Strips high-entropy Client Hints (`Sec-CH-UA-*`, `X-Client-Data`), enforces strict cross-site `Referer` stripping, removes tracking query parameters (`utm_*`, `fbclid`, `gclid`, `msclkid`, etc.), sends `Sec-GPC: 1` / `DNT: 1`, and prevents WebRTC local IP leaks.
- **HTTPS-Only Mode & Omnibox Security Badge**: Automatically upgrades `http://` navigations to `https://` (excluding `localhost` and private LANs) with a live padlock/warning indicator.
- **Smart Pop-up Blocker**: Blocks intrusive `window.open` pop-ups and ad/tracker pop-ups while allowing normal new-tab links.
- **Local Encrypted Password Manager (`nr://passwords`)**: Stores credentials locally in SQLite encrypted with OS-level **Windows DPAPI** (`safeStorage`), with one-click autofill and save via the omnibox **Key** icon.
- **Encrypted Sync Bundles**: Export/import bookmarks, installed PWAs, and settings encrypted with **AES-256-GCM** + `scrypt`.
- **Hardened Electron Architecture**: Global `app.enableSandbox()`, `contextIsolation: true`, `nodeIntegration: false`, strict CSP on internal views, origin/schema-validated IPC, and Manifest V3 unpacked extension support (`nr://extensions`).

### IDM-Style Download Manager & Virus Scanner (`nr://downloads`)
- **⚡ 4x Turbo Multi-Segment Downloads**: Splits supported files into 4 parallel byte-range streams with live speed (`MB/s`), remaining time (ETA), progress bars, and Pause / Resume / Cancel controls.
- **Automatic File Categories**: Filter by *All*, *Programs*, *Documents*, *Compressed*, *Video*, *Music*, *Images*, and *Other*.
- **Post-Download Virus & System Safety Scan**:
  - Automatically scans completed downloads with **Windows Defender (`MpCmdRun.exe`)**.
  - Detects disguised `MZ` executables, double-extension spoofing (e.g. `file.pdf.exe`), and risky executable/script types.
  - Blocks opening detected threats and offers one-click **Re-Scan**, **VirusTotal (SHA-256)** lookup, and **Delete File**.

### Fast Internet, Cache & Memory Saver
- **Network Acceleration**: HTTP/3 (`QUIC`), Async DNS + HTTPS/SVCB DNS, Back/Forward Cache, Parallel Downloading, 256 MB fast disk cache, and startup DNS preconnect.
- **Tab Cryo-Sleep (Memory Saver)**: Automatically suspends idle background tabs (`❄` indicator) after 15 minutes to save RAM, plus a live RAM/Cache dashboard and one-click **Optimize Memory & Clear Cache** in `nr://settings`.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+T` / `Ctrl+W` | New tab / Close tab |
| `Ctrl+Shift+T` | Reopen closed tab |
| `Ctrl+Shift+N` | New Incognito window |
| `Ctrl+K` | Open Command Palette |
| `Ctrl+\` | Toggle Split-Screen (Dual Orbit) |
| `Ctrl+Shift+M` | Toggle Quick Notes sidebar |
| `Ctrl+L` / `F6` | Focus address bar |
| `Ctrl+F` | Find in page |
| `Ctrl+D` | Bookmark current tab |
| `Ctrl+H` / `Ctrl+J` | History / Downloads |
| `Ctrl+Shift+O` / `Ctrl+Shift+B` | Bookmarks page / Toggle bookmarks bar |
| `Alt+P` | Picture-in-Picture |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |

---

## Development & Building

### Prerequisites
- **Node.js** 20+ and **npm**

### Run in Development
```bash
npm install
npm start
```

### Build Windows Installer & Portable `.exe`
```bash
# Build both NSIS Setup installer and Portable .exe into release/
npm run dist:win

# Build only the Windows installer (release/NR-BROWSER-Setup.exe)
npx electron-builder --win nsis --config electron-builder.yml

# Build only the portable executable (release/NR-BROWSER-Portable.exe)
npx electron-builder --win portable --config electron-builder.yml
```

### Build Linux Packages (`.deb` & `.AppImage`)
```bash
npm run dist:linux
```

---

## Project Structure

```text
src/
├── main/
│   ├── main.ts        # App lifecycle, BaseWindow, IPC handlers, theme & preconnect
│   ├── tabs.ts        # TabManager, Split-Screen, Galaxies, Cryo-Sleep, Notes & Palette
│   ├── security.ts    # Anti-Malware, Threat Feed, Cookie Shield, Corporate Tracking & Ad Block
│   ├── downloads.ts   # IDM 4x Turbo downloader, Pause/Resume, Defender & heuristic scanner
│   ├── db.ts          # SQLite (sql.js) persistence + DPAPI safeStorage passwords
│   ├── media.ts       # GPU/QUIC/BFCache/WebRTC flags, media keys, PiP
│   ├── pwa.ts         # PWA manifest detection, shortcuts & standalone app windows
│   ├── extensions.ts  # Manifest V3 unpacked extension loader
│   ├── sync.ts        # AES-256-GCM + scrypt encrypted sync bundle export/import
│   └── updater.ts     # electron-updater integration
├── preload/
│   ├── chrome.ts      # Sandboxed API for browser chrome UI
│   ├── pages.ts       # Sandboxed API exposed only on nr:// internal pages
│   └── overlay.ts     # Sandboxed API for Quick Notes & Command Palette overlays
├── renderer/
│   ├── index.html / styles.css / app.ts     # Titlebar, tabs, Neo-Planet toolbar, themes
│   ├── pages.html / pages.css / pages.ts    # nr:// newtab, history, bookmarks, downloads, passwords, extensions, settings
│   ├── notes.html                           # Slide-out Quick Notes sidebar
│   └── palette.html                         # Ctrl+K Command Palette overlay
└── shared/
    └── types.ts       # Shared TypeScript interfaces
```

---

## License

Licensed under the [MIT License](LICENSE).
