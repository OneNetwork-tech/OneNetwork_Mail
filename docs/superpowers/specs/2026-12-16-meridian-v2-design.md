# Meridian v2 — Full-Stack Upgrade Design

**Date:** 2026-12-16
**Status:** Approved
**Base:** `main` (`a1051e9`) → Branch `feat/meridian-v2`

## Scope (All 3 Tracks Approved by User)
1. **Core Mail, Calendar & Sync:**
   - Real binary attachment downloads per provider (IMAP/Gmail/Graph) + `shell.openPath` / `shell.showItemInFolder` + inline `cid:` data-URI image rendering.
   - Live IMAP IDLE listener + Gmail `historyId` / Microsoft Graph `deltaLink` incremental sync cursors.
   - Built-in sanitized `contentEditable` WYSIWYG composer + Senders autocomplete chips + periodic draft autosave + clickable draft resume from Drafts folder.
   - 10-second **Undo Send** grace window + **Send Later** scheduled send queue (`scheduled_sends` SQLite table processed by `SyncManager`).
   - Single-occurrence recurring event exceptions (`exdates_json`, `parent_event_id`, `recurrence_id`) with *"This event only"* vs *"All events"* UI.
2. **Power Workflows ("10x Better than Outlook"):**
   - Drag-to-reschedule & bottom-handle duration resize on `TimeGrid`, plus drag any email thread onto a time slot in Split View (`Ctrl+3`) to time-block it.
   - Cross-account **"Copy My Free Slots"** availability finder sweeping all visible calendars.
   - 1-click **Unsubscribe** (RFC 8058 `List-Unsubscribe-Post` / safe URL fallback) + local **Inbox Rules** engine (`mail_rules` table evaluated on sync and on demand).
   - **Meeting Prep** panel pulling recent attendee emails + **AI Assistant** (works offline immediately via local extractive summaries/reply drafts/meeting briefs, and uses Gemini or OpenAI-compatible API when an encrypted BYO API key is configured in Settings).
3. **Native Windows Polish & Deferred v1 Review Hardening:**
   - Custom generated `build/icon.ico` + `build/icon.png` wired into `BrowserWindow`, `Tray`, and `electron-builder.yml`.
   - Frameless desktop window (`frame: false`) with native min/max/close IPC controls integrated cleanly into `TopBar`.
   - `"Start with Windows"` (`app.setLoginItemSettings`) toggle in Settings.
   - Deferred v1 minors fixed: strip `credentialRef` from `listAccounts()` IPC responses, deny `will-navigate`, clean `syncManager.stop()`/`db.close()` on exit, *"Load older messages"* UI trigger + `loadOlderMail` metadata parity, custom free-text Microsoft Tenant ID, exact calendar month stepping, today-only overlap badge in `TopBar`, hide sidebar toggle in Split view, FTS5 literal `"near"` / mixed-punctuation fix, and `*.tsbuildinfo` in `.gitignore`.
