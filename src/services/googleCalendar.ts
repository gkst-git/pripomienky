import type {
  CalendarEventItem,
  GoogleCalendarInfo,
  NewCalendarEventInput,
  ShiftConfig,
  ShiftDefinition,
  ShiftType,
} from '../types';
import { stripDiacritics } from '../utils/slovakVoiceParser';

const CALENDAR_API_ROOT = 'https://www.googleapis.com/calendar/v3';

export class AuthExpiredError extends Error {
  constructor(message = 'Platnosť prihlásenia vypršala. Prihláste sa znova.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const detail = errBody?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Chyba Google Kalendára: ${detail}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

const SAVED_CALENDAR_KEY = 'dennik_zmeny_selected_calendar_id';

export function getSavedCalendarId(): string | null {
  try {
    return localStorage.getItem(SAVED_CALENDAR_KEY);
  } catch {
    return null;
  }
}

export function saveCalendarId(calendarId: string | null) {
  try {
    if (calendarId) {
      localStorage.setItem(SAVED_CALENDAR_KEY, calendarId);
    } else {
      localStorage.removeItem(SAVED_CALENDAR_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function fetchCalendarList(
  accessToken: string
): Promise<GoogleCalendarInfo[]> {
  const res = await fetch(
    `${CALENDAR_API_ROOT}/users/me/calendarList?minAccessRole=writer&showHidden=false`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  const data = await handleResponse<{
    items?: (GoogleCalendarInfo & { summaryOverride?: string })[];
  }>(res);
  return (data.items ?? []).map((item) => ({
    id: item.id,
    summary: item.summaryOverride || item.summary || item.id,
    primary: item.primary,
    backgroundColor: item.backgroundColor,
    accessRole: item.accessRole,
  }));
}

export function findPreferredShiftCalendar(
  calendars: GoogleCalendarInfo[]
): GoogleCalendarInfo | null {
  if (calendars.length === 0) return null;

  const savedId = getSavedCalendarId();
  if (savedId) {
    const savedMatch = calendars.find((c) => c.id === savedId);
    if (savedMatch) return savedMatch;
  }

  const exactShift = calendars.find(
    (c) => stripDiacritics(c.summary || '').trim() === 'shift calendar'
  );
  if (exactShift) return exactShift;

  const partialShift = calendars.find((c) => {
    const norm = stripDiacritics(c.summary || '');
    return norm.includes('shift') || norm.includes('zmen');
  });
  if (partialShift) return partialShift;

  const primary = calendars.find((c) => c.primary);
  return primary || calendars[0];
}

export async function fetchCalendarEventsForRange(
  accessToken: string,
  calendarId: string,
  timeMin: Date,
  timeMax: Date,
  calendarSummary?: string
): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  const url = `${CALENDAR_API_ROOT}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = await handleResponse<{ items?: CalendarEventItem[] }>(res);
  return (data.items ?? []).map((item) => ({
    ...item,
    calendarId,
    calendarSummary,
  }));
}

export async function fetchUpcomingEvents(
  accessToken: string,
  calendarsToQuery: { id: string; summary?: string }[] = [{ id: 'primary', summary: 'Primárny kalendár' }],
  daysAhead = 45,
  daysBack = 1
): Promise<CalendarEventItem[]> {
  const now = new Date();
  const timeMin = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysBack,
    0,
    0,
    0
  );
  const timeMax = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysAhead,
    23,
    59,
    59
  );

  // Deduplicate calendar IDs (e.g. if Shift Calendar === primary)
  const seenCalIds = new Set<string>();
  const uniqueCalendars = calendarsToQuery.filter((c) => {
    if (seenCalIds.has(c.id)) return false;
    seenCalIds.add(c.id);
    return true;
  });

  const results = await Promise.all(
    uniqueCalendars.map((cal) =>
      fetchCalendarEventsForRange(accessToken, cal.id, timeMin, timeMax, cal.summary)
    )
  );

  const merged = results.flat();
  const dedupedByKey = new Map<string, CalendarEventItem>();
  for (const ev of merged) {
    const key = `${ev.calendarId || 'primary'}::${ev.id}`;
    if (!dedupedByKey.has(key)) {
      dedupedByKey.set(key, ev);
    }
  }

  return Array.from(dedupedByKey.values()).sort((a, b) => {
    const aTime = new Date(a.start.dateTime || a.start.date || 0).getTime();
    const bTime = new Date(b.start.dateTime || b.start.date || 0).getTime();
    return aTime - bTime;
  });
}

export async function fetchMonthCalendarEvents(
  accessToken: string,
  calendarId: string,
  year: number,
  month: number, // 0-indexed
  calendarSummary?: string
): Promise<CalendarEventItem[]> {
  const timeMin = new Date(year, month, 1, 0, 0, 0);
  const timeMax = new Date(year, month + 1, 0, 23, 59, 59);
  return fetchCalendarEventsForRange(
    accessToken,
    calendarId,
    timeMin,
    timeMax,
    calendarSummary
  );
}

export async function createCalendarEvent(
  accessToken: string,
  input: NewCalendarEventInput,
  calendarId = 'primary'
): Promise<CalendarEventItem> {
  const timeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Bratislava';
  const body = {
    summary: input.summary,
    description: input.description || undefined,
    location: input.location || undefined,
    start: {
      dateTime: input.startDateTime,
      timeZone,
    },
    end: {
      dateTime: input.endDateTime,
      timeZone,
    },
  };

  const url = `${CALENDAR_API_ROOT}/calendars/${encodeURIComponent(calendarId)}/events`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const created = await handleResponse<CalendarEventItem>(res);
  return { ...created, calendarId };
}

export async function createBulkCalendarEvents(
  accessToken: string,
  events: NewCalendarEventInput[],
  calendarId = 'primary'
): Promise<CalendarEventItem[]> {
  const created: CalendarEventItem[] = [];
  for (const ev of events) {
    const item = await createCalendarEvent(accessToken, ev, calendarId);
    created.push(item);
  }
  return created;
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string,
  calendarId = 'primary'
): Promise<void> {
  const url = `${CALENDAR_API_ROOT}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  await handleResponse<void>(res);
}

export async function deleteBulkCalendarEvents(
  accessToken: string,
  events: { id: string; calendarId?: string }[]
): Promise<void> {
  for (const ev of events) {
    await deleteCalendarEvent(accessToken, ev.id, ev.calendarId || 'primary');
  }
}

export function detectShiftTypeFromEvent(
  ev: CalendarEventItem,
  shiftConfig: ShiftConfig
): ShiftType | null {
  const norm = stripDiacritics(ev.summary || '').trim();
  if (!norm) return null;

  const normNightLabel = stripDiacritics(shiftConfig.night.label || '').trim();
  const normDayLabel = stripDiacritics(shiftConfig.day.label || '').trim();

  if (
    (normNightLabel && norm === normNightLabel) ||
    /\bnight\b/.test(norm) ||
    /\bnocn/.test(norm)
  ) {
    return 'night';
  }

  if (
    (normDayLabel && norm === normDayLabel) ||
    /\bday\s*shift\b/.test(norm) ||
    /^day$/.test(norm) ||
    /\bdenn/.test(norm)
  ) {
    return 'day';
  }

  return null;
}

function formatHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function extractPairedShiftTemplates(
  events: CalendarEventItem[],
  shiftConfig: ShiftConfig
): { day?: ShiftDefinition; night?: ShiftDefinition } {
  let detectedDay: ShiftDefinition | undefined;
  let detectedNight: ShiftDefinition | undefined;

  // Iterate newest-first so most recent shift convention wins
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    const kind = detectShiftTypeFromEvent(ev, shiftConfig);
    if (!kind) continue;
    if (kind === 'day' && detectedDay) continue;
    if (kind === 'night' && detectedNight) continue;

    if (ev.start.dateTime && ev.end.dateTime) {
      const s = new Date(ev.start.dateTime);
      const e = new Date(ev.end.dateTime);
      const overnight =
        s.getDate() !== e.getDate() ||
        s.getMonth() !== e.getMonth() ||
        s.getFullYear() !== e.getFullYear();

      const def: ShiftDefinition = {
        type: kind,
        label: ev.summary.trim(),
        startTime: formatHHMM(s),
        endTime: formatHHMM(e),
        overnight,
      };
      if (kind === 'day') detectedDay = def;
      if (kind === 'night') detectedNight = def;
    } else if (ev.summary?.trim()) {
      const fallback = shiftConfig[kind];
      const def: ShiftDefinition = {
        ...fallback,
        label: ev.summary.trim(),
      };
      if (kind === 'day') detectedDay = def;
      if (kind === 'night') detectedNight = def;
    }

    if (detectedDay && detectedNight) break;
  }

  return { day: detectedDay, night: detectedNight };
}

export function buildShiftEventDateTimes(
  dateStr: string, // YYYY-MM-DD
  startTime: string, // HH:mm
  endTime: string,   // HH:mm
  overnight: boolean
): { startDateTime: string; endDateTime: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);

  const start = new Date(y, m - 1, d, sh, sm, 0);
  const end = new Date(y, m - 1, d, eh, em, 0);

  if (overnight || end <= start) {
    end.setDate(end.getDate() + 1);
  }

  return {
    startDateTime: toLocalIsoWithOffset(start),
    endDateTime: toLocalIsoWithOffset(end),
  };
}

export function toLocalIsoWithOffset(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const tzOffsetMin = -date.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(tzOffsetMin);
  const offH = pad(Math.floor(absOffset / 60));
  const offM = pad(absOffset % 60);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${offH}:${offM}`;
}
