# OneNetwork Mail 2.0.0 — Cross-Platform Desktop Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-27-onenetwork-mail-desktop-cross-platform-design.md`

## Review Focus
1. **Cross-platform window chrome & autostart:** macOS uses `hiddenInset` native traffic lights and hides Windows Min/Max/Close controls; Ubuntu writes/removes valid XDG `~/.config/autostart/onenetwork-mail.desktop`; Windows preserves existing frameless behavior.
2. **Legacy profile & backup compatibility:** First-launch DB migration copies legacy `meridian.sqlite` (and sibling `meridian-desktop/meridian.sqlite` if present) only when target DB doesn't exist, never deleting or overwriting existing data; encrypted backup restores both `onenetwork-backup-v2` and legacy `meridian-backup-v2`.
3. **Icons & packaging completeness:** Valid PNG (512x512), multi-size ICO (16/32/64/256), and Apple ICNS (128/256/512) in `build/`; clean Windows `.exe`, Ubuntu `.deb` + `.AppImage`, and macOS `arm64` + `x64` `.zip` artifacts copied into `release/OneNetwork-Mail-2.0.0/`.

---

### Task 1: Brand Icons (`png`/`ico`/`icns`), Package Metadata, `electron-builder.yml` & Release Workflow
- Create: `scripts/generate-icons.mjs`, `build/icon.icns`, `.github/workflows/release.yml`
- Modify: `build/icon.png`, `build/icon.ico`, `package.json`, `package-lock.json`, `electron-builder.yml`

### Task 2: Platform Helpers (`platform.ts`), Legacy DB Migration, Rebrand Main/Preload/Renderer UI & TDD Tests
- Create: `src/main/platform.ts`, `tests/main/crossPlatformAndRebrand.test.ts`
- Modify: `src/shared/ipc.ts`, `src/preload/index.ts`, `src/main/index.ts`, `src/main/tray.ts`, `src/main/ipc/handlers.ts`, `src/main/security/backupService.ts`, `src/main/domain/icsService.ts`, `src/main/domain/updateChecker.ts`, `src/main/providers/oauthLoopback.ts`, `src/renderer/index.html`, `src/renderer/components/shell/ActivityRail.tsx`, `src/renderer/components/shell/TopBar.tsx`, `src/renderer/components/popout/PopoutShell.tsx`, `src/renderer/components/security/AppLockOverlay.tsx`, `src/renderer/components/settings/SettingsView.tsx`, `tests/renderer/mockMeridian.ts`, `tests/renderer/m4SecurityAndReleaseUi.test.tsx`, `tests/main/m4IpcAndInlineCid.test.ts`

### Task 3: Full Verification, Fresh `pro` Review, Merge to `main` & Package All 3 Desktop OS Bundles
- Run `npm run typecheck`, `npm test`, `npm run build`
- Run fresh `pro` whole-branch review, fix any Critical/Important findings via TDD, merge to `main`
- Build Windows NSIS `.exe`, Ubuntu `.deb` + `.AppImage` (via Docker), and macOS `arm64` + `x64` `.zip` (via Docker)
- Assemble copy-ready `release/OneNetwork-Mail-2.0.0/` with per-OS install scripts & READMEs
