import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { SendersDirectoryView } from '../../src/renderer/components/senders/SendersDirectoryView';
import { ThreadReader } from '../../src/renderer/components/mail/ThreadReader';
import { PopoutShell } from '../../src/renderer/components/popout/PopoutShell';

describe('Meridian 2.0 M1 Task 5: People & VIPs, ThreadReader Labels/Follow-Up Banner & PopoutShell', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('adds contacts, toggles VIP status, and filters by VIP Only in People & VIPs view', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<SendersDirectoryView />);

    expect(screen.getByText('Elena Vance')).toBeInTheDocument();
    expect(screen.getByText('Systems Weekly')).toBeInTheDocument();

    // Toggle VIP Only filter hides non-VIP Systems Weekly
    await user.click(screen.getByRole('button', { name: /vip only/i }));
    expect(screen.getByText('Elena Vance')).toBeInTheDocument();
    expect(screen.queryByText('Systems Weekly')).not.toBeInTheDocument();

    // Add Contact form
    await user.click(screen.getByRole('button', { name: /add contact/i }));
    await user.type(screen.getByLabelText(/contact name/i), 'Zara Khan');
    await user.type(screen.getByLabelText(/contact email/i), 'zara@venture.io');
    await user.type(screen.getByLabelText(/company/i), 'Venture Labs');
    await user.click(screen.getByRole('button', { name: /save contact/i }));

    expect(api.saveContact).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Zara Khan',
        email: 'zara@venture.io',
        company: 'Venture Labs'
      })
    );
  });

  it('applies labels, dismisses/snoozes active follow-ups, and pops out threads from ThreadReader', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().selectThread('t-1');

    const user = userEvent.setup();
    render(<ThreadReader />);

    // Active follow-up banner is displayed for t-1
    expect(screen.getByText(/follow-up reminder due/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /dismiss follow-up/i }));
    expect(api.dismissFollowUp).toHaveBeenCalledWith('fu-1');

    // Apply label via + Label popover
    await user.click(screen.getByRole('button', { name: /manage labels/i }));
    await user.click(screen.getByRole('button', { name: /finance/i }));
    expect(api.setThreadLabels).toHaveBeenCalledWith('t-1', expect.arrayContaining(['lbl-vip', 'lbl-fin']));

    // Pop out thread
    await user.click(screen.getByRole('button', { name: /pop out thread/i }));
    expect(api.openPopout).toHaveBeenCalledWith({ kind: 'thread', threadId: 't-1' });
  });

  it('consumes composer pop-out draft and auto-saves unsaved draft on close (Review Focus #4)', async () => {
    const api = installMockMeridian({
      consumePopoutDraft: vi.fn(async () => ({
        accountId: 'acc-work',
        to: 'elena@northstar.io',
        subject: 'Unsaved Popout Work',
        bodyText: 'Important notes',
        mode: 'new' as const
      }))
    });
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    const { unmount } = render(<PopoutShell hash="#popout/composer/tok-123" />);

    await waitFor(() => {
      expect(api.consumePopoutDraft).toHaveBeenCalledWith('tok-123');
      expect((screen.getByLabelText(/^subject$/i) as HTMLInputElement).value).toBe(
        'Unsaved Popout Work'
      );
    });

    // Closing pop-out with unsaved content auto-flushes local draft EXACTLY ONCE before closing window (Critical #2)
    await user.click(screen.getByRole('button', { name: /close window/i }));
    // Simulate OS beforeunload firing during windowClose
    window.dispatchEvent(new Event('beforeunload'));
    await waitFor(() => {
      expect(api.saveDraft).toHaveBeenCalledTimes(1);
      expect(api.saveDraft).toHaveBeenCalledWith(
        expect.objectContaining({ subject: 'Unsaved Popout Work', bodyText: 'Important notes' })
      );
      expect(api.windowClose).toHaveBeenCalled();
    });
    unmount();

    // Critical #1: re-rendering PopoutShell (e.g., via a toast) must NOT wipe typed edits in composer
    const api2 = installMockMeridian({
      consumePopoutDraft: vi.fn(async () => ({
        accountId: 'acc-work',
        to: 'elena@northstar.io',
        subject: 'Keep My Typing',
        bodyText: '',
        mode: 'new' as const
      }))
    });
    await useAppStore.getState().bootstrap();
    const { unmount: unmount2 } = render(<PopoutShell hash="#popout/composer/tok-456" />);
    const bodyEl = await screen.findByLabelText(/message body/i);
    await user.type(bodyEl, 'Do not lose this text');
    // Trigger toast re-render on PopoutShell
    useAppStore.getState().pushToast({ tone: 'info', title: 'Background notice' });
    expect((bodyEl as HTMLTextAreaElement).value).toBe('Do not lose this text');
    // Clicking Send + beforeunload must NOT save a ghost draft (Critical #2)
    await user.click(screen.getByRole('button', { name: /send email/i }));
    window.dispatchEvent(new Event('beforeunload'));
    expect(api2.saveDraft).not.toHaveBeenCalled();
    unmount2();

    // Important #4 & #8: non-inbox thread pop-out preserves existing labels from getThreadLabels,
    // and onMailUpdated refresh preserves allowRemoteImages without re-marking read
    let mailUpdatedCb: (() => void) | undefined;
    const api3 = installMockMeridian({
      listThreads: vi.fn(async () => []), // simulate thread not in unified_inbox
      getThreadLabels: vi.fn(async () => [
        { id: 'lbl-vip', name: 'VIP Clients', color: '#f59e0b', createdAt: '2026-12-16T08:00:00.000Z' }
      ]),
      onMailUpdated: vi.fn((cb) => {
        mailUpdatedCb = cb;
        return () => {};
      })
    });
    useAppStore.getState().resetState();
    await useAppStore.getState().bootstrap();
    render(<PopoutShell hash="#popout/thread/t-1" />);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Q1 Roadmap Kickoff Invite' })
      ).toBeInTheDocument();
    });
    // Adding Finance label must KEEP existing lbl-vip from getThreadLabels
    await user.click(screen.getByRole('button', { name: /manage labels/i }));
    await user.click(screen.getByRole('button', { name: /finance/i }));
    expect(api3.setThreadLabels).toHaveBeenCalledWith(
      't-1',
      expect.arrayContaining(['lbl-vip', 'lbl-fin'])
    );

    // Load remote images, then trigger background onMailUpdated -> must keep allowRemoteImages: true & not call updateThreadFlags
    await user.click(screen.getByRole('button', { name: /load images/i }));
    (api3.updateThreadFlags as ReturnType<typeof vi.fn>).mockClear();
    (api3.getThread as ReturnType<typeof vi.fn>).mockClear();
    mailUpdatedCb?.();
    await waitFor(() => {
      expect(api3.getThread).toHaveBeenCalledWith('t-1', { allowRemoteImages: true });
    });
    expect(api3.updateThreadFlags).not.toHaveBeenCalled();

    // Archiving closes thread pop-out
    await user.click(screen.getByRole('button', { name: /^archive$/i }));
    await waitFor(() => {
      expect(api3.updateThreadFlags).toHaveBeenCalledWith('t-1', { isArchived: true });
      expect(api3.windowClose).toHaveBeenCalled();
    });
  });

  it('refreshes folders after bulk triage and refreshes people after trustSender (Important #5 & #6)', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    (api.listFolders as ReturnType<typeof vi.fn>).mockClear();
    (api.listPeople as ReturnType<typeof vi.fn>).mockClear();

    useAppStore.getState().toggleThreadSelection('t-1');
    await useAppStore.getState().bulkUpdateSelectedFlags({ isRead: true });
    expect(api.listFolders).toHaveBeenCalled();

    useAppStore.getState().setActiveView('senders');
    (api.listPeople as ReturnType<typeof vi.fn>).mockClear();
    await useAppStore.getState().trustSender('elena@northstar.io', true);
    expect(api.listPeople).toHaveBeenCalled();
  });
});
