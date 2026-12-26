export type ShiftType = 'day' | 'night';

export interface ShiftDefinition {
  type: ShiftType;
  label: string;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  overnight: boolean;
}

export interface ShiftConfig {
  day: ShiftDefinition;
  night: ShiftDefinition;
}

export interface GoogleCalendarInfo {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  calendarId?: string;
  calendarSummary?: string;
  start: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  htmlLink?: string;
}

export interface NewCalendarEventInput {
  summary: string;
  description?: string;
  location?: string;
  startDateTime: string; // ISO string with offset
  endDateTime: string;   // ISO string with offset
}

export interface ReminderItem {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD or empty
  done: boolean;
  createdAt: string;
}

export interface NoteItem {
  id: string;
  content: string;
  pinned: boolean;
  updatedAt: string;
}

export interface GeofenceZone {
  id: string;
  name: string;
  reminderText: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  placeId?: string;
  active: boolean;
  lastTriggeredAt?: string;
}

export interface DashboardDatabase {
  spreadsheetId: string;
  spreadsheetUrl: string;
  reminders: ReminderItem[];
  notes: NoteItem[];
  geofences: GeofenceZone[];
  shiftConfig: ShiftConfig;
}

export interface ConfirmRequest {
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

export type ActiveTab = 'overview' | 'shifts' | 'notes' | 'geofence' | 'settings';

export const DEFAULT_SHIFT_CONFIG: ShiftConfig = {
  day: {
    type: 'day',
    label: 'Denná zmena',
    startTime: '06:00',
    endTime: '18:00',
    overnight: false,
  },
  night: {
    type: 'night',
    label: 'Nočná zmena',
    startTime: '18:00',
    endTime: '06:00',
    overnight: true,
  },
};
