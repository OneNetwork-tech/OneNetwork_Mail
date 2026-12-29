# Changelog — OneNetwork Mail

All notable versions of **OneNetwork Mail** (by Salman Yahya — OneNetwork Tech, Sweden) are documented below.

## [2.0.0] — 2026-12-28
### Added — Cross-Platform Release & Mobile Companion
- Rebranded to **OneNetwork Mail** (`com.onenetwork.mail`) with multi-OS icons (`icon.ico`, `icon.png`, `icon.icns`), **MIT License**, and **Salman Yahya — OneNetwork Tech (Sweden)** publisher metadata.
- **Ubuntu / Debian Linux:** `.deb` package (with `libasound2t64 | libasound2`, `libgbm1`, automatic SUID `chrome-sandbox`, and Ubuntu 24.04 AppArmor `userns` profile) + portable `.AppImage` + XDG autostart support.
- **MacBook (macOS):** Native `hiddenInset` traffic-light window chrome, macOS Application/Edit/Window menu, `⌘` shortcuts, and Apple Silicon (`arm64`) + Intel (`x64`) builds.
- **Android & iPhone:** Embedded **Mobile Companion Sync Server** (`Settings → Mobile Companion`, 32-byte constant-time Bearer token, per-IP rate limiting, App Lock `423` enforcement, outbox-backed mutations), touch-first 5-tab Mobile App & PWA (`mobile/`), signed release **`OneNetwork-Mail-2.0.0-android.apk`**, and Capacitor **iOS Xcode project archive**.
- **Security & Release Polish (Milestone 4):** Salted `scrypt` App Lock PIN + idle auto-lock with main-process IPC gating & persistent SQLite cooldown, AES-256-GCM Encrypted Workspace Backup & Restore (backward-compatible with legacy `meridian-backup-v2`), in-app SemVer Update Checker, Unicode-safe FTS5 search, HTTPS-only RFC 8058 unsubscribe POST (`redirect: 'manual'`), and bounded inline `cid:` image auto-caching.
- Automatic, atomic first-launch SQLite database migration from legacy `meridian-desktop` profiles.

## [2.0.0-m3] — Milestone 3 (Proactive AI & Automation)
- Morning **Daily Briefing** (`Ctrl+0` / optional startup view) with offline summary + explicit AI Enhance.
- Deterministic Natural-Language Search & actionable Command Palette (`add task`, `new event`, `focus time`, `sync mirrors`, `briefing`).
- Compound `AND/OR` Inbox Rules Builder with multi-condition operators and label actions.
- Per-account Out-of-Office (OOO) Auto-Responders with native Gmail/Microsoft Graph sync and loop-safe desktop fallback.

## [2.0.0-m2] — Milestone 2 (Calendar & Time Mastery)
- Integrated Tasks panel with drag-to-time-block onto the calendar grid.
- Cross-Account Busy Mirroring (**Privacy Shield**) with read-only mirror protection.
- DST-accurate Dual-Timezone rail, 15-minute pointer/keyboard edge resize on `TimeGrid`, and automated Focus Time blocks.

## [2.0.0-m1] — Milestone 1 (Daily-Driver Mail Power)
- Per-account HTML signatures, `/slash` composer templates, sent-mail follow-up reminders, custom multi-labels, VIP contacts & People view, bulk thread triage, Scheduled Sends & Outbox Queue view, and multi-window pop-out threads & composer.

## [1.5.0] — v2 Productivity Upgrades
- Frameless window controls, system tray lifecycle, Undo Send grace queue, Inbox Rules, 1-click Unsubscribe, Free Slots finder, and local/cloud AI Thread Summary, Draft Reply & Meeting Prep.

## [1.0.0] — Initial Desktop Release
- Local-first Electron + SQLite FTS5 multi-account Email & Calendar client supporting Google OAuth, Microsoft OAuth, IMAP/SMTP (with IDLE), and CalDAV/ICS with unified Inbox, Calendar views, Split Workspace, Agenda Rail, and Command Palette.
