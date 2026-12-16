# Meridian Unified Email & Calendar Desktop App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **Meridian**, a fast, local-first Windows Electron desktop app that unifies multiple email accounts and calendars (IMAP/SMTP, CalDAV, `.ics` feeds, Google OAuth, Microsoft Graph OAuth, plus an instant pre-seeded Demo Workspace) in a cleaner, faster workflow than Microsoft Outlook.

**Architecture:** Electron main process owns SQLite (`node:sqlite` + FTS5) persistence, OS-encrypted credential storage (`safeStorage`), provider sync adapters, and an offline `outbox_mutations` retry queue. A sandboxed, context-isolated preload script exposes a typed `window.meridian` IPC contract to a React + TypeScript + Tailwind renderer organized into feature modules (Shell, Unified Mail, Unified Calendar, Split Workspace, Composer, Unified Search, Command Palette, Senders Directory, Accounts Onboarding, Settings).

**Tech Stack:** Electron 35+ (bundled Node 22.13+ with `node:sqlite`), Vite + `electron-vite` (or Vite + esbuild), React 19, TypeScript 5, Tailwind CSS, Zustand, Lucide icons, `dompurify`, `imapflow`, `mailparser`, `nodemailer`, `tsdav`, `ical.js`, `rrule`, Vitest + `@testing-library/react`, `electron-builder`.

**Spec:** `docs/superpowers/specs/2026-12-16-unified-mail-calendar-design.md`

## Global Constraints

- Platform: Windows primary target (`AppUserModelID = 'com.meridian.desktop'`), cross-platform compatible, single-instance lock enforced, close-to-tray enabled by default (configurable in Settings).
- Electron security: renderer MUST use `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, with strict IPC channel allow-list in preload.
- Credentials: ALL passwords, client secrets, and OAuth tokens MUST be encrypted via Electron `safeStorage` (Windows DPAPI) — never stored in plaintext (only injectable cipher adapter allowed in headless unit tests).
- HTML email rendering: MUST sanitize via DOMPurify and block remote images/tracking pixels by default until explicitly loaded or sender is in `trusted_senders`.
- Local-first & bounded sync: initial sync bounded to latest 200 messages/folder or 60 days (configurable) with on-demand `loadOlder`; attachments download lazily on click; offline mutations persist in `outbox_mutations` with retry/backoff; ETag conflicts resolve server-wins with non-destructive notice; local drafts remain local until sent.
- Recurrence v1: whole-series edit/delete (`rrule`), expanded dynamically over visible `[rangeStart, rangeEnd]`.
- Instant usability: launches pre-seeded with 3 editable/removable Demo Workspace accounts (Work Indigo, Personal Emerald, Studio Amber) so all mail, threading, `.ics` RSVP, calendar overlay, conflict detection, and search features work immediately.

## Review Focus

1. **FTS5 syntax crash on raw user search queries** (`re: invoice (2026) "urgent`, `user@domain.com`, empty/symbol-only queries) — must sanitize/quote search terms cleanly and return matches without throwing SQLite errors. *(Pinned in Task 2)*
2. **HTML email XSS & remote tracker leaks** (`<script>`, `onerror`, remote `<img src>`, and inline CSS `background-image: url(https://...)`) — must strip active scripts/handlers and block all remote URL fetches until trusted/loaded. *(Pinned in Task 3)*
3. **Malformed `.ics` or adversarial/unbounded `RRULE` freezing calendar rendering** (invalid strings or `FREQ=MINUTELY` without `UNTIL`) — must clamp expansion to the requested window with a hard occurrence cap and skip malformed payloads safely. *(Pinned in Task 3)*
4. **OAuth loopback CSRF, port leak, or expired 7-day Google Testing refresh token** — must reject mismatched `state`, always close the ephemeral loopback server on success/error/timeout, and surface a clean `reauth_required` account state on `invalid_grant` without halting other accounts' sync. *(Pinned in Task 5)*
5. **Single-key triage shortcuts firing while typing inside inputs, textareas, or modals** (`E`, `#`, `J`, `C` while composing or searching) — must ignore single-key shortcuts whenever focus is in an editable element or modal input. *(Pinned in Task 8)*

---

## File Structure Map

