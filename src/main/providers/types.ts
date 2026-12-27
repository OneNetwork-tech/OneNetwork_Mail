import type {
  Account,
  AccountInput,
  AccountSecretBundle,
  Attachment,
  CalendarEvent,
  ConnectionTestResult,
  OutOfOfficeConfig,
  OutboxMutation,
  RsvpStatus,
  SaveEventInput,
  SendMailInput
} from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { SettingsRepo } from '../db/settingsRepo';

export class EtagConflictError extends Error {
  constructor(
    message: string,
    public readonly serverEvent: CalendarEvent
  ) {
    super(message);
    this.name = 'EtagConflictError';
  }
}

export class ReauthRequiredError extends Error {
  constructor(message = 'REAUTH_REQUIRED') {
    super(message);
    this.name = 'ReauthRequiredError';
  }
}

export interface SyncResult {
  added: number;
  updated?: number;
}

export interface ProviderContext {
  account: Account;
  secrets: AccountSecretBundle;
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
  settingsRepo: SettingsRepo;
  updateSecrets: (bundle: AccountSecretBundle) => void;
}

export interface ProviderAdapter {
  syncMail?(ctx: ProviderContext): Promise<SyncResult>;
  loadOlderMail?(ctx: ProviderContext, folderId: string): Promise<SyncResult>;
  syncCalendar?(ctx: ProviderContext): Promise<SyncResult>;
  sendMail?(
    ctx: ProviderContext,
    input: SendMailInput
  ): Promise<{ remoteId?: string; threadId?: string; messageIdHeader?: string }>;
  rsvpInvite?(
    ctx: ProviderContext,
    payload: {
      messageId: string;
      status: RsvpStatus;
      uid: string;
      organizerEmail: string;
      title: string;
      startAt: string;
      endAt: string;
      sequence: number;
    }
  ): Promise<void>;
  saveRemoteEvent?(ctx: ProviderContext, event: CalendarEvent, input?: SaveEventInput): Promise<CalendarEvent>;
  deleteRemoteEvent?(ctx: ProviderContext, event: CalendarEvent): Promise<void>;
  downloadAttachment?(
    ctx: ProviderContext,
    message: { remoteUid: string | null; folderId?: string },
    attachment: Attachment
  ): Promise<Buffer | null>;
  startIdleWatcher?(ctx: ProviderContext, onNewMail: () => void): () => void;
  applyOutboxMutation?(mutation: OutboxMutation, ctx: ProviderContext): Promise<void>;
  setOutOfOffice?(
    ctx: ProviderContext,
    config: OutOfOfficeConfig
  ): Promise<{ syncedRemote: boolean; remoteNote?: string }>;
  testConnection?(input: AccountInput): Promise<ConnectionTestResult>;
}
