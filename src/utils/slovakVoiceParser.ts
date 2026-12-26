import type { ShiftConfig, ShiftType } from '../types';

export interface ParsedVoiceCommand {
  kind: 'shift' | 'event' | 'reminder' | 'note';
  shiftType?: ShiftType;
  title: string;
  dateStr: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  overnight?: boolean;
  rawText: string;
}

const MONTHS_SK: Record<string, number> = {
  januar: 1, januara: 1, jan: 1,
  februar: 2, februara: 2, feb: 2,
  marec: 3, marca: 3, mar: 3,
  april: 4, aprila: 4, apr: 4,
  maj: 5, maja: 5,
  jun: 6, juna: 6,
  jul: 7, jula: 7,
  august: 8, augusta: 8, aug: 8,
  september: 9, septembra: 9, sep: 9,
  oktober: 10, oktobra: 10, okt: 10,
  november: 11, novembra: 11, nov: 11,
  december: 12, decembra: 12, dec: 12,
};

const WEEKDAYS_SK: Record<string, number> = {
  nedela: 0, nedelu: 0, nedele: 0, ne: 0,
  pondelok: 1, pondelka: 1, po: 1,
  utorok: 2, utorka: 2, ut: 2,
  streda: 3, stredu: 3, st: 3,
  stvrtok: 4, stvrtka: 4, stv: 4,
  piatok: 5, piatka: 5, pi: 5,
  sobota: 6, sobotu: 6, so: 6,
};

