import React from 'react';
import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { ThreadList } from '../../src/renderer/components/mail/ThreadList';
import { ThreadReader } from '../../src/renderer/components/mail/ThreadReader';

describe('Unified Mail view (Task 6)', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('renders multi-account unified inbox threads and filters by Focused / Other', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<ThreadList />);

    expect(screen.getByText('Q1 Roadmap Kickoff Invite')).toBeInTheDocument();
    expect(screen.getByText('Systems Weekly Newsletter')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Focused' }));
    await waitFor(() => {
      expect(api.listThreads).toHaveBeenCalledWith(
        expect.objectContaining({ filterMode: 'focused' })
      );
    });
  });

  it('shows remote-image privacy banner, handles Always Trust Sender, inline RSVP, and Turn Email into Event', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().selectThread('t-1');

    const user = userEvent.setup();
    render(<ThreadReader />);

    expect(screen.getByText(/remote image.*blocked/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /always trust sender/i }));
    expect(api.setSenderTrusted).toHaveBeenCalledWith('elena@northstar.io', true);

    await user.click(screen.getByRole('button', { name: /^Accept$/i }));
    expect(api.rsvpInvite).toHaveBeenCalledWith('m-1', 'accepted');

    await user.click(screen.getByRole('button', { name: /schedule from email/i }));
    const editorDraft = useAppStore.getState().eventEditorDraft;
    expect(editorDraft).not.toBeNull();
    expect(editorDraft?.title).toContain('Q1 Roadmap Kickoff Invite');
    expect(editorDraft?.sourceMessageId).toBe('m-1');
  });
});
