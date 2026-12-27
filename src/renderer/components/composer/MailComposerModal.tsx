import React from 'react';
import { useAppStore } from '../../store/appStore';
import { MailComposerView } from './MailComposerView';

export function MailComposerModal(): React.ReactElement | null {
  const draft = useAppStore((s) => s.composerDraft);
  const closeComposer = useAppStore((s) => s.closeComposer);
  const openPopout = useAppStore((s) => s.openPopout);

  if (!draft) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={closeComposer}
    >
      <MailComposerView
        draft={draft}
        onClose={closeComposer}
        onPopout={(payload) => {
          void openPopout({ kind: 'composer', draft: payload });
          closeComposer();
        }}
      />
    </div>
  );
}
