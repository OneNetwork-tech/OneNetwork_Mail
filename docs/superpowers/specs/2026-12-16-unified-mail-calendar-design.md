# Meridian — Unified Multi-Account Email & Calendar Desktop App Design

**Date:** 2026-12-16
**Status:** Approved
**Workspace:** `d:\PROJECT\DESKTOP_APPS\Calender_app`

---

## 1. Intent & The Why

Managing multiple email accounts and calendars in Microsoft Outlook Desktop is fragmented and sluggish: accounts live in siloed folder trees, calendars across personal and work providers don't unify cleanly, the UI is weighed down by legacy ribbons, and switching between email triage and schedule planning breaks focus.

**Meridian** is a fast, native-feeling Windows desktop client (cross-platform capable) that brings **all email accounts and all calendars into one cohesive workspace**—built to be faster, cleaner, and better connected than Microsoft Outlook.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **True Unified Inbox & Unified Calendar:** Merge all connected accounts into one Unified Inbox and one overlaid Multi-Account Calendar, each color-coded by account with instant 1-click per-account filter pills and cross-calendar conflict detection.
- **Tightly Connected Mail + Calendar:** Keep a collapsible live **Today & Agenda Rail** right alongside Mail, provide 1-click **"Turn Email into Event"** (pre-filling title, attendees, notes, and linking back to the source email), and render **inline RSVP controls** (Accept / Tentative / Decline) for `.ics` meeting invites.
- **Speed & Keyboard-First Triage:** Offline-first local SQLite storage with instant full-text search (FTS5) across emails and calendar events simultaneously, a `Ctrl+K` Command Palette, fast keyboard triage (`J`/`K`, archive, snooze, pin, reply, compose), and zero ribbon bloat.
- **Universal Account Support + Instant Usability:**
  - Support **decoupled capabilities** per account: **Mail + Calendar**, **Mail-Only** (e.g., Gmail App Password via IMAP/SMTP), or **Calendar-Only** (standalone CalDAV like iCloud/Nextcloud or read-only `.ics` subscription URLs), with optional separate credentials for IMAP/SMTP and CalDAV. *(Engineering call)*
  - Support **Google (Gmail + Google Calendar APIs)** and **Microsoft (Graph Mail + Calendar APIs)** via OAuth 2.0 + PKCE (Settings supports Google Client ID + Client Secret encrypted via `safeStorage`, and Microsoft Client ID + configurable Tenant/Authority defaulting to `common`, with an in-app setup guide and clean re-auth prompt on token expiry). *(Engineering call)*
  - Ship with a realistic, editable **Demo Workspace** (3 pre-seeded accounts: Work, Personal, Studio/Custom) so the user can launch the app and immediately test unified inbox, threading, calendar overlays, conflict detection, search, and compose/RSVP before wiring real credentials—and disable or delete demo accounts anytime.
- **Privacy & Desktop Polish:** Block remote tracking pixels/images by default with a 1-click "Load Images" / "Always Trust Sender" banner, encrypt all stored passwords and OAuth tokens via OS-native encryption (`safeStorage` / Windows DPAPI), and provide refined Dark and Light themes.

### Non-Goals (v1)
- Mobile apps (iOS/Android) or cloud relay/hosted sync servers—all sync happens directly from the user's desktop to their providers.
- Full Exchange ActiveSync / EWS legacy protocols (Microsoft accounts use Microsoft Graph OAuth or IMAP/SMTP).
- S/MIME / PGP cryptographic email signing/encryption (can be added later).
- Contact directory sync / CardDAV CRM or full Task Manager suite (minimal autocomplete from seen recipients is included).
- Bundled third-party OAuth client secrets hardcoded into the repo (for security, users configure their own Google/Azure OAuth Client ID in Settings, with an in-app setup guide).

### Anti-Goals (What Would Make This Fail Even If It Works)
- **Feeling like a slow web wrapper or Outlook clone:** Cluttered toolbars, sluggish list scrolling, multi-second waits when clicking an email, or forcing account-by-account clicking to read today's mail.
- **Broken or unsafe HTML email rendering:** Executing scripts in emails, leaking layout CSS from emails into the app shell, or silently firing tracking pixels on open.
- **Plaintext credential storage:** Writing IMAP passwords or OAuth refresh tokens to unencrypted JSON/SQLite files.
- **An empty dead screen on first launch:** Forcing complex OAuth/IMAP setup before the user can see or interact with the app.

