# OneNetwork Mail 2.0.0 — Part 2: Android & iPhone Mobile Design

**Status:** Approved (Approach 1)
**Scope:** Companion Sync Server (embedded in Desktop + standalone), Touch-First Mobile App & PWA (`mobile/`), Capacitor Android `.apk` (compiled locally via Docker), and Capacitor iOS Xcode Project + iPhone PWA Kit.

## Architecture
1. **Companion Sync Server (`src/main/server/companionServer.ts`):**
   - Zero-dependency Node `http` server exposing authenticated `/api/*` REST endpoints backed directly by OneNetwork Mail's SQLite repos, `SyncManager`, `DailyBriefing`, and `dispatchSendMail`.
   - Security: 32-byte `base64url` pairing token compared with `crypto.timingSafeEqual`, encrypted at rest via `CredentialStore`, brute-force lockout (5 invalid attempts -> 30s cooldown per IP), `423 Locked` enforcement whenever Desktop `AppLockService.isLocked()` is true, strict JSON body size limit (`2 MB`), security headers, and opt-in start/stop from Desktop Settings.
   - Also serves the built Mobile PWA (`out/mobile/`) so any iPhone or Android on the same Wi-Fi/VPN can open `http://<LAN-IP>:<port>` and install via "Add to Home Screen".
2. **Touch-First Mobile App & PWA (`mobile/`):**
   - Vite + React 19 + Tailwind + Lucide SPA (`mobile/dist` and copied to `out/mobile/`).
   - Dual-mode API client: **Paired Mode** (Bearer token to Companion Server) AND **Standalone Local Mode** (pre-loaded interactive local inbox/briefing/calendar/tasks persisted in `localStorage` so the APK/PWA works immediately out of the box).
   - 5-tab mobile layout: **Briefing**, **Mail** (with slide-over Thread Reader & Composer), **Calendar** (with New Event sheet), **Tasks**, and **Settings / Pairing**.
   - Valid `manifest.webmanifest`, Apple iOS PWA meta tags, and `sw.js` Service Worker.
3. **Native Mobile Packaging (`Capacitor`):**
   - `appId: com.onenetwork.mail`, `appName: OneNetwork Mail`.
   - **Android:** Real signed installable `OneNetwork-Mail-2.0.0-android.apk` compiled inside Docker (JDK 17 + Android SDK + Gradle) and copied into `release/OneNetwork-Mail-2.0.0/android/`.
   - **iPhone:** Complete Capacitor iOS Xcode project zipped into `release/OneNetwork-Mail-2.0.0/iphone/OneNetwork-Mail-2.0.0-ios-xcode-project.zip` + zero-Mac iOS PWA install guide + `.github/workflows/release-mobile.yml` (local only, unpushed).

## Non-Goals
- Do not push to GitHub right now.
- Do not rewrite IMAP/SMTP/CalDAV in Kotlin/Swift; Companion Server handles all providers identically.
