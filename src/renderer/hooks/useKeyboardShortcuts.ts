import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/appStore';

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  const ce = target.getAttribute('contenteditable');
  if (ce !== null && ce !== 'false') return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

export function useKeyboardShortcuts(): void {
  const pendingG = useRef<number>(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const store = useAppStore.getState();
      if (store.isAppLocked) return;
      const ctrl = e.ctrlKey || e.metaKey;

      // Global chord shortcuts work everywhere
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        store.setCommandPaletteOpen(!store.commandPaletteOpen);
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        store.setSearchOpen(true);
        return;
      }
      if (ctrl && e.key === '0') {
        e.preventDefault();
        store.setActiveView('briefing');
        return;
      }
      if (ctrl && e.key === '1') {
        e.preventDefault();
        store.setActiveView('mail');
        return;
      }
      if (ctrl && e.key === '2') {
        e.preventDefault();
        store.setActiveView('calendar');
        return;
      }
      if (ctrl && e.key === '3') {
        e.preventDefault();
        store.setActiveView('split');
        return;
      }
      if (ctrl && e.key === ',') {
        e.preventDefault();
        store.setActiveView('settings');
        return;
      }
      if (e.key === 'Escape') {
        if (store.commandPaletteOpen) store.setCommandPaletteOpen(false);
        else if (store.searchOpen) store.setSearchOpen(false);
        else if (store.composerDraft) store.closeComposer();
        else if (store.eventEditorDraft) store.closeEventEditor();
        return;
      }

      // Single-key shortcuts NEVER fire while typing in editable elements or when modals are open
      if (
        ctrl ||
        e.altKey ||
        isEditableElement(e.target) ||
        isEditableElement(document.activeElement) ||
        store.composerDraft !== null ||
        store.eventEditorDraft !== null ||
        store.commandPaletteOpen ||
        store.searchOpen
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      const now = Date.now();

      if (pendingG.current > 0 && now - pendingG.current < 900) {
        pendingG.current = 0;
        if (key === 'b') {
          e.preventDefault();
          store.setActiveView('briefing');
          return;
        }
        if (key === 'm') {
          e.preventDefault();
          store.setActiveView('mail');
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          store.setActiveView('calendar');
          return;
        }
      }

      if (key === 'g') {
        pendingG.current = now;
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        store.setSearchOpen(true);
        return;
      }

      if (key === 'c') {
        e.preventDefault();
        store.openComposer();
        return;
      }

      // Thread navigation & triage shortcuts ONLY apply in Mail or Split views
      if (store.activeView !== 'mail' && store.activeView !== 'split') {
        return;
      }

      const { threads, activeThreadId, activeMessages } = store;
      const currentIdx = threads.findIndex((t) => t.threadId === activeThreadId);

      if (key === 'j' && threads.length > 0) {
        e.preventDefault();
        const nextIdx = Math.min(threads.length - 1, currentIdx + 1);
        void store.selectThread(threads[nextIdx].threadId);
        return;
      }
      if (key === 'k' && threads.length > 0) {
        e.preventDefault();
        const prevIdx = Math.max(0, currentIdx - 1);
        void store.selectThread(threads[prevIdx].threadId);
        return;
      }

      if (!activeThreadId) return;
      const latest = activeMessages[activeMessages.length - 1];

      if (key === 'e') {
        e.preventDefault();
        void store.updateThreadFlags(activeThreadId, { isArchived: true });
      } else if (key === 's') {
        e.preventDefault();
        void store.updateThreadFlags(activeThreadId, { isStarred: !latest?.isStarred });
      } else if (key === 'u') {
        e.preventDefault();
        void store.updateThreadFlags(activeThreadId, { isRead: false });
      } else if (e.key === '#') {
        e.preventDefault();
        void store.updateThreadFlags(activeThreadId, { isTrashed: true });
      } else if (key === 'h') {
        e.preventDefault();
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(9, 0, 0, 0);
        void store.snoozeThread(activeThreadId, tomorrow.toISOString());
      } else if (key === 'r' && latest) {
        e.preventDefault();
        store.openComposer({
          accountId: latest.accountId,
          to: latest.fromEmail,
          subject: latest.subject.startsWith('Re:') ? latest.subject : `Re: ${latest.subject}`,
          inReplyToThreadId: latest.threadId,
          mode: 'reply'
        });
      } else if (key === 'a' && latest) {
        e.preventDefault();
        store.openComposer({
          accountId: latest.accountId,
          to: latest.fromEmail,
          cc: latest.cc.map((c) => c.email).join(', '),
          subject: latest.subject.startsWith('Re:') ? latest.subject : `Re: ${latest.subject}`,
          inReplyToThreadId: latest.threadId,
          mode: 'reply_all'
        });
      } else if (key === 'f' && latest) {
        e.preventDefault();
        store.openComposer({
          accountId: latest.accountId,
          to: '',
          subject: latest.subject.startsWith('Fwd:') ? latest.subject : `Fwd: ${latest.subject}`,
          bodyText: `\n\n--- Forwarded ---\n${latest.bodyText}`,
          mode: 'forward'
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
