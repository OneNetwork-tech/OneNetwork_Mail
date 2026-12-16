import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { CalendarView } from '../../src/renderer/components/calendar/CalendarView';
import { EventEditorModal } from '../../src/renderer/components/calendar/EventEditorModal';
import { MailComposerModal } from '../../src/renderer/components/composer/MailComposerModal';

describe('Unified Calendar, Event Editor, and Mail Composer (Task 7)', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('renders overlaid multi-account events, conflict badges, and toggles calendar visibility', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<CalendarView />);

    expect(screen.getByText('Architecture Review')).toBeInTheDocument();
    expect(screen.getByText('Dentist Visit')).toBeInTheDocument();
    expect(screen.getAllByText(/overlap/i).length).toBeGreaterThanOrEqual(1);

    const personalCheckbox = screen.getByLabelText('Personal');
    await user.click(personalCheckbox);
    expect(api.setCalendarVisibility).toHaveBeenCalledWith('cal-personal', false);
  });

  it('creates an event via EventEditorModal and saves via window.meridian.saveEvent', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().openEventEditor({ title: '' });

    const user = userEvent.setup();
    render(<EventEditorModal />);

    await user.type(screen.getByLabelText(/event title/i), 'Launch Readiness Sync');
    await user.click(screen.getByRole('button', { name: /save event/i }));

    expect(api.saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Launch Readiness Sync'
      })
    );
  });

  it('auto-selects receiving account in MailComposerModal and sends via window.meridian.sendMail', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().openComposer({
      accountId: 'acc-personal',
      to: 'samira@gmail.com',
      subject: 'Re: Dinner',
      mode: 'reply'
    });

    const user = userEvent.setup();
    render(<MailComposerModal />);

    const fromSelect = screen.getByLabelText(/from account/i) as HTMLSelectElement;
    expect(fromSelect.value).toBe('acc-personal');

    await user.type(screen.getByLabelText(/message body/i), 'See you at 7:30 PM!');
    await user.click(screen.getByRole('button', { name: /send email/i }));

    expect(api.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-personal',
        subject: 'Re: Dinner',
        bodyText: expect.stringContaining('See you at 7:30 PM!')
      })
    );
  });
});