---

## 3. Constraints

- **Platform & Lifecycle:** Windows desktop primary target (`AppUserModelID = com.meridian.desktop` for native toast notifications); cross-platform capable. Single-instance lock enforced. Closing the main window minimizes to the Windows system tray by default (configurable in Settings; tray menu offers Open, Sync Now, New Email, New Event, Quit) so background sync and meeting reminders continue running. Builds as a runnable Electron desktop app plus ready-to-run `electron-builder` Windows NSIS/unpacked config (hosted auto-updater out of scope for v1). *(Engineering call)*
- **Security:** Electron renderer runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. All main-process capabilities are exposed through a strictly typed preload IPC API.
- **HTML Sanitization:** Email HTML is sanitized (DOMPurify) and rendered inside a sandboxed container with strict CSP; remote images are stripped/rewritten until the user explicitly permits them.
- **Local-First, Bounded Sync & Offline Queue:** Reading, searching, composing local drafts, and viewing/creating/editing mail & calendar items work offline. Initial mailbox sync is bounded to the **latest 200 messages per folder (or last 60 days, configurable)** with an on-demand "Load older messages" action so 50k+ mailboxes stay fast and respect provider rate limits. Attachments download lazily on click (inline `cid:` images fetched and cached on message open). Outbound mail/calendar mutations persist in an `outbox_mutations` queue with retry/backoff; on remote ETag conflict, **server-wins** with a non-destructive conflict notice/copy so local edits are never silently lost. Remote server-side Drafts sync is deferred to v2 (drafts persist locally in SQLite until sent). *(Engineering call)*

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **Approach A — Electron + React/TypeScript + Local SQLite + Universal Sync Engine *(Selected)*** | Electron desktop app with Node main process handling SQLite + FTS5, `safeStorage` credential encryption, `imapflow`/`mailparser`/`nodemailer` (IMAP/SMTP), `tsdav`/`ical.js` (CalDAV), Google & Microsoft OAuth 2.0 PKCE adapters, plus a built-in Demo Workspace. | Higher baseline RAM (~120–180 MB) and larger binary than Rust/Tauri, *but* Node's battle-tested MIME, IMAP, SMTP, and CalDAV libraries deliver reliable real-world sync and fast iteration without fighting immature crates or native compile bottlenecks. |
| **Approach B — Tauri v2 (Rust) + React/TypeScript + SQLite** | Rust backend (`async-imap`, `lettre`, `rusqlite`) with Windows WebView2 frontend. | Small installer (~15 MB) and low RAM (~40–60 MB), *but* thin Rust ecosystem for CalDAV/RRULE recurrence and quirky real-world MIME/IMAP servers, plus slower build/debug cycles. |
| **Approach C — Electron + Google & Microsoft OAuth APIs Only** | Skip IMAP/SMTP/CalDAV and only integrate Gmail, Google Calendar, and Microsoft Graph REST APIs. | Clean REST models, *but* excludes iCloud, Fastmail, Proton Bridge, and custom domains, and blocks anyone without Google Cloud / Azure OAuth app setup. |

**Decision:** User selected **Approach A** for universal provider support, mature protocol handling, and fast offline-first UX.

---

## 5. Product & UX Design ("Better than Outlook")

### 5.1 Workspace Layout
A clean, frameless-style desktop window with a custom titlebar/search header and **4 structured zones**:

1. **Far-Left Activity Rail (56px):**
   - Primary views: **Mail** (`Ctrl+1`), **Calendar** (`Ctrl+2`), **Split Mail + Calendar** (`Ctrl+3`), **Senders Directory** (read-only derived view over seen senders/recipients: history, quick email/schedule, and remote-image trust toggle — *(Engineering call)*), **Accounts & Sync**, **Settings** (`Ctrl+,`).
   - Bottom controls: Sync status spinner/trigger, Theme toggle (Dark/Light), Quick Compose (`C`).
