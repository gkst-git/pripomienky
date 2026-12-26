import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Link2,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CalendarEventItem,
  GoogleCalendarInfo,
  ShiftConfig,
  ShiftType,
} from '../types';
import {
  detectShiftTypeFromEvent,
  extractPairedShiftTemplates,
} from '../services/googleCalendar';
import {
  formatDateYYYYMMDD,
  formatDisplayDate,
  formatEventTimeRange,
} from '../utils/slovakVoiceParser';

interface CyclePreset {
  id: string;
  label: string;
  pattern: (ShiftType | null)[];
}

const CYCLE_PRESETS: CyclePreset[] = [
  {
    id: '2d2n4v',
    label: 'Cyklus 2D · 2N · 4V',
    pattern: ['day', 'day', 'night', 'night', null, null, null, null],
  },
  {
    id: '1d1n2v',
    label: 'Cyklus 1D · 1N · 2V',
    pattern: ['day', 'night', null, null],
  },
];

type BrushMode = ShiftType | 'clear' | 'delete-existing';

interface ShiftPlannerProps {
  calendars: GoogleCalendarInfo[];
  selectedCalendarId: string;
  selectedCalendarName: string;
  onSelectCalendar: (calendarId: string) => void;
  monthEvents: CalendarEventItem[];
  isLoadingMonthEvents: boolean;
  onRefreshMonthEvents: () => void;
  viewYear: number;
  viewMonth: number;
  onChangeMonth: (year: number, month: number) => void;
  shiftConfig: ShiftConfig;
  onSaveShiftConfig: (next: ShiftConfig) => void;
  onBulkCreateShifts: (entries: { dateStr: string; shiftType: ShiftType }[]) => void;
  onDeleteEvent: (ev: CalendarEventItem) => void;
  onBulkDeleteEvents: (events: CalendarEventItem[]) => void;
}

const WEEKDAY_HEADERS = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

