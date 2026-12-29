# OneNetwork Mail

**Unified Multi-Account Email, Calendar, Daily Briefing, Tasks & Mobile Companion — Free & Open Source (MIT)**

Published by **Salman Yahya — OneNetwork Tech (Sweden)**

[![Release](https://img.shields.io/github/v/release/OneNetwork-tech/OneNetwork_Mail?style=flat-square&color=4f46e5)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg?style=flat-square)](LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20Ubuntu%20%7C%20macOS%20%7C%20Android%20%7C%20iPhone-0ea5e9?style=flat-square)](#download-by-platform)

OneNetwork Mail brings **Google (Gmail + Google Calendar)**, **Microsoft 365 / Outlook**, **IMAP/SMTP**, and **CalDAV / ICS** accounts together into one fast, local-first workspace across desktop and mobile — with zero subscriptions and zero vendor lock-in.

---

## Direct 1-Click Downloads (v2.0.0)

> Click your platform below to download or install directly from GitHub — or browse **[All Releases](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases)** and [CHANGELOG.md](CHANGELOG.md) to view every developed version.

| Platform | Architecture / Format | Direct Download / Install Link |
|---|---|---|
| **Android** | Signed Release APK (`.apk`) | **[Download Android APK (`OneNetwork-Mail-2.0.0-android.apk`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork-Mail-2.0.0-android.apk)** |
| **iPhone / iPad (Instant, No Mac)** | HTTPS Mobile App (Safari PWA) | **[Install on iPhone (`onenetwork-tech.github.io/OneNetwork_Mail`)](https://onenetwork-tech.github.io/OneNetwork_Mail/)** *(Open in Safari → Share → Add to Home Screen)* |
| **iPhone / iPad (Sideload `.ipa`)** | Unsigned iOS `.ipa` (AltStore / SideStore / Sideloadly) | **[Download iOS `.ipa` (`OneNetwork-Mail-2.0.0-ios-unsigned.ipa`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork-Mail-2.0.0-ios-unsigned.ipa)** · [Xcode Project `.zip`](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork-Mail-2.0.0-ios-xcode-project.zip) |
| **Windows 10 / 11** | 64-bit NSIS Installer (`.exe`) | **[Download Windows Installer (`OneNetwork.Mail.Setup.2.0.0.exe`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork.Mail.Setup.2.0.0.exe)** |
| **Ubuntu / Debian Linux** | 64-bit System Package (`.deb`) *(Recommended)* | **[Download Ubuntu `.deb` (`onenetwork-mail_2.0.0_amd64.deb`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/onenetwork-mail_2.0.0_amd64.deb)** · [`install-ubuntu.sh`](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/install-ubuntu.sh) |
| **Ubuntu / Linux (Portable)** | 64-bit AppImage (`.AppImage`) | **[Download Linux AppImage (`OneNetwork.Mail-2.0.0.AppImage`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork.Mail-2.0.0.AppImage)** |
| **MacBook (Apple Silicon)** | M1 / M2 / M3 / M4 (`.zip`) | **[Download macOS Apple Silicon (`.zip`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork.Mail-2.0.0-arm64-mac.zip)** · [`install-macos.sh`](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/install-macos.sh) |
| **MacBook (Intel)** | Intel x64 (`.zip`) | **[Download macOS Intel (`.zip`)](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork.Mail-2.0.0-mac.zip)** |
| **Verification** | SHA-256 Checksums | **[Download `SHA256SUMS.txt`](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/SHA256SUMS.txt)** |

---

## Installation Guides

### Windows 10 / 11
1. Download `OneNetwork Mail Setup 2.0.0.exe` from [Releases](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/latest).
2. Double-click to run the setup wizard (if Windows SmartScreen shows an unsigned community release prompt, click **More info → Run anyway**).
3. Existing local data in `%APPDATA%\meridian-desktop` migrates automatically on first launch.

### Ubuntu / Debian Linux (20.04, 22.04, 24.04+)
**Recommended (`.deb` package — includes automatic Ubuntu 24.04 AppArmor profile & `libasound2t64` / `libgbm1` dependencies):**
```bash
sudo apt update
sudo apt install ./onenetwork-mail_2.0.0_amd64.deb
onenetwork-mail
```
Or download `install-ubuntu.sh` alongside the `.deb` and run `chmod +x install-ubuntu.sh && ./install-ubuntu.sh`.

**Portable `.AppImage` (no root required):**
```bash
chmod +x "OneNetwork Mail-2.0.0.AppImage"
./"OneNetwork Mail-2.0.0.AppImage"
# On Ubuntu 22.04/24.04 without libfuse2:
./"OneNetwork Mail-2.0.0.AppImage" --appimage-extract-and-run
```

### MacBook (Apple Silicon & Intel)
1. Download the `.zip` matching your Mac (`arm64` for M1/M2/M3/M4, `mac.zip` for Intel) and `install-macos.sh` from [Releases](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/latest).
2. Run `chmod +x install-macos.sh && ./install-macos.sh` (automatically installs `OneNetwork Mail.app` into `/Applications` and clears the unsigned-download Gatekeeper quarantine attribute), or unzip manually and **Control-click → Open** on first launch.

### Android (`.apk`)
1. Tap the direct download link on your Android phone: **[OneNetwork-Mail-2.0.0-android.apk](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork-Mail-2.0.0-android.apk)**.
2. Open the downloaded file and tap **Install** (allow "Install unknown apps" once if prompted; or install over USB with `adb install -r OneNetwork-Mail-2.0.0-android.apk`).
3. Works immediately in **Standalone Mode**, or pair with **OneNetwork Mail Desktop** (**Settings → Mobile Companion**) over Wi-Fi / Tailscale VPN to sync all desktop email & calendar accounts.

### iPhone / iPad (iOS)
- **Option 1 — Instant Direct Install on Any iPhone (No Mac, No Xcode, No Fee):**
  1. Open **[https://onenetwork-tech.github.io/OneNetwork_Mail/](https://onenetwork-tech.github.io/OneNetwork_Mail/)** in **Safari** on your iPhone.
  2. Tap the **Share** button (square with up arrow) → **Add to Home Screen** → **Add**.
  3. Launch **OneNetwork Mail** from your Home Screen (full-screen native-feel app with offline caching). Pair with Desktop anytime under **Settings**.
- **Option 2 — Direct `.ipa` Sideload (AltStore / SideStore / Sideloadly):**
  - Download **[OneNetwork-Mail-2.0.0-ios-unsigned.ipa](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork-Mail-2.0.0-ios-unsigned.ipa)** directly from GitHub Releases and install it via **AltStore**, **SideStore**, or **Sideloadly** *(Apple blocks stock Safari from installing raw `.ipa` files directly without the App Store or a sideloading tool)*.
- **Option 3 — Native Xcode Build:** Download **[OneNetwork-Mail-2.0.0-ios-xcode-project.zip](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/download/v2.0.0/OneNetwork-Mail-2.0.0-ios-xcode-project.zip)**, unzip on a Mac, open `ios/App/App.xcodeproj`, and run on your iPhone.

---

## Core Features (v2.0.0)

- **Unified Multi-Account Mail:** Google OAuth, Microsoft 365 OAuth, IMAP/SMTP (with IDLE push), Focused/Other inbox, per-account HTML signatures, `/slash` templates, custom multi-labels, VIP contacts, follow-up reminders, Undo Send grace queue, Scheduled Sends, Outbox Queue, 1-click RFC 8058 Unsubscribe, and pop-out windows.
- **Calendar & Time Mastery:** Unified Month/Week/Day/Agenda calendar (Google, Microsoft, CalDAV, ICS), integrated Tasks with drag-to-time-block, Cross-Account Busy Mirroring (**Privacy Shield**), DST-accurate dual-timezone rail, 15-minute edge resize, and automated Focus Time protection.
- **Proactive AI & Automation:** Morning **Daily Briefing** (`Ctrl+0` / `⌘0`) with offline extractive summaries + optional Gemini/OpenAI enhancement, deterministic natural-language search & Command Palette (`Ctrl+K` / `⌘K`), compound `AND/OR` inbox rules, and per-account Out-of-Office auto-responders (native Gmail/Microsoft sync + loop-safe desktop fallback).
- **Security, Privacy & Portability:** Salted `scrypt` App Lock PIN + idle auto-lock with main-process IPC gating, AES-256-GCM Encrypted Workspace Backup & Restore, remote-image tracking protection, OS keychain/DPAPI credential encryption, Unicode FTS5 full-text search, and in-app Update Checker.
- **Mobile Companion (Android & iPhone):** Opt-in authenticated Companion Sync Server (32-byte constant-time Bearer token, per-IP rate limiting, App Lock enforcement) paired with a touch-first 5-tab Mobile App & PWA.

---

## Developed Versions

All milestones are tagged in Git and documented in [CHANGELOG.md](CHANGELOG.md):

| Version / Tag | Highlights |
|---|---|
| **[v2.0.0](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/tag/v2.0.0)** *(Latest)* | OneNetwork Mail full 5-platform release (Windows, Ubuntu, macOS, Android APK, iPhone PWA/Xcode), Mobile Companion Server, App Lock PIN, AES-256-GCM Backup, Daily Briefing, Compound Rules, OOO, Tasks & Busy Mirroring |
| **[v2.0.0-m3](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/tag/v2.0.0-m3)** | Morning Daily Briefing, Natural-Language Search & Command Palette, Compound `AND/OR` Rules, Per-Account Out-of-Office |
| **[v2.0.0-m2](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/tag/v2.0.0-m2)** | Integrated Tasks, Drag-to-Time-Block, Cross-Account Busy Mirroring (Privacy Shield), Dual-Timezone Rail, Edge Resize, Focus Time |
| **[v2.0.0-m1](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/tag/v2.0.0-m1)** | Per-Account Signatures, `/Slash` Templates, Follow-Ups, Multi-Labels, People & VIPs, Bulk Triage, Queue View, Pop-Out Windows |
| **[v1.5.0](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/tag/v1.5.0)** | Frameless Window Controls, Inbox Rules, Undo Send, 1-Click Unsubscribe, AI Thread Summary/Draft/Meeting Prep, Free Slots |
| **[v1.0.0](https://github.com/OneNetwork-tech/OneNetwork_Mail/releases/tag/v1.0.0)** | Initial Multi-Account Email & Calendar Desktop Release (Google, Microsoft, IMAP/SMTP, CalDAV/ICS, SQLite FTS5, Split View) |

---

## Repository Structure

```text
OneNetwork_Mail/
├── src/
│   ├── main/                 # Electron main process, SQLite repos, sync engine, Companion Server
│   ├── preload/              # Secure contextBridge preload API
│   ├── renderer/             # Desktop React 19 + Tailwind + Zustand workspace
│   └── shared/               # Shared TypeScript domain & IPC contracts
├── mobile/                   # Touch-first Mobile App, PWA manifest/SW & Capacitor config
├── build/                    # Multi-OS icons (.ico, .png, .icns) & Ubuntu deb install hooks
├── scripts/                  # Icon generator & Docker Android/iOS Capacitor build script
├── tests/                    # Vitest suites (137 automated unit & UI tests)
├── docs/superpowers/         # Architecture specs & implementation plans
├── .github/workflows/        # Automated Windows/Ubuntu/macOS & Android/iOS CI workflows
├── CHANGELOG.md              # Full version history
└── LICENSE                   # MIT License
```

---

## Build From Source

Prerequisites: **Node.js 22+** (uses built-in `node:sqlite` — zero native C++ compilation required).

```bash
npm install
npm run typecheck
npm test
npm run dev            # Run Desktop app in development
npm run build          # Build Desktop app
npm run build:mobile   # Build Mobile PWA bundle (out/mobile/)
npm run package:win    # Build Windows NSIS installer
npm run package:linux  # Build Ubuntu .deb + .AppImage (on Linux/Docker)
npm run package:mac    # Build macOS .dmg + .zip (on macOS)
```

---

## Publisher & License

- **Author:** Salman Yahya
- **Company:** OneNetwork Tech (Sweden)
- **License:** [MIT License](LICENSE) — free to use, share, and modify.