2. **Account & Folder / Calendar Sidebar (240px, collapsible):**
   - **In Mail mode:**
     - **Unified Smart Views:** Unified Inbox (with unread badge), Pinned, Snoozed, Sent, Drafts, Archive, Trash.
     - **Accounts Section:** Color-coded account pills (e.g., Indigo = Work, Emerald = Personal, Amber = Studio) with 1-click toggle to filter or expand that account's native folders.
   - **In Calendar mode:**
     - Mini month navigator.
     - **Calendars Checklist:** Grouped by account with color swatches to toggle calendar visibility on/off in the unified grid.
     - Quick **"+ Import .ics"** and **"+ New Event"** actions.
3. **Primary Content Stage (Fluid):**
   - **Mail View:** Split into **Thread List** (search bar, Focused/All/Unread/Has-Attachments filter chips, account color dots, snippet, pin/snooze/archive hover actions) + **Thread Reading Pane** (collapsible conversation messages, sender avatar, account badge, remote-image privacy shield banner, inline `.ics` RSVP card, attachment list, quick reply bar, and **"Schedule from Email"** button).
   - **Calendar View:** **Day / Work Week / Week / Month / Agenda** views with all enabled calendars overlaid in color-coded blocks, current-time indicator line, **conflict warning badges** whenever two events across any accounts overlap, click-slot to create event, click-event for detail popover/editor, and drag/reschedule controls.
   - **Split View (`Ctrl+3`):** Unified Inbox + Thread Reader on the left, live Day/Week Calendar timeline on the right—no context switching.
4. **Right Collapsible "Today & Agenda" Rail (280px, available in Mail mode):**
   - Shows today's upcoming events across all accounts, highlights next meeting countdown and any schedule conflicts, lets the user add an event or jump straight to Calendar.

### 5.2 Key Features & Flows
- **Unified Instant Search (`/` or `Ctrl+F`):** Searches emails (subject, sender, recipients, body) *and* calendar events (title, location, attendees, description) simultaneously via SQLite FTS5 with instant grouped results and account/date filters.
- **Command Palette (`Ctrl+K`):** Jump to any view/account, compose email, create event, toggle dark/light theme, trigger manual sync, or run actions on the active thread (Archive, Snooze until tomorrow, Pin, Turn into Event).
- **Keyboard Triage (Mail):** `J`/`K` next/prev thread, `E` archive, `S` star/pin, `H` snooze (picker: Later Today / Tomorrow / Next Week / Custom), `R` reply, `A` reply all, `F` forward, `U` mark unread, `#` delete, `C` compose, `G M` mail, `G C` calendar.
- **Snooze Engine:** Local snooze timestamp hides a thread from Unified Inbox until `snoozed_until` passes, then automatically surfaces it back to the top of Inbox with an unread highlight (works across all providers, even IMAP servers without native snooze).
- **Composer Modal / Drawer:** Pick **"From" account** (automatically defaults to the account that received the thread on reply), To/CC/BCC chips with recipient autocomplete, rich text formatting toolbar (bold, italic, lists, links), file attachment picker, draft autosave, and Send (via SMTP, Gmail API, Microsoft Graph, or local demo outbox).
- **Focused vs. Other Filter *(Engineering call)*:** Uses provider classification when available (Microsoft Graph `inferenceClassification`, Gmail `CATEGORY_PERSONAL`), and falls back on IMAP/Demo to a local bulk-mail heuristic (`List-Unsubscribe`, `Precedence: bulk`, `Auto-Submitted` headers) stored as `is_focused` on each message.
- **Inline `.ics` RSVP *(Engineering call)*:** Accepting, Tentatively Accepting, or Declining an invite updates local message RSVP state, upserts/reconciles the matching event by `remote_uid` into that account's primary calendar, and notifies the organizer via Google/Microsoft native RSVP APIs (for OAuth accounts) or RFC 5546 iTIP `METHOD:REPLY` via SMTP (for IMAP/SMTP accounts).
- **Event Editor Modal:** Pick target **Account + Calendar**, title, date/time, all-day toggle, recurrence selector (`None`, `Daily`, `Weekly`, `Monthly`, `Yearly` — v1 edits/deletes apply to the whole series; single-occurrence `EXDATE`/`RECURRENCE-ID` exceptions deferred to v2 *(Engineering call)*), location/meeting URL (clickable join button), attendees list, description, reminder offset, and optional back-link to source email.
- **Account Onboarding Wizard (Accounts & Sync view):**
  - **Quick Connect IMAP/SMTP and/or CalDAV / `.ics` Feed:** Choose Mail + Calendar, Mail-Only, or Calendar-Only. Preset templates for Gmail (App Password), Outlook/Office365, iCloud, Fastmail, Nextcloud, and Custom Server—auto-filling host/port/TLS defaults, optional separate CalDAV credentials, and "Test Connection" feedback before saving.
  - **Connect Google (OAuth 2.0 PKCE):** Enter Google OAuth Client ID + Client Secret once in Settings (encrypted via `safeStorage`; includes guided setup checklist & note on Google Testing-mode 7-day refresh expiry) → click "Sign in with Google" → system browser loopback auth → syncs Gmail + Google Calendar.
  - **Connect Microsoft (OAuth 2.0 PKCE):** Enter Azure AD Client ID + Tenant/Authority (`common` default, or `consumers`/`organizations`/custom Tenant ID) once in Settings → click "Sign in with Microsoft" → system browser loopback auth → syncs Outlook Mail + Calendar via Microsoft Graph.
  - **Demo Workspace Manager:** Reset demo data or remove demo accounts cleanly once real accounts are connected.

