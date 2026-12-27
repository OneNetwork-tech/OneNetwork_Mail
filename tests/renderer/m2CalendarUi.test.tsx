import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { CalendarView } from '../../src/renderer/components/calendar/CalendarView';
import { ThreadReader } from '../../src/renderer/components/mail/ThreadReader';

describe('Meridian 2.0 M2 Task 4: TasksPanel, PrivacyFocusModal, CalendarView Toolbar & Turn into Task', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('supports adding, toggling, and deleting tasks in TasksPanel docked inside CalendarView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<CalendarView />);

    // Existing seeded task visible in docked TasksPanel
    expect(screen.getByText('Finalize Q1 launch checklist')).toBeInTheDocument();
    expect(screen.getByLabelText(/time-block calendar/i)).toBeInTheDocument();

    // Quick-add a new task
    await user.type(screen.getByLabelText(/new task title/i), 'Review PR #42');
    await user.click(screen.getByRole('button', { name: /add task/i }));

    expect(api.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Review PR #42'
      })
    );

    // Toggle existing task
    await user.click(screen.getByLabelText(/toggle finalize q1 launch checklist/i));
    expect(api.toggleTask).toHaveBeenCalledWith('task-1');

    // Delete existing task
    await user.click(screen.getByLabelText(/delete finalize q1 launch checklist/i));
    expect(api.deleteTask).toHaveBeenCalledWith('task-1');
  });

  it('updates secondary timezone and triggers Focus Time protection from CalendarView toolbar', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<CalendarView />);

    const tzSelect = screen.getByLabelText(/secondary timezone/i);
    await user.selectOptions(tzSelect, 'Europe/London');
    expect(api.updateSettings).toHaveBeenCalledWith({ secondaryTimezone: 'Europe/London' });

    await user.click(screen.getByRole('button', { name: /protect focus time/i }));
    expect(api.scheduleFocusTime).toHaveBeenCalledWith({ days: 7 });
  });

  it('manages Busy Mirror rules and syncs mirrors in PrivacyFocusModal', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<CalendarView />);

    await user.click(screen.getByRole('button', { name: /busy mirroring/i }));
    expect(screen.getByRole('dialog', { name: /privacy shield/i })).toBeInTheDocument();

    // Sync Mirrors Now button
    await user.click(screen.getByRole('button', { name: /sync mirrors now/i }));
    expect(api.syncBusyMirrors).toHaveBeenCalled();

    // Add a new mirror rule
    await user.selectOptions(screen.getByLabelText(/source calendar/i), 'cal-work');
    await user.selectOptions(screen.getByLabelText(/target calendar/i), 'cal-personal');
    const labelInput = screen.getByLabelText(/busy label/i);
    await user.clear(labelInput);
    await user.type(labelInput, 'Work Block');
    await user.click(screen.getByRole('button', { name: /add rule/i }));

    expect(api.saveMirrorRule).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceCalendarId: 'cal-work',
        targetCalendarId: 'cal-personal',
        label: 'Work Block',
        enabled: true
      })
    );
  });

  it('creates a linked task directly from an email in ThreadReader via Turn into Task', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<ThreadReader />);

    await user.click(screen.getByRole('button', { name: /turn into task/i }));
    expect(api.saveTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Q1 Roadmap Kickoff Invite',
        sourceMessageId: 'm-1'
      })
    );
  });
});
