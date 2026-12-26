import type { CalendarEventItem, NewCalendarEventInput } from '../types';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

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

export async function fetchUpcomingEvents(
  accessToken: string,
  daysAhead = 45,
  daysBack = 1
): Promise<CalendarEventItem[]> {
  const now = new Date();
  const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, 0, 0, 0);
  const timeMax = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, 23, 59, 59);

  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '150',
  });

  const res = await fetch(`${CALENDAR_API_BASE}?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = await handleResponse<{ items?: CalendarEventItem[] }>(res);
  return data.items ?? [];
}

export async function createCalendarEvent(
  accessToken: string,
  input: NewCalendarEventInput
): Promise<CalendarEventItem> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Bratislava';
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

  const res = await fetch(CALENDAR_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  return handleResponse<CalendarEventItem>(res);
}

export async function createBulkCalendarEvents(
  accessToken: string,
  events: NewCalendarEventInput[]
): Promise<CalendarEventItem[]> {
  const created: CalendarEventItem[] = [];
  for (const ev of events) {
    const item = await createCalendarEvent(accessToken, ev);
    created.push(item);
  }
  return created;
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const res = await fetch(`${CALENDAR_API_BASE}/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  await handleResponse<void>(res);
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