---

## 6. Technical Architecture

### 6.1 Process & Directory Structure
- **Electron Main Process (`src/main/`):**
  - Window lifecycle, native tray/menu/shortcuts, OS notifications for upcoming reminders and new mail.
  - `db/`: SQLite database connection, migrations, FTS5 indexes, typed repository modules (`accountsRepo`, `messagesRepo`, `calendarsRepo`, `eventsRepo`, `settingsRepo`).
  - `security/credentialStore.ts`: Wraps Electron `safeStorage` (Windows DPAPI) with base64-encoded encrypted blobs stored in SQLite/appData; refuses plaintext fallback unless explicitly flagged in headless test mode.
  - `providers/`:
    - `types.ts`: Common `MailProvider` & `CalendarProvider` interfaces.
    - `demoProvider.ts`: Deterministic rich multi-account seed & local persistence.
    - `imapSmtpProvider.ts`: `imapflow` + `mailparser` + `nodemailer`.
    - `calDavProvider.ts`: `tsdav` + `ical.js` (including RRULE expansion for visible date ranges and `.ics` import/export).
    - `googleProvider.ts`: OAuth 2.0 PKCE loopback server + Gmail REST API + Google Calendar REST API.
    - `microsoftProvider.ts`: OAuth 2.0 PKCE loopback server + Microsoft Graph Mail & Calendar APIs.
  - `sync/syncManager.ts`: Per-account sync scheduler (configurable interval + manual sync + backoff on failure), emits live sync status events to renderer over IPC, wakes snoozed emails, fires calendar reminder notifications.
  - `ipc/`: Strictly typed IPC handlers registered via `ipcMain.handle`.
- **Preload Script (`src/preload/index.ts`):**
  - Exposes `window.meridian` API via `contextBridge.exposeInMainWorld` with explicit channel allow-list and TypeScript contract shared with renderer (`src/shared/ipc.ts`).
- **Renderer (`src/renderer/`):**
  - React + TypeScript + Vite + Tailwind CSS + Lucide icons.
  - State management (Zustand or React Context + clean hooks) synchronized with main-process push events (`sync:status`, `mail:updated`, `calendar:updated`).
  - Feature modules: `shell/`, `mail/`, `calendar/`, `composer/`, `search/`, `accounts/`, `settings/`, `command-palette/`.

