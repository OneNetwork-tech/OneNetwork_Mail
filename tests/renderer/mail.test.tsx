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

  it('never falls back to raw unsanitized bodyHtml when sanitizedHtml is empty', async () => {
    installMockMeridian({
      getThread: async () => [
        {
          id: 'm-empty',
          accountId: 'acc-work',
          folderId: 'f-w-in',
          remoteUid: null,
          messageIdHeader: null,
          threadId: 't-empty',
          subject: 'Form-only tracker',
          fromName: 'Tracker',
          fromEmail: 'track@evil.com',
          to: [],
          cc: [],
          bcc: [],
          snippet: '',
          bodyText: '',
          bodyHtml: '<img src="https://evil.com/leak.gif" alt="LEAKED_PIXEL" />',
          sanitizedHtml: '',
          blockedRemoteCount: 1,
          senderTrusted: false,
          attachments: [],
          date: '2026-12-16T09:00:00.000Z',
          isRead: true,
          isStarred: false,
          isPinned: false,
          isFocused: true,
          isArchived: false,
          isTrashed: false,
          isDraft: false,
          snoozedUntil: null,
          hasAttachments: false,
          icsPayload: null,
          icsRsvpStatus: null,
          createdAt: '2026-12-16T09:00:00.000Z'
        }
      ]
    });
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().selectThread('t-empty');

    render(<ThreadReader />);
    expect(screen.queryByAltText('LEAKED_PIXEL')).toBeNull();
  });
});
