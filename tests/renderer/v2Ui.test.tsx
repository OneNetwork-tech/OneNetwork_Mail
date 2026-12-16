import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { TopBar } from '../../src/renderer/components/shell/TopBar';
import { ThreadReader } from '../../src/renderer/components/mail/ThreadReader';
import { MailComposerModal } from '../../src/renderer/components/composer/MailComposerModal';
import { CalendarView } from '../../src/renderer/components/calendar/CalendarView';
import { EventEditorModal } from '../../src/renderer/components/calendar/EventEditorModal';
import { SettingsView } from '../../src/renderer/components/settings/SettingsView';

describe('Meridian v2 UI Workflows (Tasks 3–6)', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('wires frameless Windows window controls in TopBar and Inbox Rules + Startup in SettingsView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    const { unmount } = render(<TopBar />);
    await user.click(screen.getByRole('button', { name: /minimize window/i }));
    expect(api.windowMinimize).toHaveBeenCalled();
    unmount();

    render(<SettingsView />);
    await user.click(screen.getByLabelText(/start with windows/i));
    await user.type(screen.getByLabelText(/rule match value/i), '@stripe.com');
    await user.click(screen.getByRole('button', { name: /add rule/i }));
    expect(api.saveRule).toHaveBeenCalledWith(
      expect.objectContaining({ matchValue: '@stripe.com' })
    );
  });

  it('supports 1-click Unsubscribe and AI Thread Summary in ThreadReader', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().selectThread('t-2');

    const user = userEvent.setup();
    render(<ThreadReader />);

    await user.click(screen.getByRole('button', { name: /unsubscribe/i }));
    expect(api.unsubscribeMessage).toHaveBeenCalledWith('m-2');

    await user.click(screen.getByRole('button', { name: /ai summary/i }));
    await waitFor(() => {
      expect(api.summarizeThread).toHaveBeenCalledWith('t-2');
      expect(screen.getByText(/Elena invited Alex/i)).toBeInTheDocument();
    });
  });

  it('supports Insert Free Slots, AI Draft Reply, and Undo Send grace queue in MailComposerModal', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().openComposer({
      accountId: 'acc-work',
      to: 'elena@northstar.io',
      subject: 'Re: Q1 Roadmap',
      inReplyToThreadId: 't-1',
      mode: 'reply'
    });

    const user = userEvent.setup();
    render(<MailComposerModal />);

    await user.click(screen.getByRole('button', { name: /insert free slots/i }));
    await waitFor(() => {
      expect(api.findFreeSlots).toHaveBeenCalled();
    });

    await user.click(screen.getByRole('button', { name: /ai draft/i }));
    await waitFor(() => {
      expect(api.draftReply).toHaveBeenCalledWith('t-1', 'concise');
    });

    await user.click(screen.getByRole('button', { name: /send email/i }));
    expect(api.scheduleSend).toHaveBeenCalled();
    expect(useAppStore.getState().pendingUndoSend).not.toBeNull();
  });

  it('supports Copy Free Slots in CalendarView and Meeting Prep + single-occurrence exception in EventEditorModal', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    const { unmount } = render(<CalendarView />);
    await user.click(screen.getByRole('button', { name: /copy free slots/i }));
    expect(api.findFreeSlots).toHaveBeenCalled();
    unmount();

    useAppStore.getState().openEventEditor({
      id: 'ev-rec',
      accountId: 'acc-work',
      calendarId: 'cal-work',
      title: 'Daily Standup',
      startAt: '2026-12-14T09:30:00.000Z',
      endAt: '2026-12-14T10:00:00.000Z',
      rrule: 'FREQ=DAILY',
      attendees: [{ email: 'elena@northstar.io', status: 'accepted' }],
      occurrenceOriginalStartAt: '2026-12-16T09:30:00.000Z',
      occurrenceOriginalEndAt: '2026-12-16T10:00:00.000Z'
    });

    render(<EventEditorModal />);
    await waitFor(() => {
      expect(api.getMeetingPrep).toHaveBeenCalledWith(['elena@northstar.io']);
      expect(screen.getByText(/Q1 Roadmap Kickoff Invite/i)).toBeInTheDocument();
    });

    // Critical #1: occurrence dates must NOT be inverted when master startAt is 2 days earlier!
    await user.click(screen.getByLabelText(/this occurrence only/i));
    await user.click(screen.getByRole('button', { name: /save event/i }));
    expect(api.saveOccurrenceException).toHaveBeenCalledWith(
      'ev-rec',
      '2026-12-16T09:30:00.000Z',
      expect.objectContaining({
        title: 'Daily Standup',
        startAt: '2026-12-16T09:30:00.000Z',
        endAt: '2026-12-16T10:00:00.000Z'
      })
    );
  });
});
