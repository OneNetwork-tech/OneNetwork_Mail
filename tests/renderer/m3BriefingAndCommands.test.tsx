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
});
