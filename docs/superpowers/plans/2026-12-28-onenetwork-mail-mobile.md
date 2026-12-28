# OneNetwork Mail 2.0.0 — Part 2 (Android & iPhone) Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-28-onenetwork-mail-mobile-design.md`

## Review Focus
1. **Companion Server Security:** Constant-time token check (`timingSafeEqual`), brute-force rate limiting per client IP, `AppLockService.isLocked()` enforcement (`423 Locked`), body size cap, path-traversal protection on static PWA serving, redacted accounts (never leak `credentialRef` or secrets), encrypted token storage.
2. **Mobile Client Correctness:** Clean switch between Standalone Local Mode and Paired Companion Server Mode, safe HTML sanitization (DOMPurify), error handling on offline/locked server, touch-safe modals & safe-area insets.
3. **Packaging Integrity:** Verified Android `.apk` (valid ZIP/APK with `AndroidManifest.xml`, `classes.dex`, `assets/public/index.html`, signed via apksigner/jarsigner), complete iOS Xcode project zip, updated `SHA256SUMS.txt` and per-OS guides.

---

### Task 1: Companion Sync Server + Desktop Settings/IPC Integration
- Create: `src/main/server/companionServer.ts`, `tests/main/mobileCompanionServer.test.ts`
- Modify: `src/shared/types.ts`, `src/shared/ipc.ts`, `src/main/db/settingsRepo.ts`, `src/main/ipc/handlers.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/components/settings/SettingsView.tsx`, `tests/renderer/mockMeridian.ts`

### Task 2: Touch-First Mobile App & PWA (`mobile/`) + Unit/UI Tests
- Create: `mobile/package.json`, `mobile/vite.config.ts`, `mobile/tsconfig.json`, `mobile/index.html`, `mobile/public/manifest.webmanifest`, `mobile/public/sw.js`, `mobile/src/main.tsx`, `mobile/src/styles.css`, `mobile/src/types.ts`, `mobile/src/api/client.ts`, `mobile/src/App.tsx`, `tests/renderer/mobileApp.test.tsx`

### Task 3: Full Verification, Fresh `pro` Review & Merge to `main`
- Run `npm run typecheck`, `npm test`, `npm run build`, and `mobile` build
- Fresh `pro` review -> one TDD fix pass -> merge to `main`

### Task 4: Capacitor Android & iOS Projects, Build Real Android `.apk` via Docker & Assemble Release Folder
- Create: `mobile/capacitor.config.json`, `mobile/android/`, `mobile/ios/`, `.github/workflows/release-mobile.yml`
- Build signed `OneNetwork-Mail-2.0.0-android.apk` in Docker + verify APK structure
- Populate `release/OneNetwork-Mail-2.0.0/android/`, `release/OneNetwork-Mail-2.0.0/iphone/`, update `README.md` & `SHA256SUMS.txt`
