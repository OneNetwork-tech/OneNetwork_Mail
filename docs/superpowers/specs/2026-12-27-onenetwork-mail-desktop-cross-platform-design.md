# OneNetwork Mail 2.0.0 — Cross-Platform Desktop Rebrand & Packaging Design

**Status:** Approved (Approach A)
**Scope:** Part 1 — Desktop platforms (**Windows**, **Ubuntu/Linux**, **MacBook/macOS**). Mobile (Android/iPhone) is Part 2.

## Goals
1. Rebrand all user-facing identity from Meridian to **OneNetwork Mail** (`appId: com.onenetwork.mail`, package `onenetwork-mail`, version `2.0.0`, branded icons in `.ico`, `.png`, and `.icns`).
2. Add native cross-platform desktop polish:
   - **macOS (`darwin`):** Native `titleBarStyle: 'hiddenInset'` traffic-light window controls, standard macOS application Edit/Window menu (Cmd+C/V/X/A/Q/H), left safe-area titlebar padding, hide Windows right-side Min/Max/Close buttons, `⌘` shortcut labels.
   - **Ubuntu (`linux`):** Frameless window controls, 512×512 PNG window/tray icon, desktop category `Network;Email;Calendar`, XDG `~/.config/autostart/onenetwork-mail.desktop` login-item support.
   - **Windows (`win32`):** Preserve frameless window controls, system tray, NSIS installer, and `app.setLoginItemSettings`.
3. Preserve existing user data seamlessly on upgrade: on first launch, if `userData/onenetwork-mail.sqlite` does not exist, automatically migrate/copy any existing `meridian.sqlite` (from current or sibling `meridian-desktop` userData folder) without deleting the legacy file.
4. Keep encrypted backup backward compatibility (accept both `onenetwork-backup-v2` and legacy `meridian-backup-v2` formats).
5. Build ready-to-copy local release bundles into `release/OneNetwork-Mail-2.0.0/`:
   - `windows/` (`OneNetwork Mail Setup 2.0.0.exe` + `README-WINDOWS.md`)
   - `ubuntu/` (`onenetwork-mail_2.0.0_amd64.deb`, `OneNetwork-Mail-2.0.0.AppImage`, `install-ubuntu.sh`, `README-UBUNTU.md`)
   - `macos/` (`OneNetwork Mail-2.0.0-arm64-mac.zip`, `OneNetwork Mail-2.0.0-mac.zip`, `install-macos.sh`, `README-MACOS.md`)
6. Include a local `.github/workflows/release.yml` (unpushed) so tagging `v2.0.0` on GitHub later automatically builds `.exe`, `.deb`, `.AppImage`, `.dmg`, and `.zip`.

## Non-Goals
- Do not push to GitHub or configure GitHub credentials right now.
- Do not rename internal IPC bridge symbol `window.meridian` / `MeridianApi` (keeps preload contract and all 125 existing tests stable without churn).
- Android/iOS mobile apps are deferred to Part 2.

## Approaches Considered
- **Approach A (Selected):** Full user-facing rebrand to OneNetwork Mail + native macOS/Ubuntu desktop polish + `.ico`/`.png`/`.icns` icons + automatic legacy DB migration + local Windows/Ubuntu/macOS bundles via Windows `electron-builder` and Docker `electronuserland/builder`.
- **Approach B (Rejected):** Minimal `electron-builder.yml` productName rename only — leaves "Meridian" visible throughout the UI and Windows-style window buttons overlapping macOS controls.
