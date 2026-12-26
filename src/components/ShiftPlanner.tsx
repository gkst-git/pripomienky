import { useMemo, useState } from 'react';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Moon,
  RotateCcw,
  Save,
  Sun,
} from 'lucide-react';
import type { CalendarEventItem, ShiftConfig, ShiftType } from '../types';
import { formatDateYYYYMMDD, formatDisplayDate } from '../utils/slovakVoiceParser';

interface ShiftPlannerProps {
  events: CalendarEventItem[];
  shiftConfig: ShiftConfig;
  onSaveShiftConfig: (next: ShiftConfig) => void;
  onBulkCreateShifts: (entries: { dateStr: string; shiftType: ShiftType }[]) => void;
}

const WEEKDAY_HEADERS = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

export function ShiftPlanner({
  events,
  shiftConfig,
  onSaveShiftConfig,
  onBulkCreateShifts,
}: ShiftPlannerProps) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [brush, setBrush] = useState<ShiftType | 'clear'>('day');
  const [staged, setStaged] = useState<Record<string, ShiftType>>({});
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
    // Convert JS Sunday=0..Saturday=6 to Monday=0..Sunday=6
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

  // Map existing calendar events by dateStr
  const existingByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    for (const ev of events) {
      const raw = ev.start.dateTime || ev.start.date;
      if (!raw) continue;
      const dateKey = raw.slice(0, 10);
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(ev);
    }
    return map;
  }, [events]);

  const stagedEntries = useMemo(() => {
    return Object.entries(staged)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateStr, shiftType]) => ({ dateStr, shiftType }));
  }, [staged]);

  const toggleDay = (dateStr: string) => {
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

  const applyCyclePattern = (pattern: (ShiftType | null)[]) => {
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startDay =
      viewYear === today.getFullYear() && viewMonth === today.getMonth()
        ? today.getDate()
        : 1;
    const next: Record<string, ShiftType> = { ...staged };
    let idx = 0;
    for (let d = startDay; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      const dateStr = formatDateYYYYMMDD(dt);
      const item = pattern[idx % pattern.length];
      if (item) {
        next[dateStr] = item;
      } else {
        delete next[dateStr];
      }
      idx++;
    }
    setStaged(next);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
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
  };

  const dayCount = stagedEntries.filter((e) => e.shiftType === 'day').length;
  const nightCount = stagedEntries.filter((e) => e.shiftType === 'night').length;

  return (
    <div className="space-y-6">
      {/* Shift definitions bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Definícia zmien (uložené v Google Sheets)
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Pri diktovaní alebo hromadnom pridaní sa automaticky použijú tieto časy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraftConfig(shiftConfig);
              setEditingDefs((v) => !v);
            }}
            className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            {editingDefs ? 'Zavrieť úpravu' : 'Upraviť časy zmien'}
          </button>
        </div>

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
              <span className="text-xs text-slate-500">Denný režim</span>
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
              <span className="text-xs text-slate-500">Nočný režim</span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveDefinitions} className="mt-4 space-y-4 border-t border-slate-100 pt-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-3 rounded-lg bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Sun className="h-4 w-4 text-amber-600" />
                  <span>Denná zmena</span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Názov v kalendári</label>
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
                  <label className="block text-xs font-medium text-slate-600">Názov v kalendári</label>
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
                    <label className="block text-xs font-medium text-slate-600">Koniec (ďalší deň)</label>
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
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setBrush('day')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  brush === 'day'
                    ? 'bg-amber-100 text-amber-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="h-3.5 w-3.5 text-amber-600" />
                <span>Označovať Dennú</span>
              </button>
              <button
                type="button"
                onClick={() => setBrush('night')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  brush === 'night'
                    ? 'bg-indigo-100 text-indigo-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="h-3.5 w-3.5 text-indigo-700" />
                <span>Označovať Nočnú</span>
              </button>
              <button
                type="button"
                onClick={() => setBrush('clear')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  brush === 'clear'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Guma</span>
              </button>
            </div>
          </div>
        </div>

        {/* Quick cycle shortcuts */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Klikajte na dni v kalendári pre hromadný výber zmien.</span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => applyCyclePattern(['day', 'day', 'night', 'night', null, null, null, null])}
              className="font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Vyplniť cyklus 2D · 2N · 4V
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => applyCyclePattern(['day', 'night', null, null])}
              className="font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Cyklus 1D · 1N · 2V
            </button>
            {stagedEntries.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setStaged({})}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Vymazať výber</span>
                </button>
              </>
            )}
          </div>
        </div>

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
              return <div key={`empty-${idx}`} className="min-h-[78px] rounded-lg bg-slate-50/60" />;
            }

            const stagedType = staged[cell.dateStr];
            const dayEvents = existingByDate[cell.dateStr] || [];

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => toggleDay(cell.dateStr!)}
                className={`flex min-h-[82px] flex-col justify-between rounded-lg border p-2 text-left transition-colors ${
                  stagedType === 'day'
                    ? 'border-amber-400 bg-amber-50/90'
                    : stagedType === 'night'
                    ? 'border-indigo-400 bg-indigo-50/90'
                    : cell.isToday
                    ? 'border-blue-500 bg-blue-50/30 hover:bg-blue-50/60'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      cell.isToday ? 'text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {stagedType === 'day' && (
                    <Sun className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  {stagedType === 'night' && (
                    <Moon className="h-3.5 w-3.5 text-indigo-700" />
                  )}
                </div>

                <div className="mt-1 space-y-0.5 overflow-hidden">
                  {stagedType && (
                    <div
                      className={`truncate text-[11px] font-semibold ${
                        stagedType === 'day' ? 'text-amber-900' : 'text-indigo-900'
                      }`}
                    >
                      + {stagedType === 'day' ? 'Denná' : 'Nočná'}
                    </div>
                  )}
                  {dayEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      className="truncate text-[11px] text-slate-500"
                      title={ev.summary}
                    >
                      {ev.summary}
                    </div>
                  ))}
                  {dayEvents.length > 2 && (
                    <div className="text-[10px] font-mono text-slate-400">
                      +{dayEvents.length - 2} ďalšie
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Staged bulk action bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="text-sm text-slate-600">
            {stagedEntries.length === 0 ? (
              <span>Zatiaľ nie sú vybrané žiadne nové zmeny na hromadný zápis.</span>
            ) : (
              <span className="tabular-nums">
                Vybrané na zápis:{' '}
                <strong className="text-slate-900">{stagedEntries.length}</strong>{' '}
                ({dayCount}× denná · {nightCount}× nočná —{' '}
                {stagedEntries
                  .slice(0, 3)
                  .map((e) => formatDisplayDate(e.dateStr))
                  .join(', ')}
                {stagedEntries.length > 3 ? ` + ${stagedEntries.length - 3} ďalších` : ''})
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={stagedEntries.length === 0}
            onClick={handleCommitBulk}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            <CalendarCheck className="h-4 w-4" />
            <span>Zapísať do Google Kalendára ({stagedEntries.length})</span>
          </button>
        </div>
      </section>
    </div>
  );
}
