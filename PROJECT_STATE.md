# NR BROWSER - PROJECT_STATE.md

## File Tree
- package.json
- tsconfig.json
- electron-builder.yml
- .github/workflows/build.yml
- build/icon.png, build/icon.ico
- PROJECT_STATE.md
- src/shared/types.ts
- src/main/main.ts
- src/main/tabs.ts
- src/main/db.ts
- src/main/downloads.ts
- src/main/media.ts
- src/main/pwa.ts
- src/main/security.ts
- src/main/updater.ts
- src/main/extensions.ts
- src/main/sync.ts
- src/preload/chrome.ts
- src/preload/pages.ts
- src/renderer/index.html
- src/renderer/styles.css
- src/renderer/app.ts
- src/renderer/pages.html
- src/renderer/pages.css
- src/renderer/pages.ts

## Done Phases
- Phase 1: Shell (BaseWindow + WebContentsView UI/content separation, custom title bar, tab strip new/close/reorder/pin/restore, omnibox URL/search, back/forward/reload, Chrome shortcuts)
- Phase 2: Essentials (SQLite via sql.js, history, bookmarks + bar, downloads manager, find in page, zoom, print, incognito, nr:// internal pages: newtab/history/bookmarks/downloads/settings)
- Phase 3: Modern web (PWA manifest detection, desktop shortcut + standalone --app window, GPU/VA-API flags, PiP Alt+P, global media keys, autoplay policy, WebRTC display media + permissions)
- Phase 4: Packaging (electron-builder.yml Win NSIS/portable + Linux deb/AppImage, dist:win/dist:linux, GitHub Actions workflow, custom icons, single-instance URL/file CLI handling)
- Phase 5: Security & privacy (app.enableSandbox, contextIsolation, nodeIntegration off, origin+schema validated IPC, interactive permission prompts, tracker/ad blocker + shield counter, electron-updater)
- Phase 6: Extensions & Sync (MV3 unpacked extension loader via session.extensions + SQLite persistence, nr://extensions, AES-256-GCM + scrypt encrypted sync bundle export/import)

## Open Bugs / Notes
- None
