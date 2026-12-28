import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { SettingsView } from '../../src/renderer/components/settings/SettingsView';
import { MobileApp } from '../../mobile/src/App';
import { loadSavedPairing, resetMobileMemoryStorage } from '../../mobile/src/api/client';

describe('OneNetwork Mail Mobile App & Desktop Companion Pairing UI (Task 2)', () => {
  beforeEach(() => {
    try {
      window.localStorage?.clear?.();
    } catch {
      // Ignore in Node environments without localStorage file
    }
    resetMobileMemoryStorage();
    useAppStore.getState().resetState();
  });

  it('starts in Standalone Local Mode on phone, navigates tabs, reads/archives mail, composes, and manages tasks', async () => {
    const user = userEvent.setup();
    render(<MobileApp />);

    // Default Mail tab shows local unified inbox threads
    expect(await screen.findByText(/welcome to onenetwork mail/i)).toBeInTheDocument();

    // Open thread reader & archive
    await user.click(screen.getByText(/welcome to onenetwork mail/i));
    expect(screen.getByRole('button', { name: /back to inbox/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /archive thread/i }));
    expect(screen.queryByRole('button', { name: /back to inbox/i })).not.toBeInTheDocument();

    // Compose a new message
    await user.click(screen.getByRole('button', { name: /compose email/i }));
    await user.type(screen.getByLabelText(/^to$/i), 'alex@onenetwork.mail');
    await user.type(screen.getByLabelText(/^subject$/i), 'Mobile Hello');
    await user.type(screen.getByLabelText(/^message$/i), 'Sent from mobile app.');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    // Switch to Tasks tab and create + toggle a task
    await user.click(screen.getByRole('tab', { name: /tasks/i }));
    await user.type(screen.getByLabelText(/new task/i), 'Buy travel adapter');
    await user.click(screen.getByRole('button', { name: /add task/i }));
    expect(await screen.findByText('Buy travel adapter')).toBeInTheDocument();

    // Switch to Briefing & Calendar tabs cleanly
    await user.click(screen.getByRole('tab', { name: /briefing/i }));
    expect(screen.getByText(/daily briefing/i)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /calendar/i }));
    expect(screen.getByText(/upcoming schedule/i)).toBeInTheDocument();
  });

  it('pairs with OneNetwork Mail Desktop Companion Server using Bearer token and loads remote data', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (auth !== 'Bearer pair-token-999') {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
      }
      if (url.endsWith('/api/pair')) {
        return new Response(JSON.stringify({ ok: true, app: 'OneNetwork Mail', version: '2.0.0' }), {
          status: 200
        });
      }
      if (url.endsWith('/api/bootstrap')) {
        return new Response(
          JSON.stringify({
            accounts: [
              { id: 'acc-1', name: 'Work Gmail', email: 'me@company.com', color: '#6366f1', providerType: 'google_oauth' }
            ],
            calendars: [
              { id: 'cal-1', accountId: 'acc-1', name: 'Work Calendar', color: '#6366f1', readOnly: false }
            ],
            threads: [
              {
                threadId: 'remote-t-1',
                accountId: 'acc-1',
                accountColor: '#6366f1',
                accountEmail: 'me@company.com',
                subject: 'Synced From Desktop',
                snippet: 'Live multi-account thread',
                latestDate: new Date().toISOString(),
                participants: [{ name: 'CTO', email: 'cto@company.com' }],
                messageCount: 1,
                unreadCount: 1,
                isStarred: false,
                isPinned: false,
                isFocused: true,
                isArchived: false,
                isTrashed: false,
                isDraft: false,
                snoozedUntil: null,
                hasAttachments: false,
                hasInvite: false,
                latestMessageId: 'remote-m-1'
              }
            ],
            events: [],
            tasks: [],
            briefing: {
              generatedAt: new Date().toISOString(),
              greeting: 'Good evening',
              summary: 'Synced briefing from desktop.',
              usedLocalFallback: true,
              stats: {
                meetingsToday: 0,
                conflictCount: 0,
                unreadVipCount: 1,
                dueFollowUpCount: 0,
                openTasksCount: 0,
                highPriorityTasksCount: 0
              },
              meetings: [],
              vipUnreadThreads: [],
              dueFollowUps: [],
              priorityTasks: []
            }
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const user = userEvent.setup();
    render(<MobileApp fetchImpl={fetchMock as unknown as typeof fetch} />);

    await user.click(screen.getByRole('tab', { name: /settings/i }));
    await user.type(screen.getByLabelText(/companion server url/i), 'http://192.168.1.20:3847');
    await user.type(screen.getByLabelText(/pairing token/i), 'pair-token-999');
    await user.click(screen.getByRole('button', { name: /connect to desktop/i }));

    await waitFor(() => {
      expect(screen.getByText(/connected to desktop companion server/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /mail/i }));
    expect(await screen.findByText('Synced From Desktop')).toBeInTheDocument();
  });

  it('starts, rotates token, and stops the Mobile Companion Server inside Desktop SettingsView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<SettingsView />);

    await user.click(screen.getByRole('button', { name: /start mobile companion/i }));
    expect(api.startCompanionServer).toHaveBeenCalled();
    expect(await screen.findByText(/192\.168\.1\.20:3847/)).toBeInTheDocument();
    expect(screen.getByText('mock-pair-token-xyz')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /rotate pairing token/i }));
    expect(api.rotateCompanionToken).toHaveBeenCalled();
    expect(await screen.findByText('mock-pair-token-rotated')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /stop mobile companion/i }));
    expect(api.stopCompanionServer).toHaveBeenCalled();
  });

  it('surfaces 423 Locked errors across tabs, does not save failed pairing on bootstrap error, and escapes HTML in composed mail (Review Important #1, #2, #7)', async () => {
    // 1. If /api/pair succeeds but /api/bootstrap returns 423 Locked, pairing must NOT persist
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/pair')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'OneNetwork Mail desktop is locked.' }), {
        status: 423
      });
    });

    const user = userEvent.setup();
    render(<MobileApp fetchImpl={fetchMock as unknown as typeof fetch} />);

    await user.click(screen.getByRole('tab', { name: /settings/i }));
    await user.type(screen.getByLabelText(/companion server url/i), 'http://192.168.1.20:3847');
    await user.type(screen.getByLabelText(/pairing token/i), 'valid-token');
    await user.click(screen.getByRole('button', { name: /connect to desktop/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/locked/i);
    // Must remain unpaired and NOT persist failed pairing when bootstrap fails
    expect(loadSavedPairing()).toBeNull();
    expect(screen.getByText(/standalone mode/i)).toBeInTheDocument();

    // 2. Composing plain text with & and <> in standalone mode preserves escaped characters safely
    await user.click(screen.getByRole('tab', { name: /mail/i }));
    await user.click(screen.getByRole('button', { name: /compose email/i }));
    await user.type(screen.getByLabelText(/^to$/i), 'bob@example.com');
    await user.type(screen.getByLabelText(/^subject$/i), 'Escaping Check');
    await user.type(screen.getByLabelText(/^message$/i), 'A & B <bob@example.com>');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    await user.click(screen.getByRole('button', { name: /^sent$/i }));
    await user.click(await screen.findByText('Escaping Check'));
    expect(await screen.findByText(/A & B <bob@example\.com>/)).toBeInTheDocument();
  });
});