export function ShiftPlanner({
  calendars,
  selectedCalendarId,
  selectedCalendarName,
  onSelectCalendar,
  monthEvents,
  isLoadingMonthEvents,
  onRefreshMonthEvents,
  viewYear,
  viewMonth,
  onChangeMonth,
  shiftConfig,
  onSaveShiftConfig,
  onBulkCreateShifts,
  onDeleteEvent,
  onBulkDeleteEvents,
}: ShiftPlannerProps) {
  const [brush, setBrush] = useState<BrushMode>('day');
  const [staged, setStaged] = useState<Record<string, ShiftType>>({});
  const [selectedDeleteIds, setSelectedDeleteIds] = useState<Record<string, boolean>>({});
  const [pendingCycle, setPendingCycle] = useState<CyclePreset | null>(null);
  const [lastAppliedCycleNote, setLastAppliedCycleNote] = useState<string | null>(null);
  const [editingDefs, setEditingDefs] = useState(false);
  const [draftConfig, setDraftConfig] = useState<ShiftConfig>(shiftConfig);

  const monthLabel = useMemo(() => {
    const dt = new Date(viewYear, viewMonth, 1);
    const label = new Intl.DateTimeFormat('sk-SK', {
      month: 'long',
      year: 'numeric',
    }).format(dt);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [viewYear, viewMonth]);

  // Build calendar cells starting Monday
  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;

    const list: { dateStr: string | null; dayNum: number | null; isToday: boolean }[] = [];
    for (let i = 0; i < startOffset; i++) {
      list.push({ dateStr: null, dayNum: null, isToday: false });
    }
    const todayStr = formatDateYYYYMMDD(new Date());
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      const dateStr = formatDateYYYYMMDD(dt);
      list.push({ dateStr, dayNum: d, isToday: dateStr === todayStr });
    }
    return list;
  }, [viewYear, viewMonth]);

  // Group existing calendar events in the selected Shift Calendar by YYYY-MM-DD
  const existingByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    for (const ev of monthEvents) {
      const raw = ev.start.dateTime || ev.start.date;
      if (!raw) continue;
      const dateKey = raw.slice(0, 10);
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(ev);
    }
    return map;
  }, [monthEvents]);

  // Detect existing Day / Night shift templates in the selected sub-calendar for pairing
  const detectedTemplates = useMemo(
    () => extractPairedShiftTemplates(monthEvents, shiftConfig),
    [monthEvents, shiftConfig]
  );

  const pairingSuggestion = useMemo(() => {
    const { day, night } = detectedTemplates;
    if (!day && !night) return null;

    const dayDiffers =
      Boolean(day) &&
      (day!.label !== shiftConfig.day.label ||
        day!.startTime !== shiftConfig.day.startTime ||
        day!.endTime !== shiftConfig.day.endTime);

    const nightDiffers =
      Boolean(night) &&
      (night!.label !== shiftConfig.night.label ||
        night!.startTime !== shiftConfig.night.startTime ||
        night!.endTime !== shiftConfig.night.endTime);

    if (!dayDiffers && !nightDiffers) return null;

    const mergedConfig: ShiftConfig = {
      day: day ? { ...day, type: 'day' } : shiftConfig.day,
      night: night ? { ...night, type: 'night' } : shiftConfig.night,
    };

    return { day, night, mergedConfig };
  }, [detectedTemplates, shiftConfig]);

  // Monthly totals of existing shifts in the connected Shift Calendar
  const existingMonthCounts = useMemo(() => {
    let day = 0;
    let night = 0;
    for (const ev of monthEvents) {
      const kind = detectShiftTypeFromEvent(ev, shiftConfig);
      if (kind === 'day') day++;
      if (kind === 'night') night++;
    }
    return { day, night };
  }, [monthEvents, shiftConfig]);

  const stagedEntries = useMemo(() => {
    return Object.entries(staged)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateStr, shiftType]) => ({ dateStr, shiftType }));
  }, [staged]);

  const selectedEventsToDelete = useMemo(() => {
    return monthEvents.filter((ev) => Boolean(selectedDeleteIds[ev.id]));
  }, [monthEvents, selectedDeleteIds]);

  const toggleDeleteSelection = (eventId: string) => {
    setSelectedDeleteIds((prev) => {
      const next = { ...prev };
      if (next[eventId]) {
        delete next[eventId];
      } else {
        next[eventId] = true;
      }
      return next;
    });
  };

  const applyCycleFromDate = (startDateStr: string, cycle: CyclePreset) => {
    const [sy, sm, sd] = startDateStr.split('-').map(Number);
    const daysInMonth = new Date(sy, sm, 0).getDate();
    const next: Record<string, ShiftType> = { ...staged };
    let idx = 0;

    for (let d = sd; d <= daysInMonth; d++) {
      const dt = new Date(sy, sm - 1, d);
      const dateStr = formatDateYYYYMMDD(dt);
      const item = cycle.pattern[idx % cycle.pattern.length];
      if (item) {
        next[dateStr] = item;
      } else {
        delete next[dateStr];
      }
      idx++;
    }

    setStaged(next);
    setPendingCycle(null);
    setLastAppliedCycleNote(`${cycle.label} aplikovaný od ${formatDisplayDate(startDateStr)}`);
  };

  const handleDayClick = (dateStr: string) => {
    if (pendingCycle) {
      applyCycleFromDate(dateStr, pendingCycle);
      return;
    }

    if (brush === 'delete-existing') {
      const dayEvents = existingByDate[dateStr] || [];
      if (dayEvents.length === 0) return;
      const allMarked = dayEvents.every((ev) => Boolean(selectedDeleteIds[ev.id]));
      setSelectedDeleteIds((prev) => {
        const next = { ...prev };
        for (const ev of dayEvents) {
          if (allMarked) {
            delete next[ev.id];
          } else {
            next[ev.id] = true;
          }
        }
        return next;
      });
      return;
    }

    setLastAppliedCycleNote(null);
    setStaged((prev) => {
      const next = { ...prev };
      if (brush === 'clear') {
        delete next[dateStr];
      } else if (next[dateStr] === brush) {
        delete next[dateStr];
      } else {
        next[dateStr] = brush;
      }
      return next;
    });
  };

  const prevMonth = () => {
    setSelectedDeleteIds({});
    if (viewMonth === 0) {
      onChangeMonth(viewYear - 1, 11);
    } else {
      onChangeMonth(viewYear, viewMonth - 1);
    }
  };

  const nextMonth = () => {
    setSelectedDeleteIds({});
    if (viewMonth === 11) {
      onChangeMonth(viewYear + 1, 0);
    } else {
      onChangeMonth(viewYear, viewMonth + 1);
    }
  };

  const handleSaveDefinitions = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveShiftConfig(draftConfig);
    setEditingDefs(false);
  };

  const handleCommitBulk = () => {
    if (stagedEntries.length === 0) return;
    onBulkCreateShifts(stagedEntries);
    setStaged({});
    setLastAppliedCycleNote(null);
  };

  const handleCommitBulkDelete = () => {
    if (selectedEventsToDelete.length === 0) return;
    onBulkDeleteEvents(selectedEventsToDelete);
    setSelectedDeleteIds({});
  };

  const allMonthEventsSelected =
    monthEvents.length > 0 && selectedEventsToDelete.length === monthEvents.length;

  const toggleSelectAllMonthEvents = () => {
    if (allMonthEventsSelected) {
      setSelectedDeleteIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const ev of monthEvents) {
        next[ev.id] = true;
      }
      setSelectedDeleteIds(next);
    }
  };

  const dayCount = stagedEntries.filter((e) => e.shiftType === 'day').length;
  const nightCount = stagedEntries.filter((e) => e.shiftType === 'night').length;

  return (
    <div className="space-y-6">
      {/* Sub-calendar connection & shift definitions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Calendar className="h-4 w-4 text-blue-700" />
              <span>Kalendár zmien:</span>
            </div>
            <select
              aria-label="Vybrať kalendár pre zmeny"
              value={selectedCalendarId}
              onChange={(e) => {
                setSelectedDeleteIds({});
                onSelectCalendar(e.target.value);
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {calendars.length === 0 ? (
                <option value="primary">Primárny kalendár</option>
              ) : (
                calendars.map((cal) => (
                  <option key={cal.id} value={cal.id}>
                    {cal.summary}
                    {cal.primary ? ' (Primárny)' : ''}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={onRefreshMonthEvents}
              aria-label="Obnoviť zmeny z kalendára"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingMonthEvents ? 'animate-spin' : ''}`}
              />
              <span>Obnoviť</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setDraftConfig(shiftConfig);
              setEditingDefs((v) => !v);
            }}
            className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            {editingDefs ? 'Zavrieť úpravu' : 'Upraviť časy a názvy zmien'}
          </button>
        </div>

        {/* Auto-pairing prompt when existing Shift Calendar events differ from configured template */}
        {pairingSuggestion && !editingDefs && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3">
            <div className="flex items-start gap-2.5 text-xs text-blue-950">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <div>
                <div className="font-semibold">
                  V kalendári „{selectedCalendarName}“ sa našli existujúce zmeny:
                </div>
                <div className="mt-0.5 font-mono tabular-nums text-blue-900">
                  {pairingSuggestion.day && (
                    <span>
                      {pairingSuggestion.day.label} ({pairingSuggestion.day.startTime}–
                      {pairingSuggestion.day.endTime})
                    </span>
                  )}
                  {pairingSuggestion.day && pairingSuggestion.night && (
                    <span className="mx-2" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {pairingSuggestion.night && (
                    <span>
                      {pairingSuggestion.night.label} ({pairingSuggestion.night.startTime}–
                      {pairingSuggestion.night.endTime}
                      {pairingSuggestion.night.overnight ? ' +1d' : ''})
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSaveShiftConfig(pairingSuggestion.mergedConfig)}
              className="whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
            >
              Spárovať s existujúcimi zmenami
            </button>
          </div>
        )}

        {!editingDefs ? (
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Sun className="h-5 w-5 text-amber-600" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {shiftConfig.day.label}
                  </div>
                  <div className="font-mono text-xs tabular-nums text-slate-600">
                    {shiftConfig.day.startTime} – {shiftConfig.day.endTime}
                  </div>
                </div>
              </div>
              <span className="text-xs text-slate-500">Spárovaný názov pre dennú</span>
            </div>

            <div className="flex items-center justify-between sm:border-l sm:border-slate-100 sm:pl-4">
              <div className="flex items-center gap-3">
                <Moon className="h-5 w-5 text-indigo-700" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {shiftConfig.night.label}
                  </div>
                  <div className="font-mono text-xs tabular-nums text-slate-600">
                    {shiftConfig.night.startTime} – {shiftConfig.night.endTime}
                    {shiftConfig.night.overnight ? ' (nasledujúci deň)' : ''}
                  </div>
                </div>
              </div>
              <span className="text-xs text-slate-500">Spárovaný názov pre nočnú</span>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSaveDefinitions}
            className="mt-4 space-y-4 border-t border-slate-100 pt-4"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-3 rounded-lg bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Sun className="h-4 w-4 text-amber-600" />
                  <span>Denná zmena</span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Názov udalosti v kalendári
                  </label>
                  <input
                    type="text"
                    required
                    value={draftConfig.day.label}
                    onChange={(e) =>
                      setDraftConfig((c) => ({
                        ...c,
                        day: { ...c.day, label: e.target.value },
                      }))
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Začiatok</label>
                    <input
                      type="time"
                      required
                      value={draftConfig.day.startTime}
                      onChange={(e) =>
                        setDraftConfig((c) => ({
                          ...c,
                          day: { ...c.day, startTime: e.target.value },
                        }))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Koniec</label>
                    <input
                      type="time"
                      required
                      value={draftConfig.day.endTime}
                      onChange={(e) =>
                        setDraftConfig((c) => ({
                          ...c,
                          day: { ...c.day, endTime: e.target.value },
                        }))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-lg bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Moon className="h-4 w-4 text-indigo-700" />
                  <span>Nočná zmena</span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Názov udalosti v kalendári
                  </label>
                  <input
                    type="text"
                    required
                    value={draftConfig.night.label}
                    onChange={(e) =>
                      setDraftConfig((c) => ({
                        ...c,
                        night: { ...c.night, label: e.target.value },
                      }))
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Začiatok</label>
                    <input
                      type="time"
                      required
                      value={draftConfig.night.startTime}
                      onChange={(e) =>
                        setDraftConfig((c) => ({
                          ...c,
                          night: { ...c.night, startTime: e.target.value },
                        }))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      Koniec (ďalší deň)
                    </label>
                    <input
                      type="time"
                      required
                      value={draftConfig.night.endTime}
                      onChange={(e) =>
                        setDraftConfig((c) => ({
                          ...c,
                          night: { ...c.night, endTime: e.target.value },
                        }))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
              >
                <Save className="h-4 w-4" />
                <span>Uložiť definície zmien</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Bulk edit calendar grid */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Predošlý mesiac"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h2 className="min-w-[170px] text-center text-base font-semibold text-slate-900">
              {monthLabel}
            </h2>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Nasledujúci mesiac"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Bulk brush controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setPendingCycle(null);
                  setBrush('day');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  !pendingCycle && brush === 'day'
                    ? 'bg-amber-100 text-amber-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="h-3.5 w-3.5 text-amber-600" />
                <span>Denná</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingCycle(null);
                  setBrush('night');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  !pendingCycle && brush === 'night'
                    ? 'bg-indigo-100 text-indigo-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="h-3.5 w-3.5 text-indigo-700" />
                <span>Nočná</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingCycle(null);
                  setBrush('clear');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  !pendingCycle && brush === 'clear'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Guma</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingCycle(null);
                  setBrush('delete-existing');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  !pendingCycle && brush === 'delete-existing'
                    ? 'bg-red-100 text-red-900 shadow-sm'
                    : 'text-slate-600 hover:text-red-700'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                <span>Zmazať existujúce</span>
              </button>
            </div>
          </div>
        </div>

        {/* Cycle selector + monthly existing shift totals */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span className="font-sans text-slate-600">
              V kalendári „{selectedCalendarName}“:
            </span>
            <span className="text-amber-700 font-semibold">
              {existingMonthCounts.day}× denná
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-indigo-700 font-semibold">
              {existingMonthCounts.night}× nočná
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {CYCLE_PRESETS.map((cycle) => {
              const isPicking = pendingCycle?.id === cycle.id;
              return (
                <button
                  key={cycle.id}
                  type="button"
                  onClick={() =>
                    setPendingCycle((prev) => (prev?.id === cycle.id ? null : cycle))
                  }
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                    isPicking
                      ? 'border-blue-600 bg-blue-700 text-white'
                      : 'border-slate-200 bg-white text-blue-700 hover:bg-blue-50 hover:border-blue-300'
                  }`}
                >
                  {cycle.label}
                </button>
              );
            })}

            {stagedEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStaged({});
                  setLastAppliedCycleNote(null);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Vymazať výber</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Cycle Start Date Selection Banner */}
        {pendingCycle && (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2.5 text-sm text-blue-950"
          >
            <div>
              <strong className="font-semibold">{pendingCycle.label}:</strong>{' '}
              <span>
                Kliknite na ľubovoľný deň v kalendári nižšie — cyklus sa spustí od vybraného dňa až do konca mesiaca.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingCycle(null)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100"
            >
              <X className="h-3.5 w-3.5" />
              <span>Zrušiť</span>
            </button>
          </div>
        )}

        {/* Delete-existing mode instruction banner */}
        {!pendingCycle && brush === 'delete-existing' && (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-950"
          >
            <div>
              <strong className="font-semibold">Režim hromadného mazania:</strong>{' '}
              <span>
                Klikajte na dni s existujúcimi udalosťami v kalendári, aby ste ich označili na odstránenie (alebo kliknite priamo na ikonu koša pri konkrétnej udalosti).
              </span>
            </div>
            {selectedEventsToDelete.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedDeleteIds({})}
                className="whitespace-nowrap shrink-0 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
              >
                Zrušiť výber ({selectedEventsToDelete.length})
              </button>
            )}
          </div>
        )}

        {lastAppliedCycleNote && !pendingCycle && (
          <p className="mt-2.5 text-xs font-medium text-emerald-700">
            {lastAppliedCycleNote}. Jednotlivé dni môžete ešte upraviť kliknutím pred uložením.
          </p>
        )}

        {/* Calendar Grid */}
        <div className="mt-4 grid grid-cols-7 gap-1.5">
          {WEEKDAY_HEADERS.map((wd) => (
            <div
              key={wd}
              className="py-1.5 text-center text-xs font-semibold text-slate-500"
            >
              {wd}
            </div>
          ))}

          {cells.map((cell, idx) => {
            if (!cell.dateStr || cell.dayNum === null) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="min-h-[96px] rounded-lg bg-slate-50/60"
                />
              );
            }

            const stagedType = staged[cell.dateStr];
            const dayEvents = existingByDate[cell.dateStr] || [];
            const hasExistingDay = dayEvents.some(
              (ev) => detectShiftTypeFromEvent(ev, shiftConfig) === 'day'
            );
            const hasExistingNight = dayEvents.some(
              (ev) => detectShiftTypeFromEvent(ev, shiftConfig) === 'night'
            );
            const hasMarkedForDelete = dayEvents.some((ev) =>
              Boolean(selectedDeleteIds[ev.id])
            );

            let cellBorderBg = 'border-slate-200 bg-white hover:bg-slate-50';
            if (hasMarkedForDelete) {
              cellBorderBg = 'border-red-400 bg-red-50/70';
            } else if (stagedType === 'day') {
              cellBorderBg = 'border-amber-500 border-dashed bg-amber-50/90';
            } else if (stagedType === 'night') {
              cellBorderBg = 'border-indigo-500 border-dashed bg-indigo-50/90';
            } else if (hasExistingDay && !hasExistingNight) {
              cellBorderBg = 'border-amber-200 bg-amber-50/45 hover:bg-amber-50/80';
            } else if (hasExistingNight && !hasExistingDay) {
              cellBorderBg = 'border-indigo-200 bg-indigo-50/45 hover:bg-indigo-50/80';
            } else if (cell.isToday) {
              cellBorderBg = 'border-blue-500 bg-blue-50/30 hover:bg-blue-50/60';
            }

            if (pendingCycle) {
              cellBorderBg +=
                ' cursor-crosshair hover:border-blue-600 hover:ring-1 hover:ring-blue-500';
            } else if (brush === 'delete-existing' && dayEvents.length > 0) {
              cellBorderBg += ' cursor-pointer hover:border-red-400';
            }

            return (
              <div
                key={cell.dateStr}
                role="button"
                tabIndex={0}
                onClick={() => handleDayClick(cell.dateStr!)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleDayClick(cell.dateStr!);
                  }
                }}
                className={`flex min-h-[96px] flex-col justify-between rounded-lg border p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${cellBorderBg}`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      cell.isToday ? 'text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  <div className="flex items-center gap-1">
                    {(stagedType === 'day' || hasExistingDay) && (
                      <Sun className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    {(stagedType === 'night' || hasExistingNight) && (
                      <Moon className="h-3.5 w-3.5 text-indigo-700" />
                    )}
                  </div>
                </div>

                <div className="mt-1 space-y-1 overflow-hidden">
                  {/* Existing shifts / events from Google Shift Calendar */}
                  {dayEvents.map((ev) => {
                    const kind = detectShiftTypeFromEvent(ev, shiftConfig);
                    const timeText = formatEventTimeRange(ev.start, ev.end);
                    const isMarkedDelete = Boolean(selectedDeleteIds[ev.id]);

                    return (
                      <div
                        key={ev.id}
                        className={`flex items-start justify-between gap-1 rounded px-1 py-0.5 text-[11px] leading-tight ${
                          isMarkedDelete
                            ? 'bg-red-100 text-red-900 line-through'
                            : kind === 'day'
                            ? 'bg-amber-100/80 text-amber-950 font-medium'
                            : kind === 'night'
                            ? 'bg-indigo-100/80 text-indigo-950 font-medium'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                        title={`${ev.summary} (${timeText})`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{ev.summary}</div>
                          {ev.start.dateTime && (
                            <div className="truncate font-mono text-[10px] opacity-75 tabular-nums">
                              {timeText}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteEvent(ev);
                          }}
                          title="Odstrániť túto udalosť z kalendára"
                          aria-label={`Odstrániť ${ev.summary}`}
                          className="shrink-0 rounded p-0.5 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-700"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}

                  {/* Newly staged shift waiting to be saved */}
                  {stagedType && (
                    <div
                      className={`truncate rounded px-1 py-0.5 text-[11px] font-semibold ${
                        stagedType === 'day'
                          ? 'bg-amber-200/70 text-amber-950'
                          : 'bg-indigo-200/70 text-indigo-950'
                      }`}
                    >
                      + {shiftConfig[stagedType].label}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Staged bulk save / bulk delete action bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="text-sm text-slate-600">
            {selectedEventsToDelete.length > 0 ? (
              <span className="font-medium text-red-800 tabular-nums">
                Označené na odstránenie z „{selectedCalendarName}“:{' '}
                <strong>{selectedEventsToDelete.length}</strong>{' '}
                {selectedEventsToDelete.length === 1 ? 'udalosť' : 'udalostí'}
              </span>
            ) : stagedEntries.length === 0 ? (
              <span>
                Klikajte na dni pre nové zmeny, vyberte cyklus, alebo prepnite na „Zmazať existujúce“.
              </span>
            ) : (
              <span className="tabular-nums">
                Pripravené na zápis do „{selectedCalendarName}“:{' '}
                <strong className="text-slate-900">{stagedEntries.length}</strong>{' '}
                ({dayCount}× {shiftConfig.day.label} · {nightCount}× {shiftConfig.night.label} —{' '}
                {stagedEntries
                  .slice(0, 3)
                  .map((e) => formatDisplayDate(e.dateStr))
                  .join(', ')}
                {stagedEntries.length > 3 ? ` + ${stagedEntries.length - 3} ďalších` : ''})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {selectedEventsToDelete.length > 0 && (
              <button
                type="button"
                onClick={handleCommitBulkDelete}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                <span>Odstrániť vybrané ({selectedEventsToDelete.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={stagedEntries.length === 0}
              onClick={handleCommitBulk}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <CalendarCheck className="h-4 w-4" />
              <span>
                Zapísať do „{selectedCalendarName}“ ({stagedEntries.length})
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Existing events in current month — easy single & bulk delete list */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Existujúce udalosti v mesiaci {monthLabel} ({monthEvents.length})
            </h2>
            <p className="text-xs text-slate-500">
              Kalendár „{selectedCalendarName}“ — môžete odstrániť jednotlivé udalosti alebo vybrať viacero naraz.
            </p>
          </div>

          {monthEvents.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAllMonthEvents}
                className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {allMonthEventsSelected ? 'Zrušiť výber všetkých' : 'Vybrať všetky'}
              </button>
              {selectedEventsToDelete.length > 0 && (
                <button
                  type="button"
                  onClick={handleCommitBulkDelete}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Odstrániť vybrané ({selectedEventsToDelete.length})</span>
                </button>
              )}
            </div>
          )}
        </div>

        {monthEvents.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            V tomto mesiaci zatiaľ nie sú v kalendári „{selectedCalendarName}“ žiadne udalosti.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {monthEvents.map((ev) => {
              const dateKey = (ev.start.dateTime || ev.start.date || '').slice(0, 10);
              const kind = detectShiftTypeFromEvent(ev, shiftConfig);
              const checked = Boolean(selectedDeleteIds[ev.id]);

              return (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleDeleteSelection(ev.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        checked
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-slate-300 bg-white hover:border-red-500'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>

                    {kind === 'day' && (
                      <Sun className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    {kind === 'night' && (
                      <Moon className="h-4 w-4 shrink-0 text-indigo-700" />
                    )}

                    <div className="min-w-0 flex-1">
                      <span
                        className={`text-sm font-medium ${
                          checked ? 'text-red-800 line-through' : 'text-slate-900'
                        }`}
                      >
                        {ev.summary || '(Bez názvu)'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{formatDisplayDate(dateKey)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatEventTimeRange(ev.start, ev.end)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteEvent(ev)}
                    className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Odstrániť</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
