import React, { useEffect, useRef, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { useAppStore, type ComposerDraftState } from '../../store/appStore';
import { MailComposerView, type MailComposerHandle } from '../composer/MailComposerView';
import { ThreadReader } from '../mail/ThreadReader';
import { EventEditorModal } from '../calendar/EventEditorModal';
import { AppLockOverlay } from '../security/AppLockOverlay';

export interface PopoutShellProps {
  hash?: string;
}

export function PopoutShell({ hash }: PopoutShellProps): React.ReactElement {
  const effectiveHash = hash ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const initialized = useAppStore((s) => s.initialized);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const selectThread = useAppStore((s) => s.selectThread);
  const isAppLocked = useAppStore((s) => s.isAppLocked);
  const isWindowMaximized = useAppStore((s) => s.isWindowMaximized);
  const setWindowMaximized = useAppStore((s) => s.setWindowMaximized);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  const composerMatch = effectiveHash.match(/^#popout\/composer\/(.+)$/);
  const threadMatch = effectiveHash.match(/^#popout\/thread\/(.+)$/);
  const composerToken = composerMatch ? decodeURIComponent(composerMatch[1]) : null;
  const popoutThreadId = threadMatch ? decodeURIComponent(threadMatch[1]) : null;

  const [popoutDraft, setPopoutDraft] = useState<ComposerDraftState | null>(null);
  const [loading, setLoading] = useState(true);
  const composerRef = useRef<MailComposerHandle | null>(null);
  const closingRef = useRef(false);

  useEffect(() => {
    let active = true;
    const init = async (): Promise<void> => {
      if (!initialized) {
        await bootstrap();
      }
      if (!active) return;
      if (useAppStore.getState().isAppLocked) {
        setLoading(false);
        return;
      }

      if (composerToken) {
        const consumed = await window.meridian?.consumePopoutDraft?.(composerToken);
        if (!active) return;
        const accs = useAppStore.getState().accounts;
        const defaultAcc = accs.find((a) => a.capabilities.mail)?.id ?? accs[0]?.id ?? '';
        setPopoutDraft({
          accountId: consumed?.accountId || defaultAcc,
          to: consumed?.to ?? '',
          cc: consumed?.cc ?? '',
          bcc: consumed?.bcc ?? '',
          subject: consumed?.subject ?? '',
          bodyText: consumed?.bodyText ?? '',
          bodyHtml: consumed?.bodyHtml ?? '',
          inReplyToThreadId: consumed?.inReplyToThreadId,
          draftId: consumed?.draftId,
          attachments: consumed?.attachments,
          followUpDays: consumed?.followUpDays,
          activeSignatureId: consumed?.activeSignatureId,
          mode: consumed?.mode ?? 'new'
        });
      } else if (popoutThreadId) {
        await selectThread(popoutThreadId);
      }
      if (active) setLoading(false);
    };
    void init();

    // Sync updates from main window (preserve allowRemoteImages & avoid re-marking unread threads read)
    const api = window.meridian;
    const unsubs = api
      ? [
          api.onMailUpdated(() => {
            if (useAppStore.getState().isAppLocked) return;
            if (popoutThreadId) {
              const s = useAppStore.getState();
              void s.selectThread(popoutThreadId, {
                allowRemoteImages: s.allowRemoteImagesForThread,
                markRead: false
              });
            }
            void useAppStore.getState().refreshM1Meta();
          }),
          ...(api.onWindowMaximized
            ? [
                api.onWindowMaximized((maximized) => {
                  useAppStore.getState().setWindowMaximized(maximized);
                })
              ]
            : []),
          ...(api.onAppLockChanged
            ? [
                api.onAppLockChanged((locked) => {
                  useAppStore.setState({ isAppLocked: locked });
                })
              ]
            : [])
        ]
      : [];

    // Flush unsaved composer draft on Alt+F4 / OS close (guard against double-flush)
    const onBeforeUnload = (): void => {
      if (composerToken && !closingRef.current) {
        closingRef.current = true;
        void composerRef.current?.flushUnsavedDraft();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [initialized, isAppLocked, bootstrap, composerToken, popoutThreadId, selectThread]);

  const handleCloseWindow = async (): Promise<void> => {
    if (composerToken && !closingRef.current) {
      closingRef.current = true;
      await composerRef.current?.flushUnsavedDraft();
    }
    await window.meridian?.windowClose?.();
  };

  const isMac = typeof window !== 'undefined' && window.meridian?.platform === 'darwin';

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {/* Frameless Pop-Out Titlebar */}
      <header
        className={`meridian-drag flex h-10 shrink-0 items-center justify-between border-b pr-3 ${
          isMac ? 'pl-20' : 'pl-3'
        }`}
        style={{ backgroundColor: 'var(--bg-sidebar)' }}
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="flex h-5 w-5 items-center justify-center rounded bg-gradient-to-br from-indigo-600 to-sky-500 text-[9px] font-bold text-white">
            ON
          </span>
          <span>{composerToken ? 'Compose — OneNetwork Mail' : 'Message — OneNetwork Mail'}</span>
        </div>
        {!isMac && (
          <div className="meridian-no-drag flex items-center">
            <button
              type="button"
              aria-label="Minimize window"
              onClick={() => void window.meridian?.windowMinimize?.()}
              className="flex h-7 w-8 items-center justify-center rounded text-slate-400 hover:bg-slate-500/15 hover:text-slate-100"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={isWindowMaximized ? 'Restore window' : 'Maximize window'}
              onClick={() => {
                void window.meridian?.windowToggleMaximize?.().then((maximized) => {
                  if (typeof maximized === 'boolean') {
                    setWindowMaximized(maximized);
                  }
                });
              }}
              className="flex h-7 w-8 items-center justify-center rounded text-slate-400 hover:bg-slate-500/15 hover:text-slate-100"
            >
              {isWindowMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
            </button>
            <button
              type="button"
              aria-label="Close window"
              onClick={() => void handleCloseWindow()}
              className="flex h-7 w-8 items-center justify-center rounded text-slate-400 hover:bg-rose-600 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
            Loading...
          </div>
        ) : composerToken && popoutDraft ? (
          <MailComposerView
            ref={composerRef}
            draft={popoutDraft}
            isPopout
            onClose={() => {
              closingRef.current = true;
              void window.meridian?.windowClose?.();
            }}
            onAfterSend={() => {
              closingRef.current = true;
              void window.meridian?.windowClose?.();
            }}
          />
        ) : popoutThreadId ? (
          <ThreadReader isPopout onClosePopout={() => void window.meridian?.windowClose?.()} />
        ) : (
          <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
            Unknown pop-out view.
          </div>
        )}
      </div>

      <EventEditorModal />
      <AppLockOverlay />

      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className="cursor-pointer rounded-xl border px-3.5 py-2.5 text-xs shadow-lg"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="font-semibold">{t.title}</div>
              {t.detail && <div className="mt-0.5 text-slate-400">{t.detail}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
