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

    // Closing pop-out with unsaved content auto-flushes local draft before closing window
    await user.click(screen.getByRole('button', { name: /close window/i }));
    await waitFor(() => {
      expect(api.saveDraft).toHaveBeenCalledWith(
        expect.objectContaining({ subject: 'Unsaved Popout Work', bodyText: 'Important notes' })
      );
      expect(api.windowClose).toHaveBeenCalled();
    });
    unmount();

    // Thread pop-out closes window after archiving
    render(<PopoutShell hash="#popout/thread/t-1" />);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Q1 Roadmap Kickoff Invite' })
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /^archive$/i }));
    await waitFor(() => {
      expect(api.updateThreadFlags).toHaveBeenCalledWith('t-1', { isArchived: true });
      expect(api.windowClose).toHaveBeenCalledTimes(2);
    });
  });
});
