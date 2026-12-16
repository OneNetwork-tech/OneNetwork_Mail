import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { useKeyboardShortcuts } from '../../src/renderer/hooks/useKeyboardShortcuts';
import { UnifiedSearchModal } from '../../src/renderer/components/search/UnifiedSearchModal';
import { CommandPalette } from '../../src/renderer/components/command-palette/CommandPalette';
import { AccountsView } from '../../src/renderer/components/accounts/AccountsView';
import { SettingsView } from '../../src/renderer/components/settings/SettingsView';
import { SendersDirectoryView } from '../../src/renderer/components/senders/SendersDirectoryView';

function ShortcutHarness(): React.ReactElement {
  useKeyboardShortcuts();
  return (
    <div>
      <input aria-label="Typing Field" />
      <div contentEditable aria-label="Rich Field" suppressContentEditableWarning />
    </div>
  );
}

describe('Search, Command Palette, Keyboard Shortcuts, Accounts, Senders & Settings (Task 8)', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('triggers single-key triage shortcuts on body but ignores them inside editable inputs (Review Focus #5)', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().selectThread('t-1');

    render(<ShortcutHarness />);

    const input = screen.getByLabelText('Typing Field');
    input.focus();
    fireEvent.keyDown(input, { key: 'e' });
    fireEvent.keyDown(input, { key: 'c' });
    expect(api.updateThreadFlags).not.toHaveBeenCalledWith('t-1', { isArchived: true });
    expect(useAppStore.getState().composerDraft).toBeNull();

    const editable = screen.getByLabelText('Rich Field');
    editable.focus();
    fireEvent.keyDown(editable, { key: 'e' });
    expect(api.updateThreadFlags).not.toHaveBeenCalledWith('t-1', { isArchived: true });

    // Blur contenteditable and trigger on document body
    editable.blur();
    fireEvent.keyDown(document.body, { key: 'c' });
    expect(useAppStore.getState().composerDraft).not.toBeNull();

    useAppStore.getState().closeComposer();
    fireEvent.keyDown(document.body, { key: 'e' });
    await waitFor(() => {
      expect(api.updateThreadFlags).toHaveBeenCalledWith('t-1', { isArchived: true });
    });

    // Must NOT archive/trash threads when activeView is calendar or settings
    (api.updateThreadFlags as ReturnType<typeof import('vitest').vi.fn>).mockClear();
    useAppStore.getState().setActiveView('calendar');
    fireEvent.keyDown(document.body, { key: 'e' });
    fireEvent.keyDown(document.body, { key: '#' });
    expect(api.updateThreadFlags).not.toHaveBeenCalled();
  });

  it('searches across emails and calendar events in UnifiedSearchModal', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().setSearchOpen(true);

    const user = userEvent.setup();
    render(<UnifiedSearchModal />);

    await user.type(screen.getByPlaceholderText(/search emails and calendar events/i), 'Architecture');
    await waitFor(() => {
      expect(api.unifiedSearch).toHaveBeenCalledWith('Architecture', expect.any(Object));
      expect(screen.getByText('Q1 Roadmap Kickoff Invite')).toBeInTheDocument();
      expect(screen.getByText('Architecture Review')).toBeInTheDocument();
    });
  });

  it('opens CommandPalette and switches views via keyboard command', async () => {
    installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().setCommandPaletteOpen(true);

    const user = userEvent.setup();
    render(<CommandPalette />);

    await user.type(screen.getByPlaceholderText(/type a command/i), 'Calendar');
    await user.click(screen.getByRole('button', { name: /go to unified calendar/i }));
    expect(useAppStore.getState().activeView).toBe('calendar');
  });

  it('auto-fills IMAP/SMTP presets in AccountsView, renders SendersDirectoryView, and persists SettingsView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();
    await useAppStore.getState().refreshSenders();

    const user = userEvent.setup();
    const { unmount } = render(<AccountsView />);

    await user.selectOptions(screen.getByLabelText(/provider preset/i), 'icloud');
    const imapInput = screen.getByLabelText(/imap host/i) as HTMLInputElement;
    expect(imapInput.value).toBe('imap.mail.me.com');
    unmount();

    const sendersRender = render(<SendersDirectoryView />);
    expect(screen.getByText('Elena Vance')).toBeInTheDocument();
    sendersRender.unmount();

    render(<SettingsView />);
    const tenantSelect = screen.getByLabelText(/microsoft tenant/i);
    await user.selectOptions(tenantSelect, 'organizations');
    await user.click(screen.getByRole('button', { name: /save settings/i }));

    expect(api.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ microsoftTenant: 'organizations' })
    );
  });
});