```text
package.json
tsconfig.json
electron.vite.config.ts
vitest.config.ts
electron-builder.yml
src/
  shared/
    types.ts                # Core domain types (Account, Folder, Message, Thread, Calendar, Event, Settings, etc.)
    ipc.ts                  # Typed IPC channel constants, MeridianApi interface, event payload contracts
    presets.ts              # Provider presets (Gmail, Outlook, iCloud, Fastmail, Nextcloud, Custom)
  main/
    index.ts                # Electron app lifecycle, single-instance lock, AUMID, BrowserWindow creation
    tray.ts                 # Windows system tray icon, menu, close-to-tray handling
    security/
      credentialStore.ts    # safeStorage wrapper + injectable cipher for tests
    db/
      database.ts           # node:sqlite connection (WAL, FK), transaction helper
      migrations.ts         # Schema + FTS5 tables & triggers
      accountsRepo.ts       # Accounts + folders CRUD
      messagesRepo.ts       # Messages, threads, FTS5 search, snooze, trusted senders, derived senders
      calendarsRepo.ts      # Calendars, events, FTS5 search, UID upsert
      outboxRepo.ts         # Offline outbox_mutations queue + backoff
      settingsRepo.ts       # Key-value settings + OAuth client config
    domain/
      sanitizer.ts          # DOMPurify HTML sanitization + remote image/CSS tracker blocking
      focusedClassifier.ts  # Provider signal + bulk header Focused/Other classification
      recurrence.ts         # RRULE expansion clamped to visible window
      conflictDetector.ts   # Cross-account sweep-line calendar overlap detection
      icsService.ts         # .ics parse/export + RFC 5546 iTIP METHOD:REPLY generation
    providers/
      types.ts              # MailProvider, CalendarProvider, SyncContext interfaces
      demoProvider.ts       # Deterministic 3-account Demo Workspace seeder + local mutations
      oauthLoopback.ts      # PKCE + ephemeral 127.0.0.1 callback server
      imapSmtpProvider.ts   # imapflow + mailparser + nodemailer adapter
      calDavProvider.ts     # tsdav + .ics HTTP feed adapter
      googleProvider.ts     # Google OAuth + Gmail REST + Google Calendar REST
      microsoftProvider.ts  # Microsoft OAuth + Graph Mail + Graph Calendar
    sync/
      syncManager.ts        # Scheduler, outbox processor, snooze waker, reminder notifier
    ipc/
      handlers.ts           # All ipcMain.handle registrations
  preload/
    index.ts                # contextBridge.exposeInMainWorld('meridian', ...)
  renderer/
    index.html
    main.tsx
    App.tsx
    styles/globals.css
    store/appStore.ts       # Zustand global state synced with IPC events
    hooks/useKeyboardShortcuts.ts
    components/
      shell/
        ActivityRail.tsx
        TopBar.tsx
        Sidebar.tsx
        AgendaRail.tsx
        SplitWorkspace.tsx
      mail/
        ThreadList.tsx
        ThreadReader.tsx
        SnoozePopover.tsx
      calendar/
        CalendarView.tsx
        CalendarSidebar.tsx
        TimeGrid.tsx
        EventEditorModal.tsx
      composer/
        MailComposerModal.tsx
      search/
        UnifiedSearchModal.tsx
      command-palette/
        CommandPalette.tsx
      senders/
        SendersDirectoryView.tsx
      accounts/
        AccountsView.tsx
      settings/
        SettingsView.tsx
tests/
  shared/ipc.test.ts
  main/credentialStore.test.ts
  main/database.test.ts
  main/sanitizer.test.ts
  main/focusedClassifier.test.ts
  main/calendarDomain.test.ts
  main/icsService.test.ts
  main/syncManager.test.ts
  main/providers.test.ts
  renderer/mail.test.tsx
  renderer/calendar.test.tsx
  renderer/workspace.test.tsx
```

---

### Task 1: Project Scaffolding, Shared Contracts & Electron Main/Preload Shell

**Files:**
- Create: `package.json`, `tsconfig.json`, `electron.vite.config.ts`, `vitest.config.ts`, `electron-builder.yml`, `.gitignore`
- Create: `src/shared/types.ts`, `src/shared/ipc.ts`, `src/shared/presets.ts`
- Create: `src/main/index.ts`, `src/main/tray.ts`, `src/preload/index.ts`
- Create: `src/renderer/index.html`, `src/renderer/main.tsx`, `src/renderer/App.tsx`, `src/renderer/styles/globals.css`
- Test: `tests/shared/ipc.test.ts`

**Interfaces:**
- Consumes: none (foundation task)
- Produces:
  - `src/shared/types.ts`: `ProviderType`, `AccountCapabilities`, `Account`, `AccountSecretBundle`, `Folder`, `FolderRole`, `Message`, `ThreadSummary`, `Attachment`, `Calendar`, `CalendarEvent`, `ExpandedEventOccurrence`, `EventAttendee`, `OutboxMutation`, `SenderSummary`, `AppSettings`, `SyncStatusEvent`, `UnifiedSearchResults`
  - `src/shared/ipc.ts`: `IPC_CHANNELS` (frozen allow-list), `IPC_EVENTS`, `MeridianApi`
  - `src/shared/presets.ts`: `PROVIDER_PRESETS` (`gmail`, `outlook`, `icloud`, `fastmail`, `nextcloud`, `custom`)
  - `src/main/tray.ts`: `createAppTray(options: TrayOptions): Tray`

