import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, Mic, MicOff, Moon, StickyNote, Sun, CheckSquare, X } from 'lucide-react';
import type { GoogleCalendarInfo, ShiftConfig, ShiftType } from '../types';
import {
  formatDateYYYYMMDD,
  formatDisplayDate,
  parseSlovakVoiceCommand,
  type ParsedVoiceCommand,
} from '../utils/slovakVoiceParser';

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceDictationModalProps {
  open: boolean;
  shiftConfig: ShiftConfig;
  calendars: GoogleCalendarInfo[];
  selectedCalendarId: string;
  onClose: () => void;
  onSubmitShift: (dateStr: string, shiftType: ShiftType, calendarId?: string) => void;
  onSubmitEvent: (data: {
    summary: string;
    dateStr: string;
    startTime: string;
    endTime: string;
    location?: string;
    calendarId?: string;
  }) => void;
  onSubmitReminder: (title: string, dueDate: string) => void;
  onSubmitNote: (content: string) => void;
}

export function VoiceDictationModal({
  open,
  shiftConfig,
  calendars,
  selectedCalendarId,
  onClose,
  onSubmitShift,
  onSubmitEvent,
  onSubmitReminder,
  onSubmitNote,
}: VoiceDictationModalProps) {
  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const [overrideKind, setOverrideKind] = useState<ParsedVoiceCommand['kind'] | null>(null);
  const [title, setTitle] = useState('');
  const [dateStr, setDateStr] = useState(formatDateYYYYMMDD(new Date()));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [shiftType, setShiftType] = useState<ShiftType>('night');
  const [location, setLocation] = useState('');
  const [targetCalendarId, setTargetCalendarId] = useState(selectedCalendarId);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    setTranscript('');
    setSpeechError(null);
    setOverrideKind(null);
    setTitle('');
    setDateStr(formatDateYYYYMMDD(new Date()));
    setStartTime('09:00');
    setEndTime('10:00');
    setLocation('');
    setTargetCalendarId(selectedCalendarId);
  }, [open, selectedCalendarId]);

  const parsed = useMemo(() => {
    if (!transcript.trim()) return null;
    return parseSlovakVoiceCommand(transcript, shiftConfig);
  }, [transcript, shiftConfig]);

  useEffect(() => {
    if (!parsed) return;
    setOverrideKind(parsed.kind);
    setTitle(parsed.title);
    if (parsed.dateStr) setDateStr(parsed.dateStr);
    setStartTime(parsed.startTime);
    setEndTime(parsed.endTime);
    if (parsed.shiftType) setShiftType(parsed.shiftType);
  }, [parsed]);

  const activeKind: ParsedVoiceCommand['kind'] = overrideKind || 'event';

  const startListening = () => {
    setSpeechError(null);
    const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechError('Váš prehliadač nepodporuje hlasové diktovanie. Napíšte príkaz ručne nižšie.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'sk-SK';
      rec.continuous = false;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript;
        }
        setTranscript(combined.trim());
      };

      rec.onerror = (ev) => {
        setIsListening(false);
        if (ev.error === 'not-allowed') {
          setSpeechError('Prístup k mikrofónu bol zamietnutý. Povoľte mikrofón v prehliadači.');
        } else if (ev.error !== 'aborted') {
          setSpeechError('Nepodarilo sa rozpoznať reč. Skúste znova alebo napíšte príkaz.');
        }
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      setSpeechError('Nepodarilo sa spustiť mikrofón.');
    }
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setIsListening(false);
  };

  const applyShiftPreset = (type: ShiftType) => {
    setOverrideKind('shift');
    setShiftType(type);
    setTitle(shiftConfig[type].label);
    setStartTime(shiftConfig[type].startTime);
    setEndTime(shiftConfig[type].endTime);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeKind === 'shift') {
      onClose();
      onSubmitShift(dateStr, shiftType, targetCalendarId);
      return;
    }
    if (activeKind === 'reminder') {
      if (!title.trim()) return;
      onClose();
      onSubmitReminder(title.trim(), dateStr);
      return;
    }
    if (activeKind === 'note') {
      if (!title.trim()) return;
      onClose();
      onSubmitNote(title.trim());
      return;
    }
    if (!title.trim()) return;
    onClose();
    onSubmitEvent({
      summary: title.trim(),
      dateStr,
      startTime,
      endTime,
      location: location.trim() || undefined,
      calendarId: targetCalendarId,
    });
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="voice-modal-title" className="text-lg font-semibold text-slate-900">
              Nadiktovať alebo pridať udalosť
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Skúste: „na zajtra mám nočnú“, „v piatok o 15:00 zubár“, alebo „pripomeň mi kúpiť farbu“
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavrieť"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Voice capture strip */}
        <div className="mt-5 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={isListening ? stopListening : startListening}
              disabled={!speechSupported}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                isListening
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-blue-700 text-white hover:bg-blue-800 disabled:bg-slate-300'
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="h-4 w-4" />
                  <span>Zastaviť diktovanie</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  <span>Spustiť mikrofón</span>
                </>
              )}
            </button>

            <input
              type="text"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Alebo napíšte vetu, napr. Na zajtra mám nočnú…"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Rýchle príklady:</span>
            <button
              type="button"
              onClick={() => setTranscript('Na zajtra mám nočnú, daj mi ju do kalendára')}
              className="underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
            >
              Zajtra nočná
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setTranscript('Pozajtra mám dennú')}
              className="underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
            >
              Pozajtra denná
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setTranscript('Zajtra o 14:30 servis auta')}
              className="underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
            >
              Zajtra o 14:30 servis auta
            </button>
          </div>

          {speechError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {speechError}
            </p>
          )}
        </div>

        {/* Type switcher */}
        <div className="mt-5 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => applyShiftPreset(shiftType)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeKind === 'shift'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            <span>Zmena</span>
          </button>
          <button
            type="button"
            onClick={() => setOverrideKind('event')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeKind === 'event'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Udalosť</span>
          </button>
          <button
            type="button"
            onClick={() => setOverrideKind('reminder')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeKind === 'reminder'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>Pripomienka</span>
          </button>
          <button
            type="button"
            onClick={() => setOverrideKind('note')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeKind === 'note'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span>Poznámka</span>
          </button>
        </div>

        {/* Structured preview & edit form */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {activeKind === 'shift' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => applyShiftPreset('day')}
                  className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                    shiftType === 'day'
                      ? 'border-amber-500 bg-amber-50 text-amber-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{shiftConfig.day.label}</div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums opacity-80">
                      {shiftConfig.day.startTime} – {shiftConfig.day.endTime}
                    </div>
                  </div>
                  <Sun className="h-5 w-5 text-amber-600" />
                </button>
                <button
                  type="button"
                  onClick={() => applyShiftPreset('night')}
                  className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                    shiftType === 'night'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{shiftConfig.night.label}</div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums opacity-80">
                      {shiftConfig.night.startTime} – {shiftConfig.night.endTime}
                      {shiftConfig.night.overnight ? ' (+1d)' : ''}
                    </div>
                  </div>
                  <Moon className="h-5 w-5 text-indigo-700" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Dátum zmeny ({formatDisplayDate(dateStr)})
                </label>
                <input
                  type="date"
                  required
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          ) : activeKind === 'event' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">Názov udalosti</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Napr. Zubár, Porada, Servis auta"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600">Dátum</label>
                  <input
                    type="date"
                    required
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Od</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Do</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Miesto (voliteľné)</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Adresa alebo poznámka k miestu"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          ) : activeKind === 'reminder' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">Text pripomienky</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Čo si treba zapamätať?"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Termín (voliteľný)</label>
                <input
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-600">Obsah rýchlej poznámky</label>
              <textarea
                rows={3}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Krátka poznámka do Google Sheets…"
                className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          {(activeKind === 'shift' || activeKind === 'event') && calendars.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Cieľový Google Kalendár
              </label>
              <select
                value={targetCalendarId}
                onChange={(e) => setTargetCalendarId(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {calendars.map((cal) => (
                  <option key={cal.id} value={cal.id}>
                    {cal.summary}
                    {cal.primary ? ' (Primárny)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Zrušiť
            </button>
            <button
              type="submit"
              className="whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
            >
              {activeKind === 'shift'
                ? 'Pridať zmenu do Kalendára'
                : activeKind === 'event'
                ? 'Pridať do Kalendára'
                : activeKind === 'reminder'
                ? 'Uložiť pripomienku'
                : 'Uložiť poznámku'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
