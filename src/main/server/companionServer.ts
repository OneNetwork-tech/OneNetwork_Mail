import { randomBytes, timingSafeEqual } from 'crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import { networkInterfaces } from 'os';
import { extname, resolve, sep } from 'path';
import type {
  CalendarEvent,
  MobileCompanionStatus,
  SaveEventInput,
  SendMailInput,
  TaskInput,
  ThreadListQuery
} from '../../shared/types';
import type { MessageFlagPatch } from '../../shared/ipc';
import { redactAccountForIpc, type AccountsRepo } from '../db/accountsRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { FollowUpsRepo } from '../db/followUpsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { SettingsRepo } from '../db/settingsRepo';
import type { TasksRepo } from '../db/tasksRepo';
import { detectConflicts } from '../domain/conflictDetector';
import { buildDailyBriefingData } from '../domain/dailyBriefing';
import { expandEventsInRange } from '../domain/recurrence';
import { sanitizeEmailHtml } from '../domain/sanitizer';
import type { AppLockService } from '../security/appLock';

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_FAILED_AUTH = 5;
const AUTH_LOCKOUT_MS = 30_000;
const MAX_AUTH_FAILURE_TRACKED_IPS = 500;
const ALLOWED_MOBILE_VIEWS = new Set(['unified_inbox', 'starred', 'sent', 'archive', 'trash']);

function escapePlainTextToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  return `<p>${escaped.replace(/\r?\n/g, '<br/>')}</p>`;
}

