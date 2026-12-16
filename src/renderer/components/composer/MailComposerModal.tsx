import React, { useEffect, useState } from 'react';
import { Bold, Italic, List, Paperclip, Save, Send, Trash2, X } from 'lucide-react';
import type { EmailAddress } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

function parseRecipients(raw: string): EmailAddress[] {
  return raw
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((email) => ({ email }));
}

export function MailComposerModal(): React.ReactElement | null {
  const draft = useAppStore((s) => s.composerDraft);
  const closeComposer = useAppStore((s) => s.closeComposer);
  const accounts = useAppStore((s) => s.accounts);
  const sendComposedMail = useAppStore((s) => s.sendComposedMail);
  const pushToast = useAppStore((s) => s.pushToast);

  const [accountId, setAccountId] = useState('');
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [attachments, setAttachments] = useState<
    Array<{ filename: string; path: string; sizeBytes: number }>
  >([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setAccountId(draft.accountId);
    setTo(draft.to);
    setCc(draft.cc);
    setBcc(draft.bcc);
    setShowCcBcc(Boolean(draft.cc || draft.bcc));
    setSubject(draft.subject);
    setBodyText(draft.bodyText);
    setDraftId(draft.draftId);
    setAttachments([]);
  }, [draft]);

  if (!draft) return null;

  const mailAccounts = accounts.filter((a) => a.capabilities.mail);

  const insertFormatting = (prefix: string, suffix = prefix): void => {
    setBodyText((prev) => `${prev}${prev ? ' ' : ''}${prefix}text${suffix}`);
  };

  const handleSaveDraft = async (): Promise<void> => {
    if (!accountId) return;
    const res = await window.meridian.saveDraft({
      id: draftId,
      accountId,
      to: parseRecipients(to),
      cc: parseRecipients(cc),
      bcc: parseRecipients(bcc),
      subject,
      bodyText,
      bodyHtml: `<p>${bodyText.replace(/\n/g, '<br/>')}</p>`,
      threadId: draft.inReplyToThreadId
    });
    setDraftId(res.draftId);
    pushToast({ tone: 'info', title: 'Draft saved locally' });
  };

  const handleAttach = async (): Promise<void> => {
    const picked = await window.meridian.pickAttachments();
    if (picked.length > 0) {
      setAttachments((prev) => [...prev, ...picked]);
    }
  };

  const handleSend = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const toList = parseRecipients(to);
    if (!accountId || toList.length === 0) return;

    setSending(true);
    try {
      await sendComposedMail({
        accountId,
        to: toList,
        cc: parseRecipients(cc),
        bcc: parseRecipients(bcc),
        subject: subject.trim() || '(No Subject)',
        bodyText,
        bodyHtml: `<p>${bodyText.replace(/\n/g, '<br/>')}</p>`,
        inReplyToThreadId: draft.inReplyToThreadId,
        draftId,
        attachments: attachments.map((a) => ({ filename: a.filename, path: a.path }))
      });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Failed to send email',
        detail: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={closeComposer}
    >
      <div
        role="dialog"
        aria-label="Compose Email"
        className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        style={{ backgroundColor: 'var(--bg-panel)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="text-sm font-semibold">
            {draft.mode === 'reply'
              ? 'Reply'
              : draft.mode === 'reply_all'
                ? 'Reply All'
                : draft.mode === 'forward'
                  ? 'Forward'
                  : 'New Message'}
          </h2>
          <button
            type="button"
            onClick={closeComposer}
            aria-label="Close composer"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-500/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSend(e)} className="flex flex-col text-xs">
          <div className="divide-y px-5">
            <div className="flex items-center gap-3 py-2">
              <label htmlFor="compose-from" className="w-16 font-medium text-slate-400">
                From
              </label>
              <select
                id="compose-from"
                aria-label="From account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="flex-1 bg-transparent py-1 outline-none"
              >
                {mailAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-slate-900 text-slate-100">
                    {acc.name} &lt;{acc.email}&gt;
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowCcBcc((v) => !v)}
                className="text-slate-400 hover:text-indigo-400"
              >
                Cc / Bcc
              </button>
            </div>

            <div className="flex items-center gap-3 py-2">
              <label htmlFor="compose-to" className="w-16 font-medium text-slate-400">
                To
              </label>
              <input
                id="compose-to"
                type="text"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="recipient@example.com"
                className="flex-1 bg-transparent py-1 outline-none"
              />
            </div>

            {showCcBcc && (
              <>
                <div className="flex items-center gap-3 py-2">
                  <label htmlFor="compose-cc" className="w-16 font-medium text-slate-400">
                    Cc
                  </label>
                  <input
                    id="compose-cc"
                    type="text"
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    className="flex-1 bg-transparent py-1 outline-none"
                  />
                </div>
                <div className="flex items-center gap-3 py-2">
                  <label htmlFor="compose-bcc" className="w-16 font-medium text-slate-400">
                    Bcc
                  </label>
                  <input
                    id="compose-bcc"
                    type="text"
                    value={bcc}
                    onChange={(e) => setBcc(e.target.value)}
                    className="flex-1 bg-transparent py-1 outline-none"
                  />
                </div>
              </>
            )}

            <div className="flex items-center gap-3 py-2">
              <label htmlFor="compose-subject" className="w-16 font-medium text-slate-400">
                Subject
              </label>
              <input
                id="compose-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="flex-1 bg-transparent py-1 text-sm font-medium outline-none"
              />
            </div>
          </div>

          {/* Formatting Toolbar */}
          <div
            className="flex items-center gap-1 border-y px-5 py-1.5"
            style={{ backgroundColor: 'var(--bg-sidebar)' }}
          >
            <button
              type="button"
              title="Bold"
              onClick={() => insertFormatting('**')}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Italic"
              onClick={() => insertFormatting('_')}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Bullet list"
              onClick={() => setBodyText((p) => `${p}\n- `)}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Attach files"
              onClick={() => void handleAttach()}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
            >
              <Paperclip className="h-3.5 w-3.5" />
            </button>
          </div>

          <textarea
            aria-label="Message body"
            rows={11}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder="Write your message..."
            className="w-full resize-none bg-transparent px-5 py-4 text-sm outline-none"
          />

          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t px-5 py-2">
              {attachments.map((att, idx) => (
                <span
                  key={`${att.path}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]"
                >
                  <Paperclip className="h-3 w-3 text-indigo-400" />
                  {att.filename}
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div
            className="flex items-center justify-between border-t px-5 py-3"
            style={{ backgroundColor: 'var(--bg-sidebar)' }}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium hover:border-indigo-500/50"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  if (draftId) void window.meridian.deleteDraft(draftId);
                  closeComposer();
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400"
                title="Discard"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={sending}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send Email
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