- [ ] **Step 1: Initialize git repository and scaffold `package.json`, TypeScript, Electron-Vite, Vitest, Tailwind, and `electron-builder.yml`**

Initialize git (`git init`), create `.gitignore` (ignoring `node_modules`, `out`, `dist`, `release`, `*.sqlite*`), and install dependencies:
- Runtime: `react`, `react-dom`, `zustand`, `lucide-react`, `dompurify`, `imapflow`, `mailparser`, `nodemailer`, `tsdav`, `ical.js`, `rrule`
- Dev: `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `electron-builder`, `@types/react`, `@types/react-dom`, `@types/nodemailer`, `@types/dompurify`, `@types/mailparser`
- Scripts: `dev`, `build`, `preview`, `typecheck`, `test`, `package:dir`, `package:win`.
- `electron-builder.yml`: `appId: com.meridian.desktop`, `productName: Meridian`, Windows `nsis` + `dir` targets.

- [ ] **Step 2: Write the failing test in `tests/shared/ipc.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { IPC_CHANNELS, IPC_EVENTS } from '../../src/shared/ipc';
import { PROVIDER_PRESETS } from '../../src/shared/presets';

describe('shared contracts and runtime', () => {
  it('exposes unique IPC channel names and required presets', () => {
    const channels = Object.values(IPC_CHANNELS);
    expect(new Set(channels).size).toBe(channels.length);
    expect(channels.length).toBeGreaterThan(20);
    expect(Object.values(IPC_EVENTS)).toContain('sync:status');
    expect(PROVIDER_PRESETS.gmail.imap.host).toBe('imap.gmail.com');
    expect(PROVIDER_PRESETS.icloud.caldavUrl).toContain('caldav.icloud.com');
  });

  it('supports node:sqlite with FTS5 enabled in this runtime', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE VIRTUAL TABLE docs USING fts5(title, body)');
    db.prepare('INSERT INTO docs (title, body) VALUES (?, ?)').run('Meridian', 'Unified inbox');
    const row = db.prepare("SELECT title FROM docs WHERE docs MATCH 'Unified'").get() as { title: string };
    expect(row.title).toBe('Meridian');
    db.close();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/shared/ipc.test.ts`
Expected: FAIL because `src/shared/ipc.ts` and `src/shared/presets.ts` do not exist yet.

- [ ] **Step 4: Implement `src/shared/types.ts`, `src/shared/ipc.ts`, `src/shared/presets.ts`, `src/main/index.ts`, `src/main/tray.ts`, `src/preload/index.ts`, and minimal renderer entry**

- `src/shared/types.ts`: Define all domain interfaces matching Section 6.2 of the spec.
- `src/shared/ipc.ts`: Define `IPC_CHANNELS` (accounts, mail, calendar, search, senders, settings, sync, attachments, ics, oauth), `IPC_EVENTS` (`sync:status`, `sync:conflict`, `mail:updated`, `calendar:updated`, `tray:action`), and `MeridianApi`.
- `src/main/index.ts`: Enforce `app.requestSingleInstanceLock()`, set `app.setAppUserModelId('com.meridian.desktop')`, create `BrowserWindow` with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, wire close-to-tray behavior via settings.
- `src/main/tray.ts`: Create Windows tray with menu items: Open Meridian, Sync Now, New Email, New Event, Quit.
- `src/preload/index.ts`: Expose strictly typed `window.meridian` via `contextBridge.exposeInMainWorld`, forwarding only channels in `IPC_CHANNELS` and listeners in `IPC_EVENTS`.

- [ ] **Step 5: Run tests and typecheck to verify Task 1 passes**

Run: `npx vitest run tests/shared/ipc.test.ts` and `npm run typecheck`
Expected: PASS (2 tests green, 0 TS errors).

- [ ] **Step 6: Commit**

```bash
git add .
git commit -m "feat: scaffold Electron shell, shared IPC contracts, and presets"
```

---

### Task 2: Encrypted Credential Store & SQLite + FTS5 Database Layer

**Files:**
- Create: `src/main/security/credentialStore.ts`
- Create: `src/main/db/database.ts`, `src/main/db/migrations.ts`
- Create: `src/main/db/accountsRepo.ts`, `src/main/db/messagesRepo.ts`, `src/main/db/calendarsRepo.ts`, `src/main/db/outboxRepo.ts`, `src/main/db/settingsRepo.ts`
- Test: `tests/main/credentialStore.test.ts`, `tests/main/database.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts`
- Produces:
  - `CredentialStore`: `encryptBundle(bundle: AccountSecretBundle): string`, `decryptBundle(cipherBase64: string): AccountSecretBundle`, `encryptString(value: string): string`, `decryptString(cipherBase64: string): string`
  - `AppDatabase`: `openDatabase(dbPath: string): DatabaseSync`, `runMigrations(db: DatabaseSync): void`, `sanitizeFtsQuery(raw: string): string`
  - `AccountsRepo`: `listAccounts()`, `getAccount(id)`, `upsertAccount(input)`, `deleteAccount(id)`, `updateSyncStatus(id, status)`, `listFolders(accountId?)`, `upsertFolder(folder)`
  - `MessagesRepo`: `listThreads(filter)`, `getThreadMessages(threadId)`, `upsertMessage(msg)`, `updateMessageFlags(id, patch)`, `snoozeThread(threadId, untilIso | null)`, `wakeDueSnoozes(nowIso)`, `searchMessages(query, filters)`, `listDerivedSenders(query?)`, `isSenderTrusted(email)`, `setSenderTrusted(email, trusted)`, `saveDraft(draft)`, `listAttachments(messageId)`
  - `CalendarsRepo`: `listCalendars(accountId?)`, `upsertCalendar(cal)`, `setCalendarVisibility(id, visible)`, `listEventsInWindow(startIso, endIso, accountIds?)`, `upsertEvent(event)`, `upsertEventByRemoteUid(accountId, calendarId, remoteUid, data)`, `deleteEvent(id)`, `searchEvents(query, filters)`
  - `OutboxRepo`: `enqueue(mutation)`, `listDue(nowIso)`, `markSucceeded(id)`, `markFailed(id, error, nextRetryIso)`
  - `SettingsRepo`: `getSettings(): AppSettings`, `updateSettings(patch: Partial<AppSettings>): AppSettings`

- [ ] **Step 1: Write failing tests in `tests/main/credentialStore.test.ts` and `tests/main/database.test.ts`**

Pin:
- `CredentialStore` encrypts `AccountSecretBundle` so raw output never contains plaintext passwords/tokens, round-trips cleanly, and throws if `isEncryptionAvailable()` is false in production mode.
- `runMigrations` creates all tables + `messages_fts` & `events_fts` triggers cleanly and is idempotent.
- **Review Focus #1:** `sanitizeFtsQuery` + `searchMessages` / `searchEvents` safely match queries containing punctuation/operators like `re: invoice (2026) "urgent`, `alice@acme.com`, and `---` without throwing SQLite FTS5 syntax errors.
- `snoozeThread` hides a thread from Unified Inbox until `wakeDueSnoozes(nowIso)` restores it as unread.
- `listDerivedSenders` aggregates message counts, last interaction date, and `isTrusted` flag across accounts.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/main/credentialStore.test.ts tests/main/database.test.ts`
Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Implement `credentialStore.ts`, `database.ts`, `migrations.ts`, and all 5 repositories**

- Use `node:sqlite` (`DatabaseSync`) with `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`.
- `sanitizeFtsQuery(raw)`: tokenize on whitespace, strip FTS5 control syntax (`"`, `*`, `^`, `(`, `)`, `:`, `-`), wrap each non-empty token in `"token"*` joined by `AND`; return `""` for empty/symbol-only inputs (returning `[]` cleanly).
- Support `accounts.capabilities_json`, `messages.is_focused`, `events.source_message_id`, `outbox_mutations`, `trusted_senders`, and `settings`.

- [ ] **Step 4: Run tests to verify Task 2 passes**

Run: `npx vitest run tests/main/credentialStore.test.ts tests/main/database.test.ts`
Expected: PASS (all encryption, migration, FTS5 edge-case, snooze, and sender aggregation assertions green).

- [ ] **Step 5: Commit**

```bash
git add src/main/security src/main/db tests/main/credentialStore.test.ts tests/main/database.test.ts
git commit -m "feat: add encrypted credential store and SQLite FTS5 repositories"
```

---

### Task 3: Pure Domain Engines — Sanitizer, Focused Classifier, Recurrence, Conflict Detector & ICS/iTIP

**Files:**
- Create: `src/main/domain/sanitizer.ts`
- Create: `src/main/domain/focusedClassifier.ts`
- Create: `src/main/domain/recurrence.ts`
- Create: `src/main/domain/conflictDetector.ts`
- Create: `src/main/domain/icsService.ts`
- Test: `tests/main/sanitizer.test.ts`, `tests/main/focusedClassifier.test.ts`, `tests/main/calendarDomain.test.ts`, `tests/main/icsService.test.ts`

**Interfaces:**
- Consumes: `src/shared/types.ts`
- Produces:
  - `sanitizeEmailHtml(html: string, options: { allowRemoteImages: boolean }): { html: string; blockedRemoteCount: number }`
  - `classifyFocused(input: { providerSignal?: 'focused' | 'other'; headers?: Record<string, string>; fromEmail: string }): boolean`
  - `expandEventsInRange(events: CalendarEvent[], rangeStartIso: string, rangeEndIso: string, maxOccurrencesPerEvent?: number): ExpandedEventOccurrence[]`
  - `detectConflicts(occurrences: ExpandedEventOccurrence[]): ExpandedEventOccurrence[]`
  - `parseIcsEvents(icsText: string): ParsedIcsEvent[]`, `buildItipReplyIcs(input: ItipReplyInput): string`, `exportEventsToIcs(events: CalendarEvent[]): string`

- [ ] **Step 1: Write failing tests for all 5 domain engines**

Pin:
- **Review Focus #2 (`sanitizer.test.ts`):** strips `<script>`, `onerror="..."`, `javascript:` URLs; blocks `<img src="https://tracker.com/p.gif">` and inline CSS `background-image: url(https://tracker.com/bg.png)` when `allowRemoteImages: false`, reporting `blockedRemoteCount >= 2`; preserves `cid:` and `data:image/png` images; restores remote URLs when `allowRemoteImages: true`.
- `focusedClassifier.test.ts`: respects provider `'focused'`/`'other'` override first; falls back to `false` when `List-Unsubscribe`, `Precedence: bulk`, or `Auto-Submitted: auto-generated` is present; defaults to `true` for normal human emails.
- **Review Focus #3 (`calendarDomain.test.ts`):** expands `FREQ=WEEKLY;BYDAY=MO,WE` inside a 14-day window; clamps adversarial `FREQ=MINUTELY` without `UNTIL` to `maxOccurrencesPerEvent` (default 200) without hanging; degrades safely on garbage `rrule: 'NOT_A_RULE'`; `detectConflicts` flags cross-account overlapping timed events (including 3-way overlaps) while ignoring `status === 'cancelled'` and `isAllDay === true`.
- `icsService.test.ts`: parses a VEVENT invite (UID, SEQUENCE, SUMMARY, DTSTART, DTEND, ORGANIZER, ATTENDEE, RRULE); ignores malformed/non-ICS text safely; generates valid RFC 5546 `METHOD:REPLY` with `PARTSTAT=ACCEPTED|TENTATIVE|DECLINED` matching organizer & UID; exports events back to parseable `.ics`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/main/sanitizer.test.ts tests/main/focusedClassifier.test.ts tests/main/calendarDomain.test.ts tests/main/icsService.test.ts`
Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Implement all 5 pure domain modules**

- `sanitizer.ts`: sanitize HTML cleanly in Node/Electron (DOMPurify with jsdom or strict AST/HTML sanitizer + regex pass for inline CSS `url(http...)` stripping when `allowRemoteImages === false`).
- `recurrence.ts`: use `rrule` (`rrulestr`) bounded via `.between(rangeStart, rangeEnd, true)` with hard slice cap `maxOccurrencesPerEvent = 200` and try/catch fallback to single occurrence.
- `conflictDetector.ts`: sort timed non-cancelled occurrences by `startMs`, compare overlapping pairs (`a.startMs < b.endMs && b.startMs < a.endMs`), populate `conflictCount` and `conflictingEventIds`.
- `icsService.ts`: use `ical.js` for robust VCALENDAR/VEVENT parsing and RFC 5546 iTIP reply formatting.

- [ ] **Step 4: Run tests to verify Task 3 passes**

Run: `npx vitest run tests/main/sanitizer.test.ts tests/main/focusedClassifier.test.ts tests/main/calendarDomain.test.ts tests/main/icsService.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/domain tests/main/sanitizer.test.ts tests/main/focusedClassifier.test.ts tests/main/calendarDomain.test.ts tests/main/icsService.test.ts
git commit -m "feat: add email sanitizer, focused classifier, recurrence, conflict detector, and ICS/iTIP engines"
```

---

### Task 4: Demo Workspace Seeder & Sync Manager (Outbox Queue, Snooze Waker & Reminders)

**Files:**
- Create: `src/main/providers/types.ts`
- Create: `src/main/providers/demoProvider.ts`
- Create: `src/main/sync/syncManager.ts`
- Test: `tests/main/syncManager.test.ts`

**Interfaces:**
- Consumes: Task 2 repositories, Task 3 domain engines (`classifyFocused`, `expandEventsInRange`, `detectConflicts`, `parseIcsEvents`)
- Produces:
  - `src/main/providers/types.ts`: `MailProvider`, `CalendarProvider`, `ProviderRegistry`, `SendMailInput`, `EventMutationInput`, `ConnectionTestResult`
  - `seedDemoWorkspace(db, repos): void`, `resetDemoWorkspace(db, repos): void`, `removeDemoAccounts(repos): void`
  - `SyncManager`: `start()`, `stop()`, `syncAccount(accountId)`, `syncAll()`, `loadOlderMessages(accountId, folderId)`, `enqueueMutation(mutation)`, `processOutbox(nowIso?)`, `tickSnoozesAndReminders(nowIso?)`

- [ ] **Step 1: Write failing tests in `tests/main/syncManager.test.ts`**

Pin:
- `seedDemoWorkspace` populates 3 accounts (Work Indigo, Personal Emerald, Studio Amber), folders, threaded conversations, both Focused and Newsletter/Other emails, at least one email with an `.ics` meeting invite, and overlapping multi-account calendar events around today; calling `seedDemoWorkspace` twice is idempotent.
- `processOutbox` executes queued mail/event mutations through the registered provider, removes succeeded items, retries transient failures with exponential backoff, and on `EtagConflictError` applies **server-wins** (refreshes remote event) and emits a `sync:conflict` event carrying the user's local copy.
- `tickSnoozesAndReminders` wakes due snoozed threads and invokes the notifier callback exactly once per upcoming event within its `reminderMinutes` window (no duplicate alerts on subsequent ticks).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/main/syncManager.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `providers/types.ts`, `providers/demoProvider.ts`, and `sync/syncManager.ts`**

- Ensure demo dates are relative to `Date.now()` so the Today & Agenda rail, conflict badges, and upcoming meetings look realistic on any day the app is opened.
- Wire `SyncManager` with injectable clock and notification sink so tests are deterministic and Electron main passes `new Notification(...)` + `webContents.send(...)`.

- [ ] **Step 4: Run test to verify Task 4 passes**

Run: `npx vitest run tests/main/syncManager.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/providers/types.ts src/main/providers/demoProvider.ts src/main/sync/syncManager.ts tests/main/syncManager.test.ts
git commit -m "feat: add demo workspace seeder and offline-first sync manager"
```

---

### Task 5: Real Protocol Providers (IMAP/SMTP, CalDAV / `.ics`, Google & Microsoft OAuth) & IPC Handlers

**Files:**
- Create: `src/main/providers/oauthLoopback.ts`
- Create: `src/main/providers/imapSmtpProvider.ts`
- Create: `src/main/providers/calDavProvider.ts`
- Create: `src/main/providers/googleProvider.ts`
- Create: `src/main/providers/microsoftProvider.ts`
- Create: `src/main/ipc/handlers.ts`
- Modify: `src/main/index.ts` (initialize DB, CredentialStore, SyncManager, demo seed on first run, and register IPC handlers)
- Test: `tests/main/providers.test.ts`

**Interfaces:**
- Consumes: Task 2 repositories + `CredentialStore`, Task 3 `icsService` + `focusedClassifier`, Task 4 `SyncManager` + provider interfaces
- Produces:
  - `runOAuthLoopbackFlow(config: OAuthFlowConfig): Promise<OAuthTokenResponse>`
  - `ImapSmtpProvider`, `CalDavProvider`, `GoogleProvider`, `MicrosoftProvider`
  - `registerIpcHandlers(deps: IpcDependencies): void`

- [ ] **Step 1: Write failing tests in `tests/main/providers.test.ts`**

Pin:
- **Review Focus #4:** `runOAuthLoopbackFlow` generates valid PKCE `S256` challenge, rejects a callback with mismatched `state`, and closes the local `127.0.0.1` HTTP server even on error/timeout.
- **Review Focus #4:** `GoogleProvider` sends `client_secret` during desktop token exchange, and when token refresh returns `invalid_grant` (e.g., 7-day Google Testing expiry), marks account `lastError = 'REAUTH_REQUIRED'` cleanly without throwing unhandled rejections.
- `MicrosoftProvider` targets configured authority (`common`, `consumers`, `organizations`, or custom Tenant ID) and maps Graph `inferenceClassification` onto `isFocused`.
- `ImapSmtpProvider` enforces bounded initial sync (`maxMessages = 200` / `days = 60`), tracks `syncCursor` for `loadOlder`, and formats RFC 5546 iTIP `METHOD:REPLY` via SMTP on RSVP.
- `CalDavProvider` parses both CalDAV VEVENT responses and standalone read-only `.ics` HTTP feeds, throwing `EtagConflictError` on HTTP `412 Precondition Failed`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/main/providers.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement OAuth loopback, all 4 real providers, `src/main/ipc/handlers.ts`, and wire `src/main/index.ts`**

- Keep HTTP `fetch` and IMAP/SMTP/CalDAV client factories injectable so tests exercise real request/response parsing without live external credentials.
- In `src/main/ipc/handlers.ts`, register every channel in `IPC_CHANNELS`: account CRUD + test connection + OAuth sign-in, mail threads/read/flags/snooze/draft/send/rsvp/loadOlder/attachment download, calendar list/visibility/windowed expanded+conflict-annotated events/CRUD/ICS import & export, unified FTS5 search, derived senders + trust toggle, settings, and demo workspace reset/remove.

- [ ] **Step 4: Run tests and typecheck to verify Task 5 passes**

Run: `npx vitest run tests/main/providers.test.ts` and `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/providers src/main/ipc src/main/index.ts tests/main/providers.test.ts
git commit -m "feat: add IMAP/SMTP, CalDAV/ICS, Google & Microsoft OAuth providers and IPC layer"
```

---

### Task 6: Desktop UI Shell, Design System, Unified Mail View & Live Agenda Side Rail

**Files:**
- Modify: `src/renderer/styles/globals.css`, `src/renderer/App.tsx`
- Create: `src/renderer/store/appStore.ts`
- Create: `src/renderer/components/shell/ActivityRail.tsx`, `src/renderer/components/shell/TopBar.tsx`, `src/renderer/components/shell/Sidebar.tsx`, `src/renderer/components/shell/AgendaRail.tsx`
- Create: `src/renderer/components/mail/ThreadList.tsx`, `src/renderer/components/mail/ThreadReader.tsx`, `src/renderer/components/mail/SnoozePopover.tsx`
- Test: `tests/renderer/mail.test.tsx`

**Interfaces:**
- Consumes: `window.meridian` (`MeridianApi`), `src/shared/types.ts`
- Produces:
  - `useAppStore`: reactive state for accounts, folders, activeView (`mail` | `calendar` | `split` | `senders` | `accounts` | `settings`), selectedAccountIds filter, threads, activeThread, calendars, events, settings, modals (`composer`, `eventEditor`, `search`, `commandPalette`), sync status, and conflict/toast notifications.
  - Mail & Shell UI components ready to plug into Calendar & Modals.

- [ ] **Step 1: Write failing component tests in `tests/renderer/mail.test.tsx`**

Pin:
- Unified Inbox renders threads from multiple accounts with distinct account color badges and filters cleanly when toggling Focused / Unread / account pills.
- `ThreadReader` shows the remote-image privacy shield banner when `blockedRemoteCount > 0`, loads images on "Load images", and calls `window.meridian.setSenderTrusted(email, true)` on "Always trust sender".
- `ThreadReader` renders the inline `.ics` RSVP bar (Accept / Tentative / Decline) and triggers `window.meridian.rsvpInvite(...)`.
- Clicking **"Turn Email into Event"** opens the Event Editor state pre-populated with the email's subject, participants, snippet, and `sourceMessageId`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/renderer/mail.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement design tokens, Zustand store, Shell (`ActivityRail`, `TopBar`, `Sidebar`, `AgendaRail`), and Mail views (`ThreadList`, `ThreadReader`, `SnoozePopover`)**

- Craft a crisp, high-craft desktop aesthetic (clean dark slate + refined warm-light mode, generous scannable typography, clear visual hierarchy, zero Outlook ribbon clutter, subtle hover actions).
- `AgendaRail`: collapsible 280px right rail displaying today's unified schedule across all enabled calendars, live next-meeting countdown, conflict badges, and 1-click jump to Calendar or New Event.
- `ThreadReader`: renders sanitized HTML inside an isolated container, displays attachment lazy-download chips, inline `.ics` RSVP card, quick reply bar, and "Schedule from Email" button.

- [ ] **Step 4: Run tests to verify Task 6 passes**

Run: `npx vitest run tests/renderer/mail.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer tests/renderer/mail.test.tsx
git commit -m "feat: build desktop shell, unified mail workspace, and live agenda side rail"
```

---

### Task 7: Unified Calendar View, Split Mail+Calendar Mode & Composer / Event Modals

**Files:**
- Create: `src/renderer/components/calendar/CalendarView.tsx`, `src/renderer/components/calendar/CalendarSidebar.tsx`, `src/renderer/components/calendar/TimeGrid.tsx`, `src/renderer/components/calendar/EventEditorModal.tsx`
- Create: `src/renderer/components/shell/SplitWorkspace.tsx`
- Create: `src/renderer/components/composer/MailComposerModal.tsx`
- Modify: `src/renderer/App.tsx`
- Test: `tests/renderer/calendar.test.tsx`

**Interfaces:**
- Consumes: `useAppStore`, `window.meridian`
- Produces:
  - Full Calendar workspace (Day / Work Week / Week / Month / Agenda views), Split Mail + Calendar view (`Ctrl+3`), `MailComposerModal`, and `EventEditorModal`.

- [ ] **Step 1: Write failing component tests in `tests/renderer/calendar.test.tsx`**

Pin:
- `CalendarView` renders overlaid events from multiple accounts color-coded by calendar, toggles visibility when unchecking a calendar in `CalendarSidebar`, and renders conflict badges on overlapping occurrences.
- Clicking a time slot opens `EventEditorModal` pre-filled with that slot's start/end time; submitting calls `window.meridian.saveEvent(...)`.
- `MailComposerModal` auto-selects the receiving account as "From" when replying to a thread, autosaves drafts locally, and calls `window.meridian.sendMail(...)` on Send.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/renderer/calendar.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `CalendarView`, `CalendarSidebar`, `TimeGrid`, `EventEditorModal`, `SplitWorkspace`, and `MailComposerModal`**

- `TimeGrid`: clean hourly grid with current-time indicator line, side-by-side column layout for overlapping events + explicit conflict badge, click-slot creation, event detail popover with Join Meeting button, quick reschedule/delete, and jump-back link if `sourceMessageId` is present.
- `EventEditorModal`: account + calendar selector, date/time, all-day toggle, recurrence (`None` / `Daily` / `Weekly` / `Monthly` / `Yearly`), location, meeting URL, attendees, reminder offset, notes.
- `MailComposerModal`: From account selector, To/CC/BCC recipient chips with autocomplete from derived senders, rich formatting toolbar (bold, italic, bullet list, link), attachment picker, local draft autosave, Send.
- `SplitWorkspace`: side-by-side Unified Mail + live Day/Week Calendar timeline.

- [ ] **Step 4: Run tests to verify Task 7 passes**

Run: `npx vitest run tests/renderer/calendar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer tests/renderer/calendar.test.tsx
git commit -m "feat: add unified calendar views, split workspace, mail composer, and event editor"
```

---

### Task 8: Unified FTS5 Search, Command Palette, Keyboard Triage, Senders Directory, Account Onboarding, Settings & Full Verification

**Files:**
- Create: `src/renderer/components/search/UnifiedSearchModal.tsx`
- Create: `src/renderer/components/command-palette/CommandPalette.tsx`
- Create: `src/renderer/hooks/useKeyboardShortcuts.ts`
- Create: `src/renderer/components/senders/SendersDirectoryView.tsx`
- Create: `src/renderer/components/accounts/AccountsView.tsx`
- Create: `src/renderer/components/settings/SettingsView.tsx`
- Modify: `src/renderer/App.tsx`
- Test: `tests/renderer/workspace.test.tsx`

**Interfaces:**
- Consumes: `useAppStore`, `window.meridian`, `PROVIDER_PRESETS`
- Produces: Complete end-to-end Meridian desktop application.

- [ ] **Step 1: Write failing tests in `tests/renderer/workspace.test.tsx`**

Pin:
- **Review Focus #5:** `useKeyboardShortcuts` triggers `E` (archive) / `J`/`K` (navigate) / `C` (compose) when focus is on the document body, and **does NOT fire** when focus is inside an `<input>`, `<textarea>`, or `[contenteditable]` element.
- `UnifiedSearchModal` displays grouped Mail and Calendar results and navigates directly to the clicked thread or calendar event.
- `CommandPalette` opens on `Ctrl+K`, filters commands live, and executes view switching / compose / theme toggle.
- `AccountsView` renders IMAP/SMTP + CalDAV presets (auto-filling hosts on Gmail/iCloud/Fastmail selection), supports Mail-Only / Calendar-Only / Both capability toggles, Google/Microsoft OAuth cards, `.ics` subscription feed form, and Demo Workspace reset/remove controls.
- `SettingsView` persists theme, sync interval, sync window, close-to-tray, remote-image blocking default, and Google/Microsoft OAuth client settings (including Microsoft Tenant/Authority selector).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/renderer/workspace.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement Search, Command Palette, Keyboard Shortcuts, Senders Directory, Accounts Onboarding, Settings, and wire all views in `App.tsx`**

- Include the in-app OAuth Setup Guide drawer/accordion inside Settings (explaining Google Desktop Client ID + Secret & 7-day Testing-mode note, and Azure AD Redirect URI `http://127.0.0.1` + Tenant selector).
- Wire conflict & sync toast banner in `App.tsx` so `sync:conflict` and `REAUTH_REQUIRED` states give clear 1-click actions.

- [ ] **Step 4: Run full verification suite (typecheck, all unit/component tests, production build, and packaged dry-run)**

Run:
1. `npm run typecheck` — Expected: 0 errors
2. `npm test` — Expected: all test files pass
3. `npm run build` — Expected: main, preload, and renderer bundles compile cleanly into `out/`
4. Smoke-verify Electron production app launches cleanly without uncaught main-process exceptions.

- [ ] **Step 5: Commit**

```bash
git add src/renderer tests/renderer/workspace.test.tsx
git commit -m "feat: add unified search, command palette, keyboard triage, accounts wizard, and settings"
```
