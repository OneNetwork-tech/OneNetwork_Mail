import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { AppLockOverlay } from '../../src/renderer/components/security/AppLockOverlay';
import { TopBar } from '../../src/renderer/components/shell/TopBar';
import { SettingsView } from '../../src/renderer/components/settings/SettingsView';

describe('Meridian 2.0 M4 Task 3: AppLockOverlay, TopBar Maximize/Lock & Security/Backup/Updates Settings', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('locks workspace on startup when appLockEnabled is true and unlocks only with valid PIN', async () => {
    installMockMeridian({
      getSettings: async () => ({
        theme: 'dark',
        density: 'comfortable',
        syncIntervalMinutes: 5,
        syncWindowDays: 60,
        syncMaxMessagesPerFolder: 200,
        closeToTray: true,
        blockRemoteImagesByDefault: true,
        googleClientId: '',
        googleClientSecretConfigured: false,
        microsoftClientId: '',
        microsoftTenant: 'common',
        appLockEnabled: true,
        appLockIdleMinutes: 15
      })
    });
    await useAppStore.getState().bootstrap();
    expect(useAppStore.getState().isAppLocked).toBe(true);

    const user = userEvent.setup();
    render(<AppLockOverlay />);

    expect(screen.getByRole('dialog', { name: /meridian app lock/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/enter pin/i), '9999');
    await user.click(screen.getByRole('button', { name: /unlock/i }));
    expect(screen.getByText(/incorrect pin/i)).toBeInTheDocument();
    expect(useAppStore.getState().isAppLocked).toBe(true);

    await user.clear(screen.getByLabelText(/enter pin/i));
    await user.type(screen.getByLabelText(/enter pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /unlock/i }));
    expect(useAppStore.getState().isAppLocked).toBe(false);
  });

  it('toggles TopBar Maximize/Restore label cleanly and exposes quick Lock App button when PIN is enabled', async () => {
    installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<TopBar />);

    const maxBtn = screen.getByRole('button', { name: /maximize window/i });
    await user.click(maxBtn);
    expect(screen.getByRole('button', { name: /restore window/i })).toBeInTheDocument();

    act(() => {
      useAppStore.setState((s) => ({ settings: { ...s.settings, appLockEnabled: true } }));
    });
    await user.click(screen.getByRole('button', { name: /lock app/i }));
    expect(useAppStore.getState().isAppLocked).toBe(true);
  });

  it('configures App Lock PIN, triggers Encrypted Backup export/restore, and checks updates in SettingsView', async () => {
    const api = installMockMeridian();
    await useAppStore.getState().bootstrap();

    const user = userEvent.setup();
    render(<SettingsView />);

    // Enable App Lock PIN
    await user.type(screen.getByLabelText(/new app lock pin/i), '4321');
    await user.click(screen.getByRole('button', { name: /enable app lock/i }));
    expect(api.setAppLockPin).toHaveBeenCalledWith('4321', 15);

    // Export & Restore Encrypted Backup
    await user.type(screen.getByLabelText(/backup password/i), 'SecretPass2026');
    await user.click(screen.getByRole('button', { name: /export encrypted backup/i }));
    expect(api.exportEncryptedBackup).toHaveBeenCalledWith('SecretPass2026');

    await user.click(screen.getByRole('button', { name: /restore encrypted backup/i }));
    expect(api.restoreEncryptedBackup).toHaveBeenCalledWith('SecretPass2026');

    // Check for Updates
    expect(screen.getByText(/meridian v2\.0\.0/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /check for updates/i }));
    expect(api.checkForUpdates).toHaveBeenCalled();
    expect(screen.getByText(/you are up to date/i)).toBeInTheDocument();
  });
});
