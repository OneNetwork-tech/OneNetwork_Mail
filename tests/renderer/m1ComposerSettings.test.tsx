import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { MailComposerModal } from '../../src/renderer/components/composer/MailComposerModal';
import { SettingsView } from '../../src/renderer/components/settings/SettingsView';

describe('Meridian 2.0 M1 Task 4: Per-Account Signatures, /Slash Templates, Follow-Up Toggle & Settings CRUD', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('auto-selects account default signature, swaps cleanly on From change without touching typed body, and skips on draft resume (Review Focus #2)', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().openComposer({
      accountId: 'acc-work',
      to: 'elena@northstar.io',
      subject: 'Update',
      mode: 'new'
    });

    const user = userEvent.setup();
    const { unmount } = render(<MailComposerModal />);

    // Default work signature preview is visible
    expect(screen.getByText(/Signature \(Northstar Default\)/i)).toBeInTheDocument();
    const bodyInput = screen.getByLabelText(/message body/i);
    await user.type(bodyInput, 'Hello Elena, here is the status.');

    // Switch From account to Personal -> signature swaps, typed body remains intact!
    await user.selectOptions(screen.getByLabelText(/from account/i), 'acc-personal');
    expect((bodyInput as HTMLTextAreaElement).value).toBe('Hello Elena, here is the status.');
    expect(screen.getByText(/Alex R\./i)).toBeInTheDocument();

    // Select Follow-up reminder (3 days) and send
    await user.selectOptions(screen.getByLabelText(/follow-up reminder/i), '3');
    await user.click(screen.getByRole('button', { name: /send email/i }));
    await waitFor(() => {
      expect(api.scheduleSend).toHaveBeenCalledWith(
        expect.objectContaining({
          bodyHtml: expect.stringContaining('data-meridian-signature="true"'),
          followUpRemindAt: expect.any(String)
        }),
        expect.any(String),
        { isUndoGrace: true }
      );
    });
    unmount();

    // Resuming an existing draft must NOT auto-select a signature
    useAppStore.getState().openComposer({
      accountId: 'acc-work',
      to: 'elena@northstar.io',
      subject: 'Draft Subject',
      bodyText: 'Draft body',
      draftId: 'draft-99',
      skipAutoSignature: true,
      mode: 'new'
    });
    render(<MailComposerModal />);
    expect((screen.getByLabelText(/signature/i) as HTMLSelectElement).value).toBe('');
  });

  it('expands /slash templates in composer and pops out unsaved composer draft', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().openComposer({
      accountId: 'acc-work',
      to: 'elena@northstar.io',
      mode: 'new'
    });

    const user = userEvent.setup();
    render(<MailComposerModal />);

    const bodyInput = screen.getByLabelText(/message body/i);
    await user.type(bodyInput, '/fol');
    const tplBtn = await screen.findByRole('button', { name: /\/followup/i });
    await user.click(tplBtn);

    expect((bodyInput as HTMLTextAreaElement).value).toContain('floating this back');
    expect((screen.getByLabelText(/^subject$/i) as HTMLInputElement).value).toBe('Quick follow-up');

    await user.click(screen.getByRole('button', { name: /pop out composer/i }));
    expect(api.openPopout).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'composer',
        draft: expect.objectContaining({
          to: 'elena@northstar.io',
          subject: 'Quick follow-up'
        })
      })
    );
    expect(useAppStore.getState().composerDraft).toBeNull();
  });

  it('manages Email Signatures and /Slash Templates inside SettingsView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<SettingsView />);

    await user.type(screen.getByLabelText(/signature name/i), 'Sales Sig');
    await user.type(screen.getByLabelText(/signature html/i), '<p>Thanks, Alex</p>');
    await user.click(screen.getByRole('button', { name: /save signature/i }));
    expect(api.saveSignature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Sales Sig', html: '<p>Thanks, Alex</p>' })
    );

    await user.type(screen.getByLabelText(/template name/i), 'Intro Note');
    await user.type(screen.getByLabelText(/template shortcut/i), '/intro');
    await user.type(screen.getByLabelText(/template body/i), 'Nice to meet you!');
    await user.click(screen.getByRole('button', { name: /save template/i }));
    expect(api.saveTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Intro Note',
        shortcut: '/intro',
        bodyText: 'Nice to meet you!'
      })
    );
  });
});