export function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function formatDateYYYYMMDD(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('sk-SK', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function formatEventTimeRange(
  start?: { dateTime?: string; date?: string },
  end?: { dateTime?: string; date?: string }
): string {
  if (!start) return '';
  if (start.date && !start.dateTime) {
    return 'Celý deň';
  }
  if (!start.dateTime) return '';
  const s = new Date(start.dateTime);
  const timeFmt = new Intl.DateTimeFormat('sk-SK', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (!end?.dateTime) return timeFmt.format(s);
  const e = new Date(end.dateTime);
  const crossesMidnight =
    s.getDate() !== e.getDate() || s.getMonth() !== e.getMonth();
  return `${timeFmt.format(s)} – ${timeFmt.format(e)}${crossesMidnight ? ' (+1d)' : ''}`;
}

function addMinutesToTime(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (h * 60 + m + mins) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export function parseSlovakVoiceCommand(
  rawText: string,
  shiftConfig: ShiftConfig,
  referenceDate = new Date()
): ParsedVoiceCommand {
  const clean = rawText.trim();
  const norm = stripDiacritics(clean);

  // Detect target date
  const targetDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  let dateExplicit = false;

  if (/\bpozajtra\b/.test(norm)) {
    targetDate.setDate(targetDate.getDate() + 2);
    dateExplicit = true;
  } else if (/\bzajtra\b/.test(norm)) {
    targetDate.setDate(targetDate.getDate() + 1);
    dateExplicit = true;
  } else if (/\bdnes\b|\btento den\b|\bna dnes\b/.test(norm)) {
    dateExplicit = true;
  }

  // Explicit DD.MM. or DD. monthName
  if (!dateExplicit) {
    const numDateMatch = norm.match(/\b(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?/);
    if (numDateMatch) {
      const day = Number(numDateMatch[1]);
      const month = Number(numDateMatch[2]);
      const year = numDateMatch[3] ? Number(numDateMatch[3]) : targetDate.getFullYear();
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        const candidate = new Date(year, month - 1, day);
        if (!numDateMatch[3] && candidate < targetDate) {
          candidate.setFullYear(year + 1);
        }
        targetDate.setTime(candidate.getTime());
        dateExplicit = true;
      }
    }
  }

  if (!dateExplicit) {
    const monthNamesPattern = Object.keys(MONTHS_SK).join('|');
    const namedDateMatch = norm.match(
      new RegExp(`\\b(\\d{1,2})\\.?\\s*(${monthNamesPattern})\\b`)
    );
    if (namedDateMatch) {
      const day = Number(namedDateMatch[1]);
      const month = MONTHS_SK[namedDateMatch[2]];
      if (day >= 1 && day <= 31 && month) {
        const candidate = new Date(targetDate.getFullYear(), month - 1, day);
        if (candidate < targetDate) {
          candidate.setFullYear(candidate.getFullYear() + 1);
        }
        targetDate.setTime(candidate.getTime());
        dateExplicit = true;
      }
    }
  }

  // Weekday mention ("v pondelok", "budúci piatok", "na sobotu")
  if (!dateExplicit) {
    const weekdayPattern = Object.keys(WEEKDAYS_SK).join('|');
    const wdMatch = norm.match(
      new RegExp(`\\b(?:buduc[aiye]\\s+)?(?:v|vo|na)?\\s*(${weekdayPattern})\\b`)
    );
    if (wdMatch) {
      const targetDow = WEEKDAYS_SK[wdMatch[1]];
      const currentDow = targetDate.getDay();
      let diff = (targetDow - currentDow + 7) % 7;
      if (diff === 0 && /\bbuduc/.test(wdMatch[0])) {
        diff = 7;
      }
      targetDate.setDate(targetDate.getDate() + diff);
      dateExplicit = true;
    }
  }

  const dateStr = formatDateYYYYMMDD(targetDate);

  // Check for shift keywords first ("nočná" / "denná")
  const hasNight = /\bnocn[aueyi]/.test(norm);
  const hasDay = /\bdenn[aueyi]/.test(norm);

  if (hasNight || hasDay) {
    const shiftType: ShiftType = hasNight ? 'night' : 'day';
    const def = shiftConfig[shiftType];
    return {
      kind: 'shift',
      shiftType,
      title: def.label,
      dateStr,
      startTime: def.startTime,
      endTime: def.endTime,
      overnight: def.overnight,
      rawText: clean,
    };
  }

  // Check for quick note prefix
  if (/^(poznamka|zapis|zapisk[uy]?)\b/.test(norm)) {
    const stripped = clean
      .replace(/^(poznámka|poznamka|zápis|zapis|zapíš|zapis)\s*:?\s*/i, '')
      .trim();
    return {
      kind: 'note',
      title: stripped || clean,
      dateStr,
      startTime: '09:00',
      endTime: '10:00',
      rawText: clean,
    };
  }

  // Check for explicit time range ("od 10:00 do 12:30" or "o 14:30" or "o 9")
  let startTime = '09:00';
  let endTime = '10:00';
  let hasTime = false;

  const rangeMatch = norm.match(
    /\bod\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:hod(?:in)?\.?)?\s*do\s*(\d{1,2})(?:[:.](\d{2}))?/
  );
  if (rangeMatch) {
    const sh = Math.min(23, Number(rangeMatch[1]));
    const sm = Math.min(59, Number(rangeMatch[2] || 0));
    const eh = Math.min(23, Number(rangeMatch[3]));
    const em = Math.min(59, Number(rangeMatch[4] || 0));
    startTime = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
    endTime = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
    hasTime = true;
  } else {
    const singleTimeMatch = norm.match(/\bo\s*(\d{1,2})(?:[:.](\d{2}))?\b/);
    if (singleTimeMatch) {
      const sh = Math.min(23, Number(singleTimeMatch[1]));
      const sm = Math.min(59, Number(singleTimeMatch[2] || 0));
      startTime = `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
      endTime = addMinutesToTime(startTime, 60);
      hasTime = true;
    }
  }

  // Check for reminder intent without explicit time
  if (
    !hasTime &&
    /\b(pripomen|pripomienk[au]|nezabudnut|kupit|treba)\b/.test(norm) &&
    !/\bkalendar/.test(norm)
  ) {
    const cleanedTitle = clean
      .replace(/^(pripomeň mi|pripomen mi|pripomienka)\s*:?\s*/i, '')
      .trim();
    return {
      kind: 'reminder',
      title: cleanedTitle || clean,
      dateStr: dateExplicit ? dateStr : '',
      startTime,
      endTime,
      rawText: clean,
    };
  }

  // Clean up filler phrases for calendar event title
  let eventTitle = clean
    .replace(/\b(daj mi (to|ju|ho)? do kalendára|daj do kalendára|pridaj do kalendára|pridaj udalosť|nová udalosť)\b/gi, '')
    .replace(/\b(na zajtra|zajtra|pozajtra|dnes|na dnes)\b/gi, '')
    .replace(/\bod\s*\d{1,2}(?:[:.]\d{2})?\s*do\s*\d{1,2}(?:[:.]\d{2})?/gi, '')
    .replace(/\bo\s*\d{1,2}(?:[:.]\d{2})?\b/gi, '')
    .replace(/\b\d{1,2}\.\s*\d{1,2}\.(?:\s*\d{4})?/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '')
    .trim();

  if (!eventTitle) {
    eventTitle = clean || 'Nová udalosť';
  } else {
    eventTitle = eventTitle.charAt(0).toUpperCase() + eventTitle.slice(1);
  }

  return {
    kind: 'event',
    title: eventTitle,
    dateStr,
    startTime,
    endTime,
    overnight: false,
    rawText: clean,
  };
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}
