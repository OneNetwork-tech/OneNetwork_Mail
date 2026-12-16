export interface ProviderPreset {
  id: string;
  label: string;
  description: string;
  defaultColor: string;
  imap?: { host: string; port: number; secure: boolean };
  smtp?: { host: string; port: number; secure: boolean };
  caldavUrl?: string;
  note?: string;
}

export const PROVIDER_PRESETS: Record<string, ProviderPreset> = {
  gmail: {
    id: 'gmail',
    label: 'Gmail (App Password)',
    description: 'Mail via IMAP/SMTP using a Google App Password (no OAuth app needed)',
    defaultColor: '#10b981',
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
    note: 'Google blocks Basic Auth on CalDAV. Use Mail-Only here, or connect Google OAuth for Gmail + Google Calendar.'
  },
  outlook: {
    id: 'outlook',
    label: 'Outlook / Office 365 (IMAP/SMTP)',
    description: 'Standard IMAP/SMTP servers for Microsoft accounts or custom tenants',
    defaultColor: '#6366f1',
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false },
    note: 'For full Mail + Calendar sync with Microsoft 365/Outlook.com, Microsoft OAuth is recommended.'
  },
  icloud: {
    id: 'icloud',
    label: 'iCloud Mail & Calendar',
    description: 'Apple iCloud IMAP/SMTP + CalDAV using an app-specific password',
    defaultColor: '#0ea5e9',
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false },
    caldavUrl: 'https://caldav.icloud.com/',
    note: 'Generate an app-specific password at appleid.apple.com.'
  },
  fastmail: {
    id: 'fastmail',
    label: 'Fastmail',
    description: 'Fastmail IMAP/SMTP + CalDAV with full privacy',
    defaultColor: '#f59e0b',
    imap: { host: 'imap.fastmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.fastmail.com', port: 465, secure: true },
    caldavUrl: 'https://caldav.fastmail.com/dav/calendars/user/'
  },
  nextcloud: {
    id: 'nextcloud',
    label: 'Nextcloud CalDAV',
    description: 'Self-hosted Nextcloud Calendar (Calendar-Only)',
    defaultColor: '#06b6d4',
    caldavUrl: 'https://your-nextcloud.example.com/remote.php/dav'
  },
  custom: {
    id: 'custom',
    label: 'Custom IMAP / SMTP / CalDAV',
    description: 'Bring your own mail and/or calendar server',
    defaultColor: '#8b5cf6',
    imap: { host: '', port: 993, secure: true },
    smtp: { host: '', port: 465, secure: true },
    caldavUrl: ''
  }
};

export const ACCOUNT_COLOR_PALETTE = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#0ea5e9',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6'
];
