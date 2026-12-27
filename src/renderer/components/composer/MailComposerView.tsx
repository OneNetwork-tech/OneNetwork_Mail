import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  BellRing,
  Bold,
  CalendarClock,
  Clock,
  ExternalLink,
  FileText,
  Italic,
  List,
  Paperclip,
  Save,
  Send,
  Sparkles,
  Trash2,
  Underline,
  X
} from 'lucide-react';
import type { EmailAddress, EmailTemplate, PopoutComposerPayload } from '../../../shared/types';
import { useAppStore, type ComposerDraftState } from '../../store/appStore';

function parseRecipients(raw: string): EmailAddress[] {
  return raw
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((email) => ({ email }));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textToHtml(text: string): string {
  return `<p>${escapeHtml(text).replace(/\n/g, '<br/>')}</p>`;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .trim();
}

export function buildOutgoingWithSignature(
  bodyText: string,
  bodyHtml: string,
  richMode: boolean,
  signatureHtml: string | null
): { bodyText: string; bodyHtml: string } {
  const baseHtml = richMode ? DOMPurify.sanitize(bodyHtml) : textToHtml(bodyText);
  if (!signatureHtml?.trim()) {
    return { bodyText, bodyHtml: baseHtml };
  }
  const cleanSig = DOMPurify.sanitize(signatureHtml);
  const sigPlain = htmlToPlainText(cleanSig);
  return {
    bodyText: sigPlain ? `${bodyText}\n\n-- \n${sigPlain}` : bodyText,
    bodyHtml: `${baseHtml}<div data-meridian-signature="true"><br/>--<br/>${cleanSig}</div>`
  };
}

export interface MailComposerHandle {
  flushUnsavedDraft: () => Promise<void>;
}

export interface MailComposerViewProps {
  draft: ComposerDraftState;
  isPopout?: boolean;
  onClose: () => void;
  onAfterSend?: () => void;
  onPopout?: (payload: PopoutComposerPayload) => void;
}

export const MailComposerView = React.forwardRef<MailComposerHandle, MailComposerViewProps>(
  function MailComposerView({ draft, isPopout = false, onClose, onAfterSend, onPopout }, ref) {
    const accounts = useAppStore((s) => s.accounts);
    const senders = useAppStore((s) => s.senders);
    const signatures = useAppStore((s) => s.signatures);
    const templates = useAppStore((s) => s.templates);
    const sendComposedMail = useAppStore((s) => s.sendComposedMail);
    const pushToast = useAppStore((s) => s.pushToast);

    const [accountId, setAccountId] = useState(draft.accountId);
    const [to, setTo] = useState(draft.to);
    const [cc, setCc] = useState(draft.cc);
    const [bcc, setBcc] = useState(draft.bcc);
    const [showCcBcc, setShowCcBcc] = useState(Boolean(draft.cc || draft.bcc));
    const [subject, setSubject] = useState(draft.subject);
    const [bodyText, setBodyText] = useState(draft.bodyText);
    const [bodyHtml, setBodyHtml] = useState(
      draft.bodyHtml || (draft.bodyText ? textToHtml(draft.bodyText) : '')
    );
    const [richMode, setRichMode] = useState(false);
    const [draftId, setDraftId] = useState<string | undefined>(draft.draftId);
    const [scheduleAt, setScheduleAt] = useState('');
    const [showSchedulePicker, setShowSchedulePicker] = useState(false);
    const [followUpDays, setFollowUpDays] = useState<number>(draft.followUpDays ?? 0);
    const [activeSignatureId, setActiveSignatureId] = useState<string>('');
    const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
    const [slashQuery, setSlashQuery] = useState<string | null>(null);
    const [attachments, setAttachments] = useState<
      Array<{ filename: string; path: string; sizeBytes: number }>
    >(
      (draft.attachments ?? []).map((a) => ({
        filename: a.filename,
        path: a.path,
        sizeBytes: a.sizeBytes ?? 0
      }))
    );
    const [sending, setSending] = useState(false);
    const [aiLoading, setAiLoading] = useState(false);
    const editorRef = useRef<HTMLDivElement | null>(null);
    const skipAutoFlushRef = useRef(false);
    const flushedRef = useRef(false);

    const latestDraftRef = useRef({
      draft,
      draftId,
      accountId,
      to,
      cc,
      bcc,
      subject,
      bodyText,
      bodyHtml,
      richMode
    });
    latestDraftRef.current = {
      draft,
      draftId,
      accountId,
      to,
      cc,
      bcc,
      subject,
      bodyText,
      bodyHtml,
      richMode
    };

    useEffect(() => {
      setAccountId(draft.accountId);
      setTo(draft.to);
      setCc(draft.cc);
      setBcc(draft.bcc);
      setShowCcBcc(Boolean(draft.cc || draft.bcc));
      setSubject(draft.subject);
      setBodyText(draft.bodyText);
      setBodyHtml(draft.bodyHtml || (draft.bodyText ? textToHtml(draft.bodyText) : ''));
      setRichMode(false);
      setDraftId(draft.draftId);
      setScheduleAt('');
      setShowSchedulePicker(false);
      setFollowUpDays(draft.followUpDays ?? 0);
      skipAutoFlushRef.current = false;
      flushedRef.current = false;
      setSlashQuery(null);
      setAttachments(
        (draft.attachments ?? []).map((a) => ({
          filename: a.filename,
          path: a.path,
          sizeBytes: a.sizeBytes ?? 0
        }))
      );

      // Auto-select account default signature unless resuming a saved draft / cancelled schedule
      if (draft.activeSignatureId !== undefined) {
        setActiveSignatureId(draft.activeSignatureId ?? '');
      } else if (draft.skipAutoSignature || draft.draftId) {
        setActiveSignatureId('');
      } else {
        const allSigs = useAppStore.getState().signatures;
        const def = allSigs.find((s) => s.accountId === draft.accountId && s.isDefault);
        setActiveSignatureId(def?.id ?? '');
      }
    }, [draft]);

    // Periodic local draft autosave every 15 seconds while editing
    useEffect(() => {
      const timer = setInterval(() => {
        const cur = latestDraftRef.current;
        if (skipAutoFlushRef.current || !cur.accountId) return;
        if (!cur.subject.trim() && !cur.bodyText.trim()) return;
        void window.meridian
          .saveDraft({
            id: cur.draftId,
            accountId: cur.accountId,
            to: parseRecipients(cur.to),
            cc: parseRecipients(cur.cc),
            bcc: parseRecipients(cur.bcc),
            subject: cur.subject,
            bodyText: cur.bodyText,
            bodyHtml: cur.richMode ? DOMPurify.sanitize(cur.bodyHtml) : textToHtml(cur.bodyText),
            threadId: cur.draft.inReplyToThreadId
          })
          .then((res) => {
            latestDraftRef.current.draftId = res.draftId;
            setDraftId(res.draftId);
          })
          .catch(() => {});
      }, 15_000);
      return () => clearInterval(timer);
    }, [draft]);

    useImperativeHandle(ref, () => ({
      flushUnsavedDraft: async () => {
        const cur = latestDraftRef.current;
        if (skipAutoFlushRef.current || flushedRef.current || !cur.accountId) return;
        if (!cur.subject.trim() && !cur.bodyText.trim()) return;
        flushedRef.current = true;
        const res = await window.meridian.saveDraft({
          id: cur.draftId,
          accountId: cur.accountId,
          to: parseRecipients(cur.to),
          cc: parseRecipients(cur.cc),
          bcc: parseRecipients(cur.bcc),
          subject: cur.subject,
          bodyText: cur.bodyText,
          bodyHtml: cur.richMode ? DOMPurify.sanitize(cur.bodyHtml) : textToHtml(cur.bodyText),
          threadId: cur.draft.inReplyToThreadId
        });
        latestDraftRef.current.draftId = res.draftId;
        setDraftId(res.draftId);
      }
    }));

    const mailAccounts = accounts.filter((a) => a.capabilities.mail);
    const accountSignatures = useMemo(
      () => signatures.filter((s) => s.accountId === accountId),
      [signatures, accountId]
    );
    const activeSignature = useMemo(
      () => signatures.find((s) => s.id === activeSignatureId) ?? null,
      [signatures, activeSignatureId]
    );

    const matchingTemplates = useMemo(() => {
      if (slashQuery === null) return [];
      const q = slashQuery.toLowerCase();
      return templates.filter(
        (t) => t.shortcut.includes(q) || t.name.toLowerCase().includes(q)
      );
    }, [templates, slashQuery]);

    const handleAccountChange = (nextAccountId: string): void => {
      setAccountId(nextAccountId);
      // Swap active signature to the new account's default without touching typed body
      const nextDefault = signatures.find((s) => s.accountId === nextAccountId && s.isDefault);
      setActiveSignatureId(nextDefault?.id ?? '');
    };

    const handleBodyTextChange = (nextText: string): void => {
      flushedRef.current = false;
      setBodyText(nextText);
      setBodyHtml(textToHtml(nextText));
      const match = nextText.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
      setSlashQuery(match ? match[1] : null);
    };

    const insertTemplate = (tpl: EmailTemplate, replaceSlash = false): void => {
      let nextBody = bodyText;
      if (replaceSlash) {
        nextBody = nextBody.replace(/(?:^|\s)\/[a-zA-Z0-9_-]*$/, (m) =>
          m.startsWith(' ') || m.startsWith('\n') ? `${m[0]}${tpl.bodyText}` : tpl.bodyText
        );
      } else {
        nextBody = bodyText ? `${bodyText}\n\n${tpl.bodyText}` : tpl.bodyText;
      }
      setBodyText(nextBody);
      const nextHtml = textToHtml(nextBody);
      setBodyHtml(nextHtml);
      if (editorRef.current) editorRef.current.innerHTML = nextHtml;
      if (!subject.trim() && tpl.subject) {
        setSubject(tpl.subject);
      }
      setSlashQuery(null);
      setTemplateMenuOpen(false);
    };

    const execRichCommand = (command: string): void => {
      if (!richMode) {
        setRichMode(true);
        setTimeout(() => {
          if (editorRef.current) {
            editorRef.current.innerHTML = DOMPurify.sanitize(bodyHtml || textToHtml(bodyText));
            editorRef.current.focus();
            document.execCommand?.(command);
          }
        }, 0);
        return;
      }
      editorRef.current?.focus();
      document.execCommand?.(command);
      if (editorRef.current) {
        setBodyHtml(editorRef.current.innerHTML);
        setBodyText(editorRef.current.innerText || '');
      }
    };

    const handleInsertFreeSlots = async (): Promise<void> => {
      const res = await window.meridian.findFreeSlots?.({ days: 5, minDurationMinutes: 30 });
      if (!res) return;
      const appended = bodyText ? `${bodyText}\n\n${res.formattedText}` : res.formattedText;
      setBodyText(appended);
      const nextHtml = textToHtml(appended);
      setBodyHtml(nextHtml);
      if (editorRef.current) editorRef.current.innerHTML = nextHtml;
      pushToast({ tone: 'info', title: 'Inserted free slots across all calendars' });
    };

    const handleAiDraft = async (): Promise<void> => {
      if (!draft.inReplyToThreadId || !window.meridian.draftReply) return;
      setAiLoading(true);
      try {
        const res = await window.meridian.draftReply(draft.inReplyToThreadId, 'concise');
        setBodyText(res.bodyText);
        const nextHtml = textToHtml(res.bodyText);
        setBodyHtml(nextHtml);
        if (editorRef.current) editorRef.current.innerHTML = nextHtml;
      } finally {
        setAiLoading(false);
      }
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
        bodyHtml: richMode ? DOMPurify.sanitize(bodyHtml) : textToHtml(bodyText),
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

      const rawRichHtml = editorRef.current?.innerHTML ?? bodyHtml;
      const outgoing = buildOutgoingWithSignature(
        bodyText,
        rawRichHtml,
        richMode,
        activeSignature?.html ?? null
      );
      const followUpRemindAt =
        followUpDays > 0
          ? new Date(Date.now() + followUpDays * 86_400_000).toISOString()
          : null;

      setSending(true);
      try {
        await sendComposedMail(
          {
            accountId,
            to: toList,
            cc: parseRecipients(cc),
            bcc: parseRecipients(bcc),
            subject: subject.trim() || '(No Subject)',
            bodyText: outgoing.bodyText,
            bodyHtml: outgoing.bodyHtml,
            inReplyToThreadId: draft.inReplyToThreadId,
            draftId,
            attachments: attachments.map((a) => ({ filename: a.filename, path: a.path })),
            followUpRemindAt
          },
          scheduleAt ? { sendAtIso: new Date(scheduleAt).toISOString() } : undefined
        );
        skipAutoFlushRef.current = true;
        onAfterSend?.();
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
        role={isPopout ? undefined : 'dialog'}
        aria-label={isPopout ? undefined : 'Compose Email'}
        className={`flex flex-col overflow-hidden ${
          isPopout ? 'h-full w-full' : 'w-full max-w-2xl rounded-2xl border shadow-2xl'
        }`}
        style={{ backgroundColor: 'var(--bg-panel)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {!isPopout && (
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
            <div className="flex items-center gap-1">
              {onPopout && (
                <button
                  type="button"
                  title="Pop out into separate window"
                  aria-label="Pop out composer"
                  onClick={() =>
                    onPopout({
                      accountId,
                      to,
                      cc,
                      bcc,
                      subject,
                      bodyText,
                      bodyHtml,
                      inReplyToThreadId: draft.inReplyToThreadId,
                      draftId,
                      attachments,
                      followUpDays,
                      activeSignatureId: activeSignatureId || null,
                      mode: draft.mode
                    })
                  }
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-500/10 hover:text-indigo-400"
                >
                  <ExternalLink className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close composer"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-500/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSend(e)} className="flex min-h-0 flex-1 flex-col text-xs">
          <datalist id="meridian-sender-suggestions">
            {senders.map((s) => (
              <option key={s.email} value={s.email}>
                {s.name}
              </option>
            ))}
          </datalist>

          <div className="divide-y px-5">
            <div className="flex items-center gap-3 py-2">
              <label htmlFor="compose-from" className="w-16 font-medium text-slate-400">
                From
              </label>
              <select
                id="compose-from"
                aria-label="From account"
                value={accountId}
                onChange={(e) => handleAccountChange(e.target.value)}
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
                list="meridian-sender-suggestions"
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
                    list="meridian-sender-suggestions"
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
                    list="meridian-sender-suggestions"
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

          {/* WYSIWYG + Templates + Signatures Toolbar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-y px-5 py-1.5"
            style={{ backgroundColor: 'var(--bg-sidebar)' }}
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Bold"
                onClick={() => execRichCommand('bold')}
                className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
              >
                <Bold className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Italic"
                onClick={() => execRichCommand('italic')}
                className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
              >
                <Italic className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Underline"
                onClick={() => execRichCommand('underline')}
                className="rounded p-1.5 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
              >
                <Underline className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Bullet list"
                onClick={() => execRichCommand('insertUnorderedList')}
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

              {templates.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    className="flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-500/15"
                  >
                    <FileText className="h-3 w-3 text-indigo-400" />
                    Templates
                  </button>
                  {templateMenuOpen && (
                    <div
                      className="absolute left-0 top-7 z-30 w-56 rounded-lg border p-1 shadow-xl"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                    >
                      {templates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => insertTemplate(tpl, false)}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-slate-500/15"
                        >
                          <span className="truncate font-medium">{tpl.name}</span>
                          <span className="text-[10px] text-indigo-400">/{tpl.shortcut}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <select
                aria-label="Signature"
                value={activeSignatureId}
                onChange={(e) => setActiveSignatureId(e.target.value)}
                className="ml-1 max-w-[140px] rounded border px-1.5 py-0.5 text-[11px] outline-none"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value="">No signature</option>
                {accountSignatures.map((sig) => (
                  <option key={sig.id} value={sig.id}>
                    Sig: {sig.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleInsertFreeSlots()}
                className="flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium text-emerald-400 hover:border-emerald-500/50"
              >
                <CalendarClock className="h-3 w-3" />
                Insert Free Slots
              </button>

              {draft.inReplyToThreadId && (
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleAiDraft()}
                  className="flex items-center gap-1 rounded-md bg-indigo-600/15 px-2 py-1 text-[11px] font-medium text-indigo-400 hover:bg-indigo-600 hover:text-white"
                >
                  <Sparkles className="h-3 w-3" />
                  {aiLoading ? 'Drafting...' : 'AI Draft'}
                </button>
              )}
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col">
            {richMode ? (
              <div
                ref={editorRef}
                contentEditable
                aria-label="Message body"
                suppressContentEditableWarning
                onInput={(e) => {
                  setBodyHtml(e.currentTarget.innerHTML);
                  setBodyText(e.currentTarget.innerText || '');
                }}
                className="meridian-email-prose min-h-[200px] flex-1 overflow-y-auto px-5 py-4 text-sm outline-none"
              />
            ) : (
              <textarea
                aria-label="Message body"
                rows={isPopout ? 14 : 9}
                value={bodyText}
                onChange={(e) => handleBodyTextChange(e.target.value)}
                placeholder="Write your message... (type / for templates)"
                className="w-full flex-1 resize-none bg-transparent px-5 py-4 text-sm outline-none"
              />
            )}

            {/* /slash Template Autocomplete Popover */}
            {slashQuery !== null && matchingTemplates.length > 0 && (
              <div
                aria-label="Slash template suggestions"
                className="absolute bottom-2 left-5 z-30 w-72 rounded-xl border p-1.5 shadow-2xl"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                  Snippet Templates
                </div>
                {matchingTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => insertTemplate(tpl, true)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-indigo-600/20"
                  >
                    <span className="font-medium">{tpl.name}</span>
                    <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-mono text-indigo-300">
                      /{tpl.shortcut}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Sanitized Signature Preview */}
          {activeSignature && (
            <div className="border-t bg-slate-500/5 px-5 py-2">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Signature ({activeSignature.name})
              </div>
              <div
                className="meridian-email-prose text-xs text-slate-300"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(activeSignature.html) }}
              />
            </div>
          )}

          {showSchedulePicker && (
            <div className="flex items-center justify-between gap-3 border-t bg-indigo-500/10 px-5 py-2">
              <label htmlFor="send-later-at" className="font-medium text-indigo-300">
                Schedule Send Time:
              </label>
              <input
                id="send-later-at"
                type="datetime-local"
                value={scheduleAt}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="rounded-lg border px-2 py-1 text-xs"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          )}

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
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3"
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
                  skipAutoFlushRef.current = true;
                  if (draftId) void window.meridian.deleteDraft(draftId);
                  onClose();
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400"
                title="Discard"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1 rounded-lg border px-2 py-1">
                <BellRing className="h-3 w-3 text-amber-400" />
                <select
                  aria-label="Follow-up reminder"
                  value={followUpDays}
                  onChange={(e) => setFollowUpDays(Number(e.target.value))}
                  className="bg-transparent text-[11px] outline-none"
                >
                  <option value={0} className="bg-slate-900">
                    No follow-up
                  </option>
                  <option value={2} className="bg-slate-900">
                    Remind if no reply (2d)
                  </option>
                  <option value={3} className="bg-slate-900">
                    Remind if no reply (3d)
                  </option>
                  <option value={5} className="bg-slate-900">
                    Remind if no reply (5d)
                  </option>
                  <option value={7} className="bg-slate-900">
                    Remind if no reply (7d)
                  </option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSchedulePicker((v) => !v)}
                className="flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium hover:border-indigo-500/50"
              >
                <Clock className="h-3.5 w-3.5 text-indigo-400" />
                Send Later
              </button>
              <button
                type="submit"
                disabled={sending}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {scheduleAt ? 'Schedule Email' : 'Send Email'}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }
);
