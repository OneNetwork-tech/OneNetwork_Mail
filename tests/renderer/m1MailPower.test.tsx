import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { Sidebar } from '../../src/renderer/components/shell/Sidebar';
import { ThreadList } from '../../src/renderer/components/mail/ThreadList';
import { QueueView } from '../../src/renderer/components/mail/QueueView';

describe('Meridian 2.0 M1 Task 3: Sidebar Labels/Follow-Ups, Bulk Triage ThreadList & QueueView', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('creates custom labels in Sidebar, filters by label, and shows Follow-Ups and Queue views', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<Sidebar />);

    expect(screen.getByRole('button', { name: /follow-ups/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /scheduled & queue/i })).toBeInTheDocument();
    expect(screen.getByText('VIP Clients')).toBeInTheDocument();

    // Quick-create a new custom label
    await user.click(screen.getByRole('button', { name: /new label/i }));
    await user.type(screen.getByPlaceholderText(/label name/i), 'Urgent');
    await user.click(screen.getByRole('button', { name: /create label/i }));

    expect(api.saveLabel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Urgent' }));

    // Clicking existing label filters threads
    await user.click(screen.getByRole('button', { name: /^vip clients$/i }));
    expect(useAppStore.getState().smartView).toBe('label');
    expect(useAppStore.getState().selectedLabelId).toBe('lbl-vip');
  });

  it('renders VIP badge, label chips, follow-up pill, and performs bulk triage in ThreadList', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<ThreadList />);

    expect(screen.getByText('VIP')).toBeInTheDocument();
    expect(screen.getByText('VIP Clients')).toBeInTheDocument();
    expect(screen.getByText(/follow-up due/i)).toBeInTheDocument();

    // Select both threads via checkboxes
    const checkboxes = screen.getAllByRole('checkbox', { name: /select thread/i });
    expect(checkboxes.length).toBeGreaterThanOrEqual(2);
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);

    expect(screen.getByText(/2 selected/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /archive selected/i }));
    expect(api.bulkUpdateThreadFlags).toHaveBeenCalledWith(['t-1', 't-2'], { isArchived: true });
  });

  it('manages scheduled sends and outbox mutations inside QueueView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<QueueView />);

    expect(screen.getByText('Board Update Draft')).toBeInTheDocument();
    expect(screen.getByText(/temporary network timeout/i)).toBeInTheDocument();

    // Send Now
    await user.click(screen.getByRole('button', { name: /send now/i }));
    expect(api.sendScheduledNow).toHaveBeenCalledWith('sched-queued-1');

    // Edit in Composer cancels scheduled item and opens composer draft
    await user.click(screen.getByRole('button', { name: /edit in composer/i }));
    await waitFor(() => {
      expect(api.cancelScheduledSend).toHaveBeenCalledWith('sched-queued-1');
      expect(useAppStore.getState().composerDraft?.subject).toBe('Board Update Draft');
    });

    // Retry Outbox mutation
    await user.click(screen.getByRole('button', { name: /retry now/i }));
    expect(api.retryOutboxMutation).toHaveBeenCalledWith('out-1');
  });
});
