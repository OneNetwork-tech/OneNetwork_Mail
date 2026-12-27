import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { SettingsView } from '../../src/renderer/components/settings/SettingsView';

describe('Meridian 2.0 M3 Task 4: Compound AND/OR Rules Builder, OOO Auto-Responders & Briefing Startup Toggle', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('creates a compound ANY/OR rule with multiple conditions and applyLabelId in SettingsView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<SettingsView />);

    await user.selectOptions(screen.getByLabelText(/rule match mode/i), 'any');
    await user.type(screen.getByPlaceholderText(/rule name/i), 'VIP Finance');
    await user.selectOptions(screen.getByLabelText('Rule match field'), 'from_domain');
    await user.type(screen.getByLabelText('Rule match value'), 'stripe.com');

    await user.click(screen.getByRole('button', { name: /add condition/i }));
    await user.selectOptions(screen.getByLabelText(/rule condition 2 field/i), 'has_attachment');

    await user.selectOptions(screen.getByLabelText(/rule apply label/i), 'lbl-fin');
    await user.click(screen.getByRole('button', { name: /add rule/i }));

    expect(api.saveRule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'VIP Finance',
        matchMode: 'any',
        conditions: expect.arrayContaining([
          expect.objectContaining({ field: 'from_domain', value: 'stripe.com' }),
          expect.objectContaining({ field: 'has_attachment' })
        ]),
        actions: expect.objectContaining({ applyLabelId: 'lbl-fin' })
      })
    );
  });

  it('saves per-account Out-of-Office auto-responder config and Open Daily Briefing on startup toggle', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<SettingsView />);

    // Toggle "Open Daily Briefing on startup" and save general settings
    await user.click(screen.getByLabelText(/open daily briefing on startup/i));
    await user.click(screen.getByRole('button', { name: /save settings/i }));
    expect(api.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ openBriefingOnStartup: true })
    );

    // Configure & save Out-of-Office responder for Northstar Work
    await user.selectOptions(screen.getByLabelText(/ooo account/i), 'acc-work');
    await user.click(screen.getByLabelText(/enable out-of-office/i));
    const subjectInput = screen.getByLabelText(/ooo subject/i);
    await user.clear(subjectInput);
    await user.type(subjectInput, 'On Vacation');
    await user.type(screen.getByLabelText(/ooo message/i), 'Back Monday!');
    await user.click(screen.getByLabelText(/same-domain colleagues only/i));
    await user.click(screen.getByRole('button', { name: /save out-of-office/i }));

    expect(api.saveOooConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-work',
        enabled: true,
        subject: 'On Vacation',
        bodyText: 'Back Monday!',
        internalOnly: true
      })
    );
  });

  it('displays persistent live OOO status badge (Server-synced vs Disabled) on mount in SettingsView (Important #5)', async () => {
    installMockMeridian({
      listOooConfigs: async () => [
        {
          accountId: 'acc-work',
          enabled: true,
          sessionId: 's-1',
          enabledAt: '2026-12-27T08:00:00.000Z',
          startAt: '2026-12-27T00:00:00.000Z',
          endAt: '2026-12-30T00:00:00.000Z',
          subject: 'OOO',
          bodyText: 'Away',
          internalOnly: false,
          remoteSyncedAt: '2026-12-27T08:05:00.000Z',
          updatedAt: '2026-12-27T08:05:00.000Z'
        }
      ]
    });
    await useAppStore.getState().bootstrap();

    render(<SettingsView />);
    expect(screen.getByTestId('ooo-status-badge')).toHaveTextContent(/server-synced/i);
  });
});
