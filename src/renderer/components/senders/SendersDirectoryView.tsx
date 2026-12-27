import React, { useEffect, useState } from 'react';
import {
  Building2,
  CalendarPlus,
  Crown,
  Edit3,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  X
} from 'lucide-react';
import type { PersonSummary } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

export function SendersDirectoryView(): React.ReactElement {
  const people = useAppStore((s) => s.people);
  const senders = useAppStore((s) => s.senders);
  const refreshPeople = useAppStore((s) => s.refreshPeople);
  const saveContact = useAppStore((s) => s.saveContact);
  const deleteContact = useAppStore((s) => s.deleteContact);
  const toggleVip = useAppStore((s) => s.toggleVip);
  const trustSender = useAppStore((s) => s.trustSender);
  const openComposer = useAppStore((s) => s.openComposer);
  const openEventEditor = useAppStore((s) => s.openEventEditor);

  const [query, setQuery] = useState('');
  const [vipOnly, setVipOnly] = useState(false);
  const [editing, setEditing] = useState<boolean>(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [isVip, setIsVip] = useState(false);

  useEffect(() => {
    void refreshPeople(query);
  }, [query, refreshPeople]);

  const baseList: PersonSummary[] =
    people.length > 0
      ? people
      : senders.map((s) => ({
          ...s,
          contactId: null,
          company: '',
          phone: '',
          notes: '',
          isVip: false
        }));

  const visiblePeople = baseList.filter((p) => {
    if (vipOnly && !p.isVip) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.company.toLowerCase().includes(q) ||
      p.notes.toLowerCase().includes(q)
    );
  });

  const startNewContact = (): void => {
    setEditId(undefined);
    setName('');
    setEmail('');
    setCompany('');
    setPhone('');
    setNotes('');
    setIsVip(false);
    setEditing(true);
  };

  const startEditPerson = (person: PersonSummary): void => {
    setEditId(person.contactId ?? undefined);
    setName(person.name);
    setEmail(person.email);
    setCompany(person.company);
    setPhone(person.phone);
    setNotes(person.notes);
    setIsVip(person.isVip);
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!email.trim()) return;
    await saveContact({
      id: editId,
      name: name.trim() || email.trim(),
      email: email.trim(),
      company: company.trim(),
      phone: phone.trim(),
      notes: notes.trim(),
      isVip
    });
    setEditing(false);
  };

  return (
    <div
      className="flex flex-1 flex-col overflow-hidden p-6"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div>
            <h1 className="text-lg font-semibold">People &amp; VIP Contacts</h1>
            <p className="text-xs text-slate-400">
              Manage VIP contacts, company details, notes, and remote-image trust across all accounts.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVipOnly((v) => !v)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                vipOnly
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:border-amber-500/40'
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              VIP Only
            </button>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter people..."
                className="h-9 w-full rounded-lg border pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-panel)' }}
              />
            </div>
            <button
              type="button"
              onClick={startNewContact}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Contact
            </button>
          </div>
        </div>

        {editing && (
          <form
            onSubmit={(e) => void handleSave(e)}
            className="mb-4 space-y-3 rounded-2xl border p-4 text-xs"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {editId ? 'Edit Contact' : 'New Contact'}
              </h2>
              <button
                type="button"
                aria-label="Cancel contact edit"
                onClick={() => setEditing(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-500/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="contact-name" className="mb-1 block font-medium text-slate-400">
                  Contact Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Elena Vance"
                  className="h-8 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
              <div>
                <label htmlFor="contact-email" className="mb-1 block font-medium text-slate-400">
                  Contact Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="elena@northstar.io"
                  className="h-8 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
              <div>
                <label htmlFor="contact-company" className="mb-1 block font-medium text-slate-400">
                  Company
                </label>
                <input
                  id="contact-company"
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Northstar"
                  className="h-8 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
              <div>
                <label htmlFor="contact-phone" className="mb-1 block font-medium text-slate-400">
                  Phone
                </label>
                <input
                  id="contact-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1-555-0192"
                  className="h-8 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
            </div>
            <div>
              <label htmlFor="contact-notes" className="mb-1 block font-medium text-slate-400">
                Notes
              </label>
              <input
                id="contact-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Role, context, preferences..."
                className="h-8 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isVip}
                  onChange={(e) => setIsVip(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Mark as VIP (highlights threads with gold VIP badge)</span>
              </label>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500"
              >
                Save Contact
              </button>
            </div>
          </form>
        )}

        <div
          className="flex-1 overflow-y-auto rounded-2xl border divide-y"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          {visiblePeople.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No people found.</p>
          ) : (
            visiblePeople.map((person) => (
              <div
                key={person.email}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 text-xs"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-semibold ${
                      person.isVip
                        ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                        : 'bg-indigo-600/20 text-indigo-400'
                    }`}
                  >
                    {(person.name || person.email).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{person.name}</span>
                      {person.isVip && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          <Crown className="h-2.5 w-2.5" />
                          VIP
                        </span>
                      )}
                    </div>
                    <div className="truncate text-slate-400">
                      {person.email}
                      {person.messageCount > 0 &&
                        ` · ${person.messageCount} message${person.messageCount > 1 ? 's' : ''}`}
                    </div>
                    {(person.company || person.phone || person.notes) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500">
                        {person.company && (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3 w-3" />
                            {person.company}
                          </span>
                        )}
                        {person.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {person.phone}
                          </span>
                        )}
                        {person.notes && <span className="truncate">{person.notes}</span>}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Toggle VIP for ${person.name}`}
                    onClick={() => void toggleVip(person.email, !person.isVip, person.name)}
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 font-medium transition ${
                      person.isVip
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'text-slate-400 hover:border-amber-500/40'
                    }`}
                  >
                    <Crown className="h-3.5 w-3.5" />
                    VIP
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit ${person.name}`}
                    onClick={() => startEditPerson(person)}
                    className="rounded-lg border p-1.5 text-slate-400 hover:border-indigo-500/40 hover:text-slate-200"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {person.contactId && (
                    <button
                      type="button"
                      aria-label={`Delete contact ${person.name}`}
                      onClick={() => void deleteContact(person.contactId!)}
                      className="rounded-lg border p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void trustSender(person.email, !person.isTrusted)}
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 font-medium transition ${
                      person.isTrusted
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                        : 'text-slate-400 hover:border-indigo-500/40'
                    }`}
                  >
                    {person.isTrusted ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Trusted
                      </>
                    ) : (
                      <>
                        <ShieldOff className="h-3.5 w-3.5" />
                        Blocked
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openComposer({ to: person.email })}
                    className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium hover:border-indigo-500/50"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openEventEditor({
                        title: `Meeting with ${person.name}`,
                        attendees: [{ name: person.name, email: person.email, status: 'needs_action' }]
                      })
                    }
                    className="flex items-center gap-1 rounded-lg bg-indigo-600/15 px-2.5 py-1.5 font-medium text-indigo-400 hover:bg-indigo-600 hover:text-white"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Schedule
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
