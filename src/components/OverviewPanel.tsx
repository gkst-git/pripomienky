import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ExternalLink,
  MapPin,
  Mic,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  ActiveTab,
  CalendarEventItem,
  GeofenceZone,
  NoteItem,
  ReminderItem,
  ShiftConfig,
  ShiftType,
} from '../types';
import {
  formatDateYYYYMMDD,
  formatDistance,
  formatDisplayDate,
  formatEventTimeRange,
  haversineDistanceMeters,
} from '../utils/slovakVoiceParser';
import { detectShiftTypeFromEvent } from '../services/googleCalendar';

interface OverviewPanelProps {
  events: CalendarEventItem[];
  isLoadingEvents: boolean;
  eventsError: string | null;
  reminders: ReminderItem[];
  notes: NoteItem[];
  geofences: GeofenceZone[];
  shiftConfig: ShiftConfig;
  isTrackingGps: boolean;
  userPosition: { lat: number; lng: number } | null;
  onRefreshEvents: () => void;
  onOpenVoiceModal: () => void;
  onQuickAddShift: (dateStr: string, shiftType: ShiftType) => void;
  onDeleteEvent: (ev: CalendarEventItem) => void;
  onAddReminder: (title: string, dueDate: string) => void;
  onToggleReminder: (id: string) => void;
  onAddNote: (content: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export function OverviewPanel({
  events,
  isLoadingEvents,
  eventsError,
  reminders,
  notes,
  geofences,
  shiftConfig,
  isTrackingGps,
  userPosition,
  onRefreshEvents,
  onOpenVoiceModal,
  onQuickAddShift,
  onDeleteEvent,
  onAddReminder,
  onToggleReminder,
  onAddNote,
  onNavigateTab,
}: OverviewPanelProps) {
  const [quickRem, setQuickRem] = useState('');
  const [quickNote, setQuickNote] = useState('');

  const todayStr = formatDateYYYYMMDD(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatDateYYYYMMDD(tomorrow);

  const upcomingEvents = useMemo(() => {
    const now = Date.now() - 60 * 60 * 1000; // Include events started up to 1h ago
    return events
      .filter((ev) => {
        const endRaw = ev.end.dateTime || ev.end.date || ev.start.dateTime || ev.start.date;
        if (!endRaw) return true;
        return new Date(endRaw).getTime() >= now;
      })
      .slice(0, 12);
  }, [events]);

  const activeReminders = useMemo(
    () => reminders.filter((r) => !r.done),
    [reminders]
  );

  const recentNotes = useMemo(() => {
    return [...notes]
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      })
      .slice(0, 5);
  }, [notes]);

  const activeGeofences = useMemo(
    () => geofences.filter((g) => g.active),
    [geofences]
  );

  const handleQuickRemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickRem.trim()) return;
    onAddReminder(quickRem.trim(), '');
    setQuickRem('');
  };

  const handleQuickNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim()) return;
    onAddNote(quickNote.trim());
    setQuickNote('');
  };

  return (
    <div className="space-y-6">
      {/* Top KPI summary strip — single surface, hairline dividers, tabular-nums */}
      <section className="grid grid-cols-2 divide-x divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0">
        <button
          type="button"
          onClick={onRefreshEvents}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="text-xs font-medium text-slate-500">Nadchádzajúce udalosti</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {upcomingEvents.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Google Kalendár</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('notes')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="text-xs font-medium text-slate-500">Aktívne pripomienky</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {activeReminders.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Na vybavenie</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('notes')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="text-xs font-medium text-slate-500">Rýchle poznámky</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {notes.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Google Sheets</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('geofence')}
          className="p-4 text-left transition-colors hover:bg-slate-50/70"
        >
          <div className="text-xs font-medium text-slate-500">Geo-fencing zóny</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {activeGeofences.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            {isTrackingGps ? 'GPS sledovanie zapnuté' : 'GPS sledovanie vypnuté'}
          </div>
        </button>
      </section>

      {/* Quick actions row */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenVoiceModal}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
          >
            <Mic className="h-4 w-4" />
            <span>Nadiktovať udalosť</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickAddShift(todayStr, 'day')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-amber-50 hover:border-amber-300"
          >
            <Sun className="h-3.5 w-3.5 text-amber-600" />
            <span>Dnes {shiftConfig.day.label}</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickAddShift(todayStr, 'night')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-indigo-50 hover:border-indigo-300"
          >
            <Moon className="h-3.5 w-3.5 text-indigo-700" />
            <span>Dnes {shiftConfig.night.label}</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickAddShift(tomorrowStr, 'night')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-indigo-50 hover:border-indigo-300"
          >
            <Moon className="h-3.5 w-3.5 text-indigo-700" />
            <span>Zajtra Nočná</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('shifts')}
          className="whitespace-nowrap shrink-0 text-xs font-semibold text-blue-700 hover:underline"
        >
          Hromadné pridanie zmien →
        </button>
      </section>

      {/* Main 2-column dashboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Upcoming Google Calendar Events */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Nadchádzajúce udalosti
              </h2>
              <p className="text-xs text-slate-500">
                Živý zoznam z vášho primárneho Google Kalendára
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshEvents}
                aria-label="Obnoviť udalosti"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingEvents ? 'animate-spin' : ''}`} />
                <span>Obnoviť</span>
              </button>
              <button
                type="button"
                onClick={onOpenVoiceModal}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Pridať</span>
              </button>
            </div>
          </div>

          {eventsError && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
              {eventsError}
            </div>
          )}

          {isLoadingEvents && events.length === 0 ? (
            <div className="mt-4 space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : upcomingEvents.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-slate-200 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                Žiadne nadchádzajúce udalosti v kalendári
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Nadiktujte prvú udalosť alebo si hromadne naklikajte zmeny v plánovači.
              </p>
              <button
                type="button"
                onClick={onOpenVoiceModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Pridať prvú udalosť</span>
              </button>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {upcomingEvents.map((ev) => {
                const startDateStr = (ev.start.dateTime || ev.start.date || '').slice(0, 10);
                const shiftKind = detectShiftTypeFromEvent(ev, shiftConfig);
                const isTodayEv = startDateStr === todayStr;

                return (
                  <li
                    key={`${ev.calendarId || 'primary'}-${ev.id}`}
                    className="flex items-start justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {shiftKind === 'day' && (
                          <Sun className="h-4 w-4 shrink-0 text-amber-600" />
                        )}
                        {shiftKind === 'night' && (
                          <Moon className="h-4 w-4 shrink-0 text-indigo-700" />
                        )}
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {ev.summary || '(Bez názvu)'}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className={isTodayEv ? 'font-semibold text-blue-700' : ''}>
                          {isTodayEv ? 'Dnes' : formatDisplayDate(startDateStr)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {formatEventTimeRange(ev.start, ev.end)}
                        </span>
                        {ev.calendarSummary && ev.calendarId && ev.calendarId !== 'primary' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">{ev.calendarSummary}</span>
                          </>
                        )}
                        {ev.location && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[200px]">{ev.location}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Otvoriť v Google Kalendári"
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteEvent(ev)}
                        aria-label={`Odstrániť udalosť ${ev.summary}`}
                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right 5 cols: Reminders + Quick Notes + Geo-fences */}
        <div className="space-y-6 lg:col-span-5">
          {/* Reminders widget */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Pripomienky
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('notes')}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Zobraziť všetky
              </button>
            </div>

            <form onSubmit={handleQuickRemSubmit} className="mt-3 flex gap-2">
              <input
                type="text"
                value={quickRem}
                onChange={(e) => setQuickRem(e.target.value)}
                placeholder="Rýchla pripomienka…"
                className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!quickRem.trim()}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap"
              >
                Pridať
              </button>
            </form>

            {activeReminders.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                Všetko vybavené — žiadne otvorené pripomienky.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {activeReminders.slice(0, 6).map((item) => (
                  <li key={item.id} className="py-2.5 first:pt-1 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onToggleReminder(item.id)}
                      className="flex w-full items-start gap-2.5 text-left"
                    >
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-slate-300 bg-white hover:border-blue-600">
                        {item.done && <Check className="h-3 w-3 text-emerald-600" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm text-slate-800">{item.title}</div>
                        {item.dueDate && (
                          <div className="font-mono text-[11px] tabular-nums text-slate-400">
                            {formatDisplayDate(item.dueDate)}
                          </div>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Quick short notes widget */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Rýchle poznámky
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('notes')}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Spravovať
              </button>
            </div>

            <form onSubmit={handleQuickNoteSubmit} className="mt-3 flex gap-2">
              <input
                type="text"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="Krátka poznámka…"
                className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!quickNote.trim()}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap"
              >
                Uložiť
              </button>
            </form>

            {recentNotes.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                Zatiaľ žiadne uložené poznámky.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {recentNotes.map((note) => (
                  <li key={note.id} className="py-2.5 first:pt-1 last:pb-0">
                    <p className="line-clamp-2 text-sm text-slate-800">{note.content}</p>
                    {note.pinned && (
                      <span className="mt-0.5 block text-[11px] font-medium text-blue-700">
                        Pripnuté
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Geofence mini status */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Geo-fencing
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('geofence')}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Otvoriť mapu
              </button>
            </div>

            {activeGeofences.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-500">
                Nemáte žiadne aktívne zóny. Pridajte si napríklad Hornbach alebo Domov.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {activeGeofences.slice(0, 4).map((zone) => {
                  const dist = userPosition
                    ? haversineDistanceMeters(
                        userPosition.lat,
                        userPosition.lng,
                        zone.lat,
                        zone.lng
                      )
                    : null;
                  return (
                    <li
                      key={zone.id}
                      className="flex items-start justify-between gap-2 py-2.5 first:pt-1 last:pb-0"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-900">
                            {zone.name}
                          </div>
                          <div className="truncate text-xs text-slate-500">
                            {zone.reminderText}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500">
                        {dist !== null ? formatDistance(dist) : `${zone.radiusMeters} m`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