function isAllowedCorsOrigin(origin: string, requestHost?: string): boolean {
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'capacitor:' ||
      parsed.protocol === 'ionic:' ||
      origin === 'http://localhost' ||
      origin === 'https://localhost' ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
    ) {
      return true;
    }
    if (requestHost && (origin === `http://${requestHost}` || origin === `https://${requestHost}`)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

export interface CompanionServerDeps {
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
  tasksRepo: TasksRepo;
  followUpsRepo: FollowUpsRepo;
  settingsRepo: SettingsRepo;
  appLockService: AppLockService;
  staticDir?: string;
  appVersion?: string;
  onSyncNow: () => Promise<void>;
  onSendMail: (input: SendMailInput) => Promise<{ messageId: string }>;
  onUpdateThreadFlags?: (threadId: string, patch: MessageFlagPatch) => Promise<void> | void;
  onSaveEvent?: (input: SaveEventInput) => Promise<CalendarEvent> | CalendarEvent;
  onDataChanged: () => void;
}

export interface CompanionStartOptions {
  host?: string;
  port?: number;
  token?: string;
}

interface AuthAttemptState {
  failed: number;
  lockedUntilMs: number;
}

function getLanIpv4Addresses(): string[] {
  const nets = networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

function safeTokenCompare(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise<T>((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        rejectBody(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolveBody({} as T);
        return;
      }
      try {
        resolveBody(JSON.parse(raw) as T);
      } catch {
        rejectBody(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      rejectBody(err);
    });
  });
}

export function generateCompanionToken(): string {
  return randomBytes(32).toString('base64url');
}

export class CompanionSyncServer {
  private server: Server | null = null;
  private host = '0.0.0.0';
  private port = 3847;
  private token = '';
  private readonly authFailures = new Map<string, AuthAttemptState>();

  constructor(private readonly deps: CompanionServerDeps) {}

  getStatus(): MobileCompanionStatus {
    const running = Boolean(this.server && this.server.listening);
    const lanIps = getLanIpv4Addresses();
    const primaryHost = lanIps[0] ?? '127.0.0.1';
    const urls = running
      ? Array.from(new Set([`http://${primaryHost}:${this.port}`, `http://127.0.0.1:${this.port}`, ...lanIps.map((ip) => `http://${ip}:${this.port}`)]))
      : [];
    return {
      running,
      port: this.port,
      urls,
      primaryUrl: running ? `http://${primaryHost}:${this.port}` : null,
      token: this.token || null
    };
  }

  rotateToken(): MobileCompanionStatus {
    this.token = generateCompanionToken();
    this.authFailures.clear();
    return this.getStatus();
  }

  async start(opts: CompanionStartOptions = {}): Promise<MobileCompanionStatus> {
    if (this.server && this.server.listening) {
      return this.getStatus();
    }

    this.host = opts.host ?? '0.0.0.0';
    const desiredPort = opts.port ?? 3847;
    this.token = (opts.token || this.token || generateCompanionToken()).trim();
    this.authFailures.clear();

    const srv = createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolveStart, rejectStart) => {
      const onError = (err: Error): void => {
        srv.removeListener('listening', onListening);
        rejectStart(err);
      };
      const onListening = (): void => {
        srv.removeListener('error', onError);
        const addr = srv.address() as AddressInfo | null;
        if (addr && typeof addr.port === 'number') {
          this.port = addr.port;
        } else {
          this.port = desiredPort;
        }
        resolveStart();
      };
      srv.once('error', onError);
      srv.once('listening', onListening);
      srv.listen(desiredPort, this.host);
    });

    this.server = srv;
    return this.getStatus();
  }

  async stop(): Promise<MobileCompanionStatus> {
    if (!this.server) return this.getStatus();
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolveStop) => {
      srv.close(() => resolveStop());
      srv.closeAllConnections?.();
    });
    return this.getStatus();
  }

  private setCommonHeaders(req: IncomingMessage, res: ServerResponse): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    }
  }

  private sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  }

  private pruneAuthFailures(now: number): void {
    if (this.authFailures.size < MAX_AUTH_FAILURE_TRACKED_IPS) return;
    for (const [ip, st] of this.authFailures.entries()) {
      if (st.lockedUntilMs > 0 && st.lockedUntilMs <= now) {
        this.authFailures.delete(ip);
      }
    }
    while (this.authFailures.size >= MAX_AUTH_FAILURE_TRACKED_IPS) {
      const oldestKey = this.authFailures.keys().next().value;
      if (!oldestKey) break;
      this.authFailures.delete(oldestKey);
    }
  }

  private checkAuth(req: IncomingMessage, res: ServerResponse): boolean {
    const clientIp = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    this.pruneAuthFailures(now);
    const state = this.authFailures.get(clientIp);
    if (state && state.lockedUntilMs > now) {
      this.sendJson(res, 429, {
        error: 'Too many failed pairing attempts. Please wait 30 seconds and try again.'
      });
      return false;
    }

    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!safeTokenCompare(bearer, this.token)) {
      const nextFailed = (state?.failed ?? 0) + 1;
      if (nextFailed >= MAX_FAILED_AUTH) {
        this.authFailures.set(clientIp, { failed: 0, lockedUntilMs: now + AUTH_LOCKOUT_MS });
      } else {
        this.authFailures.set(clientIp, { failed: nextFailed, lockedUntilMs: 0 });
      }
      this.sendJson(res, 401, { error: 'Unauthorized: invalid or missing pairing token' });
      return false;
    }

    if (state) this.authFailures.delete(clientIp);

    if (this.deps.appLockService.isLocked()) {
      this.sendJson(res, 423, { error: 'OneNetwork Mail desktop is locked. Unlock it first.' });
      return false;
    }

    return true;
  }

  private serveStatic(pathname: string, res: ServerResponse): void {
    const staticDir = this.deps.staticDir;
    if (!staticDir || !existsSync(staticDir)) {
      this.sendJson(res, 404, {
        error: 'Mobile PWA bundle not found. Run npm run build:mobile first.'
      });
      return;
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    if (decoded.includes('\0') || decoded.includes('..')) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    try {
      const root = realpathSync(resolve(staticDir));
      const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
      let candidate = resolve(root, rel);

      if (candidate !== root && !candidate.startsWith(root + sep)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      if (!existsSync(candidate) || statSync(candidate).isDirectory()) {
        if (!extname(rel)) {
          candidate = resolve(root, 'index.html');
        } else {
          res.statusCode = 404;
          res.end('Not Found');
          return;
        }
      }

      if (!existsSync(candidate)) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }

      const realCandidate = realpathSync(candidate);
      if (realCandidate !== root && !realCandidate.startsWith(root + sep)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }

      const ext = extname(realCandidate).toLowerCase();
      res.statusCode = 200;
      res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
      res.end(readFileSync(realCandidate));
    } catch {
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    this.setCommonHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    let url: URL;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      this.sendJson(res, 400, { error: 'Malformed URL' });
      return;
    }

    const path = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    if (!path.startsWith('/api/')) {
      if (method !== 'GET' && method !== 'HEAD') {
        res.statusCode = 405;
        res.end('Method Not Allowed');
        return;
      }
      this.serveStatic(path, res);
      return;
    }

    // Public health check
    if (path === '/api/health' && method === 'GET') {
      this.sendJson(res, 200, {
        app: 'OneNetwork Mail',
        version: this.deps.appVersion ?? '2.0.0',
        pairingRequired: true,
        locked: this.deps.appLockService.isLocked()
      });
      return;
    }

    // All other /api/* routes require valid Bearer token + unlocked workspace
    if (!this.checkAuth(req, res)) {
      return;
    }

    try {
      if (path === '/api/pair' && method === 'POST') {
        this.sendJson(res, 200, {
          ok: true,
          app: 'OneNetwork Mail',
          version: this.deps.appVersion ?? '2.0.0'
        });
        return;
      }

      if (path === '/api/bootstrap' && method === 'GET') {
        const now = new Date();
        const rangeStart = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        const rangeEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
        const accounts = this.deps.accountsRepo.listAccounts().map(redactAccountForIpc);
        const calendars = this.deps.calendarsRepo.listCalendars();
        const threads = this.deps.messagesRepo.listThreads({
          smartView: 'unified_inbox',
          limit: 60
        });
        const tasks = this.deps.tasksRepo.listTasks({ status: 'all' });
        const briefing = await buildDailyBriefingData({
          accountsRepo: this.deps.accountsRepo,
          messagesRepo: this.deps.messagesRepo,
          calendarsRepo: this.deps.calendarsRepo,
          followUpsRepo: this.deps.followUpsRepo,
          tasksRepo: this.deps.tasksRepo
        });
        const events = this.listExpandedEvents(rangeStart, rangeEnd);
        this.sendJson(res, 200, { accounts, calendars, threads, events, tasks, briefing });
        return;
      }

      if (path === '/api/threads' && method === 'GET') {
        const rawView = url.searchParams.get('view') || 'unified_inbox';
        if (!ALLOWED_MOBILE_VIEWS.has(rawView)) {
          this.sendJson(res, 400, { error: `Invalid mail view: ${rawView}` });
          return;
        }
        const isStarredFilter = rawView === 'starred';
        const smartView = (isStarredFilter ? 'all' : rawView) as ThreadListQuery['smartView'];
        const accountId = url.searchParams.get('accountId') || undefined;
        const search = url.searchParams.get('search') || undefined;
        const threads = search
          ? this.deps.messagesRepo.searchMessages(search, accountId ? { accountIds: [accountId] } : undefined)
          : this.deps.messagesRepo
              .listThreads({
                smartView,
                accountIds: accountId ? [accountId] : undefined,
                limit: isStarredFilter ? 250 : 120
              })
              .filter((t) => (!isStarredFilter ? true : t.isStarred && !t.isTrashed));
        this.sendJson(res, 200, threads);
        return;
      }

      const threadFlagsMatch = path.match(/^\/api\/threads\/([^/]+)\/flags$/);
      if (threadFlagsMatch && method === 'POST') {
        const threadId = decodeURIComponent(threadFlagsMatch[1]);
        const patch = await readJsonBody<MessageFlagPatch>(req);
        if (this.deps.onUpdateThreadFlags) {
          await this.deps.onUpdateThreadFlags(threadId, patch);
        } else {
          this.deps.messagesRepo.updateThreadFlags(threadId, patch);
          this.deps.onDataChanged();
        }
        this.sendJson(res, 200, { ok: true });
        return;
      }

      const threadMatch = path.match(/^\/api\/threads\/([^/]+)$/);
      if (threadMatch && method === 'GET') {
        const threadId = decodeURIComponent(threadMatch[1]);
        const allowRemote = url.searchParams.get('allowRemote') === '1';
        const rawMsgs = this.deps.messagesRepo.getThreadMessages(threadId);
        const sanitized = rawMsgs.map((m) => {
          const senderTrusted = this.deps.messagesRepo.isSenderTrusted(m.fromEmail);
          const rawHtml = m.bodyHtml?.trim()
            ? m.bodyHtml
            : escapePlainTextToHtml(m.bodyText || '');
          const clean = sanitizeEmailHtml(rawHtml, {
            allowRemoteImages: allowRemote || senderTrusted
          });
          return {
            ...m,
            sanitizedHtml: clean.html,
            blockedRemoteCount: clean.blockedRemoteCount,
            senderTrusted,
            attachments: this.deps.messagesRepo.listAttachments(m.id)
          };
        });
        this.sendJson(res, 200, sanitized);
        return;
      }

      if (path === '/api/mail/send' && method === 'POST') {
        const payload = await readJsonBody<SendMailInput>(req);
        if (!payload.accountId || !Array.isArray(payload.to) || payload.to.length === 0) {
          this.sendJson(res, 400, { error: 'accountId and at least one recipient are required' });
          return;
        }
        const sent = await this.deps.onSendMail(payload);
        this.deps.onDataChanged();
        this.sendJson(res, 200, sent);
        return;
      }

      if (path === '/api/events' && method === 'GET') {
        const now = new Date();
        const start = url.searchParams.get('start') || new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        const end = url.searchParams.get('end') || new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
        this.sendJson(res, 200, this.listExpandedEvents(start, end));
        return;
      }

      if (path === '/api/events' && method === 'POST') {
        const input = await readJsonBody<SaveEventInput>(req);
        if (!input.title?.trim() || !input.calendarId || !input.startAt || !input.endAt) {
          this.sendJson(res, 400, { error: 'title, calendarId, startAt, and endAt are required' });
          return;
        }
        const saved = this.deps.onSaveEvent
          ? await this.deps.onSaveEvent(input)
          : this.deps.calendarsRepo.saveEventInput(input);
        if (!this.deps.onSaveEvent) {
          this.deps.onDataChanged();
        }
        this.sendJson(res, 200, saved);
        return;
      }

      if (path === '/api/tasks' && method === 'GET') {
        this.sendJson(res, 200, this.deps.tasksRepo.listTasks({ status: 'all' }));
        return;
      }

      if (path === '/api/tasks' && method === 'POST') {
        const input = await readJsonBody<TaskInput>(req);
        if (!input.title?.trim()) {
          this.sendJson(res, 400, { error: 'Task title is required' });
          return;
        }
        const task = this.deps.tasksRepo.upsertTask(input);
        this.deps.onDataChanged();
        this.sendJson(res, 200, task);
        return;
      }

      const taskToggleMatch = path.match(/^\/api\/tasks\/([^/]+)\/toggle$/);
      if (taskToggleMatch && method === 'POST') {
        const taskId = decodeURIComponent(taskToggleMatch[1]);
        const updated = this.deps.tasksRepo.toggleTaskStatus(taskId);
        this.deps.onDataChanged();
        this.sendJson(res, 200, updated);
        return;
      }

      const taskDelMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
      if (taskDelMatch && method === 'DELETE') {
        const taskId = decodeURIComponent(taskDelMatch[1]);
        this.deps.tasksRepo.deleteTask(taskId);
        this.deps.onDataChanged();
        this.sendJson(res, 200, { ok: true });
        return;
      }

      if (path === '/api/briefing' && method === 'GET') {
        const briefing = await buildDailyBriefingData({
          accountsRepo: this.deps.accountsRepo,
          messagesRepo: this.deps.messagesRepo,
          calendarsRepo: this.deps.calendarsRepo,
          followUpsRepo: this.deps.followUpsRepo,
          tasksRepo: this.deps.tasksRepo
        });
        this.sendJson(res, 200, briefing);
        return;
      }

      if (path === '/api/sync' && method === 'POST') {
        await this.deps.onSyncNow();
        this.sendJson(res, 200, { ok: true });
        return;
      }

      this.sendJson(res, 404, { error: 'Endpoint not found' });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: number }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const msg = err instanceof Error ? err.message : String(err);
      this.sendJson(res, statusCode, { error: msg });
    }
  }

  private listExpandedEvents(rangeStart: string, rangeEnd: string) {
    const accountsById = new Map(this.deps.accountsRepo.listAccounts().map((a) => [a.id, a]));
    const calendarsById = new Map(this.deps.calendarsRepo.listCalendars().map((c) => [c.id, c]));
    const candidates = this.deps.calendarsRepo.listCandidateEventsForWindow(rangeStart, rangeEnd, {
      visibleOnly: true
    });
    const expanded = expandEventsInRange(candidates, rangeStart, rangeEnd, {
      getCalendarMeta: (calendarId) => {
        const cal = calendarsById.get(calendarId);
        const acc = cal ? accountsById.get(cal.accountId) : undefined;
        return {
          calendarColor: cal?.color ?? '#6366f1',
          calendarName: cal?.name ?? 'Calendar',
          accountName: acc?.name ?? 'Account'
        };
      }
    });
    return detectConflicts(expanded).filter((e) => e.status !== 'cancelled');
  }
}
