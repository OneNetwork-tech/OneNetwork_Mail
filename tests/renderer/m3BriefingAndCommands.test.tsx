import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { BriefingView } from '../../src/renderer/components/briefing/BriefingView';
import { UnifiedSearchModal } from '../../src/renderer/components/search/UnifiedSearchModal';
import { CommandPalette } from '../../src/renderer/components/command-palette/CommandPalette';

describe('Meridian 2.0 M3 Task 3: BriefingView, NL Search Chips & Actionable Command Palette', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('renders Morning Daily Briefing stats/sections, supports AI Enhance, and runs 1-click actions', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<BriefingView />);

    expect(screen.getByText(/good morning/i)).toBeInTheDocument();
    expect(screen.getByText('Architecture Review')).toBeInTheDocument();
    expect(screen.getByText('Finalize Q1 launch checklist')).toBeInTheDocument();
    expect(screen.getAllByText('Q1 Roadmap Kickoff Invite').length).toBeGreaterThanOrEqual(1);

    // Explicit AI Enhance button invokes getDailyBriefing({ enhanceWithAi: true })
    await user.click(screen.getByRole('button', { name: /ai enhance/i }));
    expect(api.getDailyBriefing).toHaveBeenCalledWith({ enhanceWithAi: true });
    expect(screen.getByText(/ai executive brief/i)).toBeInTheDocument();

    // Protect Focus Time button works directly from Briefing
    await user.click(screen.getByRole('button', { name: /protect focus time/i }));
    expect(api.scheduleFocusTime).toHaveBeenCalledWith({ days: 7 });
  });

  it('displays live parsed NL filter chips in UnifiedSearchModal', async () => {
    installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().setSearchOpen(true);

    const user = userEvent.setup();
    render(<UnifiedSearchModal />);

    const input = screen.getByPlaceholderText(/search emails and calendar/i);
    await user.type(input, 'from:elena is:unread has:attachment');

    expect(screen.getByText('From: elena')).toBeInTheDocument();
    expect(screen.getByText('Unread')).toBeInTheDocument();
    expect(screen.getByText('Has attachment')).toBeInTheDocument();
  });

  it('executes NL commands in CommandPalette: immediate task creation and pre-filled event editor (Review Focus #5)', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().setCommandPaletteOpen(true);

    const user = userEvent.setup();
    render(<CommandPalette />);

    const input = screen.getByPlaceholderText(/type a command/i);
    await user.type(input, 'add task Ship M3 45m');
    await user.click(screen.getByRole('button', { name: /add task.*ship m3/i }));

    expect(api.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Ship M3', durationMinutes: 45 })
    );

    // New event opens EventEditorModal pre-filled instead of silently saving to wrong calendar
    act(() => {
      useAppStore.getState().setCommandPaletteOpen(true);
    });
    const input2 = screen.getByPlaceholderText(/type a command/i);
    await user.type(input2, 'new event Roadmap Review tomorrow at 2pm');
    await user.click(screen.getByRole('button', { name: /schedule event.*roadmap review/i }));

    expect(api.saveEvent).not.toHaveBeenCalled();
    expect(useAppStore.getState().eventEditorDraft?.title).toBe('Roadmap Review');
  });

  it('opens recurring calendar hits from UnifiedSearchModal with master baseStartAt and occurrenceOriginalStartAt (Critical #1)', async () => {
    installMockMeridian({
      unifiedSearch: async () => ({
        messages: [],
        events: [
          {
            id: 'rec-1',
            accountId: 'acc-work',
            calendarId: 'cal-work',
            remoteUid: 'uid-rec-1',
            etag: null,
            title: 'Morning Standup',
            description: '',
            location: '',
            meetingUrl: null,
            startAt: '2026-12-28T09:30:00.000Z',
            endAt: '2026-12-28T10:00:00.000Z',
            baseStartAt: '2026-12-21T09:30:00.000Z',
            baseEndAt: '2026-12-21T10:00:00.000Z',
            isAllDay: false,
            timezone: 'UTC',
            rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
            status: 'confirmed',
            rsvpStatus: 'accepted',
            attendees: [],
            reminderMinutes: 10,
            sourceMessageId: null,
            updatedAt: '2026-12-21T09:00:00.000Z'
          }
        ]
      })
    });
    await useAppStore.getState().bootstrap();
    useAppStore.getState().setSearchOpen(true);

    const user = userEvent.setup();
    render(<UnifiedSearchModal />);

    await user.type(screen.getByPlaceholderText(/search emails and calendar/i), 'today');
    const hit = await screen.findByRole('button', { name: /morning standup/i });
    await user.click(hit);

    const draft = useAppStore.getState().eventEditorDraft;
    expect(draft?.startAt).toBe('2026-12-21T09:30:00.000Z');
    expect(draft?.occurrenceOriginalStartAt).toBe('2026-12-28T09:30:00.000Z');
  });
});