### 6.2 Core SQLite Data Model
- `accounts`: `id`, `name`, `email`, `provider_type` (`demo` | `imap_smtp` | `caldav_only` | `ics_feed` | `google_oauth` | `microsoft_oauth`), `capabilities_json` (`{ mail: boolean, calendar: boolean }`), `color`, `avatar_initials`, `config_json` (non-secret host/port/caldav_url/ics_url/oauth_meta), `credential_ref` (encrypted JSON bundle holding `imapPassword`, `smtpPassword`, `caldavPassword`, `oauthTokens`), `sync_enabled`, `last_synced_at`, `last_error`, `created_at`.
- `folders`: `id`, `account_id`, `remote_id`, `name`, `role` (`inbox` | `sent` | `drafts` | `archive` | `trash` | `spam` | `custom`), `unread_count`, `total_count`, `sync_cursor`.
- `messages`: `id`, `account_id`, `folder_id`, `remote_uid`, `message_id_header`, `thread_id`, `subject`, `from_name`, `from_email`, `to_json`, `cc_json`, `bcc_json`, `snippet`, `body_text`, `body_html`, `date`, `is_read`, `is_starred`, `is_pinned`, `is_focused`, `is_archived`, `is_trashed`, `is_draft`, `snoozed_until`, `has_attachments`, `ics_payload`, `ics_rsvp_status`, `created_at`.
- `messages_fts`: FTS5 virtual table indexing `subject`, `from_name`, `from_email`, `to_json`, `body_text` with sync triggers.
- `attachments`: `id`, `message_id`, `filename`, `mime_type`, `size_bytes`, `local_path`, `content_id`, `is_downloaded`.
- `calendars`: `id`, `account_id`, `remote_id`, `name`, `color`, `is_visible`, `is_primary`, `read_only`, `ctag`.
- `events`: `id`, `account_id`, `calendar_id`, `remote_uid`, `etag`, `title`, `description`, `location`, `meeting_url`, `start_at`, `end_at`, `is_all_day`, `timezone`, `rrule`, `status` (`confirmed` | `tentative` | `cancelled`), `rsvp_status` (`accepted` | `tentative` | `declined` | `needs_action`), `attendees_json`, `reminder_minutes`, `source_message_id`, `updated_at`.
- `events_fts`: FTS5 virtual table indexing `title`, `location`, `description`, `attendees_json`.
- `outbox_mutations`: `id`, `account_id`, `entity_type` (`mail` | `event` | `rsvp`), `action`, `payload_json`, `attempts`, `last_error`, `next_retry_at`, `created_at`.
- `trusted_senders`: `email` (primary key), `created_at` (for remote-image privacy allowlist).
- `settings`: `key`, `value_json` (theme, sync interval, sync window days/count, close-to-tray, density, tracker blocking default, Google OAuth Client ID + encrypted Client Secret ref, Microsoft OAuth Client ID + Tenant/Authority).

### 6.3 Calendar Conflict Detection & Recurrence
- When rendering a visible date range `[rangeStart, rangeEnd]`, the calendar service expands recurring events (`rrule`) into concrete occurrences within the window using `ical.js` / `rrule`.
- A pure, unit-tested **conflict detector** sweeps all visible non-cancelled, non-all-day occurrences across *all* accounts and flags any pair where `a.start < b.end && b.start < a.end`, attaching conflict metadata (`conflictCount`, `conflictingEventIds`) for visual indicators in Calendar and the Mail Agenda rail.

---

## 7. What's Left to the Builder

The following low-level decisions are intentionally left to the implementation plan and builder:
- Exact Electron / Vite / React / Tailwind minor package versions and build configuration (`electron-vite` vs. Vite + `tsup`/`esbuild` for main/preload).
- Exact SQLite binding choice based on Electron's bundled Node ABI (`node:sqlite` built-in vs. `better-sqlite3` vs. `sql.js`), provided FTS5 full-text search and ACID local persistence work cleanly on Windows without broken native builds.
- Exact visual tokens (spacing scale, typography pairing, dark/light palette values) consistent with a refined, modern desktop aesthetic.
- Exact demo workspace copy (accounts, sample threads, `.ics` invite payloads, overlapping meetings).
- Unit and integration test suite structure (Vitest for DB/FTS5, conflict detection, RRULE expansion, sanitization, and provider adapters + smoke verification of the built Electron app).
