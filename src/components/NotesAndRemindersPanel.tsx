import { useMemo, useState } from 'react';
import {
  Check,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { NoteItem, ReminderItem } from '../types';
import { formatDisplayDate } from '../utils/slovakVoiceParser';

interface NotesAndRemindersPanelProps {
  reminders: ReminderItem[];
  notes: NoteItem[];
  onAddReminder: (title: string, dueDate: string) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onAddNote: (content: string) => void;
  onTogglePinNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
}

export function NotesAndRemindersPanel({
  reminders,
  notes,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onAddNote,
  onTogglePinNote,
  onDeleteNote,
}: NotesAndRemindersPanelProps) {
  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState('');
  const [remFilter, setRemFilter] = useState<'active' | 'all' | 'done'>('active');

  const [noteText, setNoteText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredReminders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reminders.filter((r) => {
      if (remFilter === 'active' && r.done) return false;
      if (remFilter === 'done' && !r.done) return false;
      if (q && !r.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [reminders, remFilter, searchQuery]);

  const sortedNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...notes]
      .filter((n) => !q || n.content.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notes, searchQuery]);

  const handleAddRem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    onAddReminder(remTitle.trim(), remDate);
    setRemTitle('');
    setRemDate('');
  };

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    onAddNote(noteText.trim());
    setNoteText('');
  };

  return (
    <div className="space-y-6">
      {/* Filter search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Hľadať v pripomienkach a poznámkach…"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <span className="text-xs text-slate-500">
          Synchronizované do Google Sheets
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Reminders column */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Jednoduché pripomienky
            </h2>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['active', 'Aktívne'],
                  ['all', 'Všetky'],
                  ['done', 'Hotové'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRemFilter(key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    remFilter === key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddRem} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Nová pripomienka…"
              className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <input
              type="date"
              value={remDate}
              onChange={(e) => setRemDate(e.target.value)}
              aria-label="Termín pripomienky"
              className="h-10 rounded-lg border border-slate-200 px-2.5 font-mono text-xs tabular-nums text-slate-700 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!remTitle.trim()}
              className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Plus className="h-4 w-4" />
              <span>Pridať</span>
            </button>
          </form>

          {filteredReminders.length === 0 ? (
            <div className="mt-5 rounded-lg border border-dashed border-slate-200 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Žiadne pripomienky na zobrazenie
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Pridajte si prvú úlohu vyššie alebo ju nadiktujte hlasom.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {filteredReminders.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => onToggleReminder(item.id)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        item.done
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white hover:border-blue-600'
                      }`}
                    >
                      {item.done && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium ${
                          item.done
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900'
                        }`}
                      >
                        {item.title}
                      </div>
                      {item.dueDate && (
                        <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                          Termín: {formatDisplayDate(item.dueDate)}
                        </div>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteReminder(item.id)}
                    aria-label="Odstrániť pripomienku"
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick short notes column */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Rýchle krátke poznámky
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {notes.length} ks
            </span>
          </div>

          <form onSubmit={handleAddNoteSubmit} className="mt-4 space-y-2.5">
            <textarea
              rows={2}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Zapíšte si rýchlu poznámku, kód, rozmer, nápad…"
              className="w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!noteText.trim()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Uložiť poznámku</span>
              </button>
            </div>
          </form>

          {sortedNotes.length === 0 ? (
            <div className="mt-5 rounded-lg border border-dashed border-slate-200 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Zatiaľ žiadne poznámky
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Krátke poznámky sú hneď poruke aj na hlavnom dashboarde.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {sortedNotes.map((note) => (
                <li
                  key={note.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                      {note.content}
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono tabular-nums">
                        {new Intl.DateTimeFormat('sk-SK', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(note.updatedAt))}
                      </span>
                      {note.pinned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-blue-700">Pripnuté</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onTogglePinNote(note.id)}
                      aria-label={note.pinned ? 'Odopnúť poznámku' : 'Pripnúť poznámku'}
                      className={`rounded-lg p-1.5 transition-colors ${
                        note.pinned
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                      }`}
                    >
                      <Pin className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      aria-label="Odstrániť poznámku"
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
