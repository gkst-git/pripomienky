import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BellRing,
  CalendarDays,
  LayoutDashboard,
  MapPin,
  Mic,
  Settings,
  StickyNote,
  X,
} from 'lucide-react';
import {
  DEFAULT_SHIFT_CONFIG,
  type ActiveTab,
  type CalendarEventItem,
  type ConfirmRequest,
  type GeofenceZone,
  type NoteItem,
  type ReminderItem,
  type ShiftConfig,
  type ShiftType,
} from './types';
import { clearAccessToken, googleSignIn, initAuth, logout } from './services/auth';
import {
  AuthExpiredError,
  buildShiftEventDateTimes,
  createBulkCalendarEvents,
  createCalendarEvent,
  deleteCalendarEvent,
  fetchUpcomingEvents,
} from './services/googleCalendar';
import {
  initializeAndLoadDatabase,
  saveGeofencesToSheet,
  saveNotesToSheet,
  saveRemindersToSheet,
  saveShiftConfigToSheet,
} from './services/googleSheets';
import {
  formatDisplayDate,
  haversineDistanceMeters,
} from './utils/slovakVoiceParser';
import { SignedOutLanding } from './components/SignedOutLanding';
import { ConfirmDialog } from './components/ConfirmDialog';
import { VoiceDictationModal } from './components/VoiceDictationModal';
import { OverviewPanel } from './components/OverviewPanel';
import { ShiftPlanner } from './components/ShiftPlanner';
import { NotesAndRemindersPanel } from './components/NotesAndRemindersPanel';
import { GeofencePanel } from './components/GeofencePanel';
import { SettingsPanel } from './components/SettingsPanel';

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Prehľad', icon: LayoutDashboard },
  { id: 'shifts', label: 'Plánovač zmien', icon: CalendarDays },
  { id: 'notes', label: 'Pripomienky & Poznámky', icon: StickyNote },
  { id: 'geofence', label: 'Geo-fencing', icon: MapPin },
  { id: 'settings', label: 'Nastavenia', icon: Settings },
];

export default function App() {
  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Live Google Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);

  // Live Google Sheets DB state
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [spreadsheetUrl, setSpreadsheetUrl] = useState<string | null>(null);
  const [isLoadingDb, setIsLoadingDb] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [geofences, setGeofences] = useState<GeofenceZone[]>([]);
  const [shiftConfig, setShiftConfig] = useState<ShiftConfig>(DEFAULT_SHIFT_CONFIG);

  // Live GPS Geo-fencing state
  const [isTrackingGps, setIsTrackingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [userPosition, setUserPosition] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
  } | null>(null);
  const [activeGeoAlert, setActiveGeoAlert] = useState<GeofenceZone | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    return Notification.permission === 'granted';
  });

  const watchIdRef = useRef<number | null>(null);
  const lastTriggeredMapRef = useRef<Record<string, number>>({});
  const geofencesRef = useRef<GeofenceZone[]>(geofences);

  useEffect(() => {
    geofencesRef.current = geofences;
  }, [geofences]);

  // Listen to global Google Maps quota exceeded event
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof AuthExpiredError) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        setAuthNotice('Platnosť prihlásenia vypršala. Prihláste sa znova.');
        return;
      }
      const msg = err instanceof Error ? err.message : fallbackMessage;
      showToast(msg, 'err');
    },
    [showToast]
  );

  const loadCalendarEvents = useCallback(
    async (accessToken: string) => {
      setIsLoadingEvents(true);
      setEventsError(null);
      try {
        const items = await fetchUpcomingEvents(accessToken);
        setEvents(items);
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleApiError(err, '');
          return;
        }
        setEventsError(
          err instanceof Error ? err.message : 'Nepodarilo sa načítať Google Kalendár.'
        );
      } finally {
        setIsLoadingEvents(false);
      }
    },
    [handleApiError]
  );

  const loadSheetsDatabase = useCallback(
    async (accessToken: string, preferredSheetId?: string) => {
      setIsLoadingDb(true);
      setDbError(null);
      try {
        const db = await initializeAndLoadDatabase(accessToken, preferredSheetId);
        setSpreadsheetId(db.spreadsheetId);
        setSpreadsheetUrl(db.spreadsheetUrl);
        setReminders(db.reminders);
        setNotes(db.notes);
        setGeofences(db.geofences);
        setShiftConfig(db.shiftConfig);
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleApiError(err, '');
          return;
        }
        setDbError(
          err instanceof Error ? err.message : 'Nepodarilo sa načítať Google Sheets databázu.'
        );
      } finally {
        setIsLoadingDb(false);
      }
    },
    [handleApiError]
  );

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Load workspace data when authenticated with token
  useEffect(() => {
    if (!token || needsAuth) return;
    void loadCalendarEvents(token);
    void loadSheetsDatabase(token);
  }, [token, needsAuth, loadCalendarEvents, loadSheetsDatabase]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      console.error('Login failed:', err);
      setAuthNotice(
        'Prihlásenie bolo zrušené alebo zablokované. Povoľte vyskakovacie okná a skúste znova.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTrackingGps(false);
    await logout();
    setUser(null);
    setToken(null);
    setEvents([]);
    setReminders([]);
    setNotes([]);
    setGeofences([]);
    setSpreadsheetId(null);
    setSpreadsheetUrl(null);
    setNeedsAuth(true);
  };

  // Trigger a geofence alert (in-app banner + optional browser notification)
  const triggerGeofenceAlert = useCallback((zone: GeofenceZone) => {
    setActiveGeoAlert(zone);
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(`Geo-pripomienka: ${zone.name}`, {
          body: zone.reminderText,
        });
      } catch {
        // Ignore browser notification restrictions
      }
    }
  }, []);

  // GPS tracking lifecycle
  const handleToggleGps = () => {
    if (isTrackingGps) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setIsTrackingGps(false);
      showToast('GPS sledovanie bolo vypnuté.');
      return;
    }

    if (!navigator.geolocation) {
      setGpsError('Tento prehliadač nepodporuje geolokáciu.');
      return;
    }

    setGpsError(null);
    setIsTrackingGps(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setUserPosition(current);
        setGpsError(null);

        const nowMs = Date.now();
        for (const zone of geofencesRef.current) {
          if (!zone.active) continue;
          const dist = haversineDistanceMeters(
            current.lat,
            current.lng,
            zone.lat,
            zone.lng
          );
          if (dist <= zone.radiusMeters) {
            const last = lastTriggeredMapRef.current[zone.id] || 0;
            // 15 minute cooldown per zone
            if (nowMs - last > 15 * 60 * 1000) {
              lastTriggeredMapRef.current[zone.id] = nowMs;
              triggerGeofenceAlert(zone);
            }
          }
        }
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Prístup k polohe bol zamietnutý. Povoľte ho v nastaveniach prehliadača.'
            : 'Nepodarilo sa získať GPS polohu.'
        );
        setIsTrackingGps(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 15000,
        timeout: 15000,
      }
    );
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Prehliadač nepodporuje systémové notifikácie.', 'err');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationsEnabled(perm === 'granted');
    if (perm === 'granted') {
      showToast('Notifikácie pre geo-fencing sú povolené.');
    } else {
      showToast('Notifikácie neboli povolené. Upozornenia sa zobrazia v aplikácii.', 'err');
    }
  };

  // --- Confirmed Google Calendar Mutations ---

  const requestAddShift = (dateStr: string, shiftType: ShiftType) => {
    if (!token) return;
    const def = shiftConfig[shiftType];
    const { startDateTime, endDateTime } = buildShiftEventDateTimes(
      dateStr,
      def.startTime,
      def.endTime,
      def.overnight
    );

    setConfirmRequest({
      title: `Pridať ${def.label.toLowerCase()} do Google Kalendára?`,
      description: 'Vytvorí sa nová udalosť vo vašom primárnom Google Kalendári.',
      details: [
        `${formatDisplayDate(dateStr)} · ${def.label} (${def.startTime} – ${def.endTime}${def.overnight ? ' +1d' : ''})`,
      ],
      confirmLabel: 'Zapísať do Kalendára',
      onConfirm: async () => {
        try {
          await createCalendarEvent(token, {
            summary: def.label,
            description: 'Pridané cez Denník & Zmeny',
            startDateTime,
            endDateTime,
          });
          await loadCalendarEvents(token);
          showToast(`${def.label} (${formatDisplayDate(dateStr)}) pridaná do kalendára.`);
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa zapísať zmenu do kalendára.');
        }
      },
    });
  };

  const requestBulkCreateShifts = (
    entries: { dateStr: string; shiftType: ShiftType }[]
  ) => {
    if (!token || entries.length === 0) return;

    const details = entries.map(({ dateStr, shiftType }) => {
      const def = shiftConfig[shiftType];
      return `${formatDisplayDate(dateStr)} (${dateStr}) — ${def.label} (${def.startTime}–${def.endTime}${def.overnight ? ' +1d' : ''})`;
    });

    setConfirmRequest({
      title: `Zapísať ${entries.length} zmien do Google Kalendára?`,
      description:
        'Hromadne sa vytvoria nasledujúce udalosti vo vašom primárnom Google Kalendári.',
      details,
      confirmLabel: `Zapísať (${entries.length})`,
      onConfirm: async () => {
        try {
          const inputs = entries.map(({ dateStr, shiftType }) => {
            const def = shiftConfig[shiftType];
            const { startDateTime, endDateTime } = buildShiftEventDateTimes(
              dateStr,
              def.startTime,
              def.endTime,
              def.overnight
            );
            return {
              summary: def.label,
              description: 'Pridané hromadne cez Denník & Zmeny',
              startDateTime,
              endDateTime,
            };
          });
          await createBulkCalendarEvents(token, inputs);
          await loadCalendarEvents(token);
          showToast(`Úspešne zapísaných ${entries.length} zmien do Google Kalendára.`);
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa hromadne zapísať zmeny.');
        }
      },
    });
  };

  const requestAddEvent = (data: {
    summary: string;
    dateStr: string;
    startTime: string;
    endTime: string;
    location?: string;
  }) => {
    if (!token) return;
    const { startDateTime, endDateTime } = buildShiftEventDateTimes(
      data.dateStr,
      data.startTime,
      data.endTime,
      false
    );

    setConfirmRequest({
      title: 'Pridať udalosť do Google Kalendára?',
      description: 'Nasledujúca udalosť bude vytvorená vo vašom Google Kalendári.',
      details: [
        `${data.summary}`,
        `${formatDisplayDate(data.dateStr)} · ${data.startTime} – ${data.endTime}${data.location ? ` · ${data.location}` : ''}`,
      ],
      confirmLabel: 'Pridať udalosť',
      onConfirm: async () => {
        try {
          await createCalendarEvent(token, {
            summary: data.summary,
            location: data.location,
            startDateTime,
            endDateTime,
          });
          await loadCalendarEvents(token);
          showToast(`Udalosť „${data.summary}“ bola pridaná do kalendára.`);
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa pridať udalosť.');
        }
      },
    });
  };

  const requestDeleteEvent = (ev: CalendarEventItem) => {
    if (!token) return;
    setConfirmRequest({
      title: 'Odstrániť udalosť z Google Kalendára?',
      description:
        'Táto akcia natrvalo vymaže vybranú udalosť z vášho Google Kalendára.',
      details: [ev.summary || '(Bez názvu)'],
      confirmLabel: 'Odstrániť udalosť',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteCalendarEvent(token, ev.id);
          setEvents((prev) => prev.filter((item) => item.id !== ev.id));
          showToast('Udalosť bola odstránená z kalendára.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa odstrániť udalosť.');
        }
      },
    });
  };

  // --- Confirmed Google Sheets Mutations ---

  const requestSaveShiftConfig = (nextConfig: ShiftConfig) => {
    if (!token || !spreadsheetId) return;
    setConfirmRequest({
      title: 'Uložiť nové časy zmien do Google Sheets?',
      description: 'Aktualizuje definície pre dennú a nočnú zmenu v hárku Nastavenia.',
      details: [
        `${nextConfig.day.label}: ${nextConfig.day.startTime} – ${nextConfig.day.endTime}`,
        `${nextConfig.night.label}: ${nextConfig.night.startTime} – ${nextConfig.night.endTime} (+1d)`,
      ],
      confirmLabel: 'Uložiť nastavenia',
      onConfirm: async () => {
        try {
          await saveShiftConfigToSheet(token, spreadsheetId, nextConfig);
          setShiftConfig(nextConfig);
          showToast('Definície zmien boli uložené do Google Sheets.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa uložiť nastavenia zmien.');
        }
      },
    });
  };

  const requestAddReminder = (title: string, dueDate: string) => {
    if (!token || !spreadsheetId) return;
    const newItem: ReminderItem = {
      id: generateId('rem'),
      title,
      dueDate,
      done: false,
      createdAt: new Date().toISOString(),
    };
    const nextList = [newItem, ...reminders];
    setConfirmRequest({
      title: 'Uložiť pripomienku do Google Sheets?',
      description: 'Pridá nový riadok do hárku Pripomienky vo vašej tabuľke.',
      details: [dueDate ? `${title} (${formatDisplayDate(dueDate)})` : title],
      confirmLabel: 'Uložiť pripomienku',
      onConfirm: async () => {
        try {
          await saveRemindersToSheet(token, spreadsheetId, nextList);
          setReminders(nextList);
          showToast('Pripomienka uložená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa uložiť pripomienku.');
        }
      },
    });
  };

  const requestToggleReminder = (id: string) => {
    if (!token || !spreadsheetId) return;
    const target = reminders.find((r) => r.id === id);
    if (!target) return;
    const nextDone = !target.done;
    const nextList = reminders.map((r) =>
      r.id === id ? { ...r, done: nextDone } : r
    );
    setConfirmRequest({
      title: nextDone ? 'Označiť pripomienku ako hotovú?' : 'Obnoviť pripomienku?',
      description: 'Aktualizuje stav pripomienky v Google Sheets.',
      details: [target.title],
      confirmLabel: nextDone ? 'Označiť hotové' : 'Obnoviť',
      onConfirm: async () => {
        try {
          await saveRemindersToSheet(token, spreadsheetId, nextList);
          setReminders(nextList);
          showToast(nextDone ? 'Pripomienka označená ako hotová.' : 'Pripomienka obnovená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa aktualizovať pripomienku.');
        }
      },
    });
  };

  const requestDeleteReminder = (id: string) => {
    if (!token || !spreadsheetId) return;
    const target = reminders.find((r) => r.id === id);
    if (!target) return;
    const nextList = reminders.filter((r) => r.id !== id);
    setConfirmRequest({
      title: 'Odstrániť pripomienku z Google Sheets?',
      description: 'Táto pripomienka bude natrvalo odstránená z tabuľky.',
      details: [target.title],
      confirmLabel: 'Odstrániť',
      destructive: true,
      onConfirm: async () => {
        try {
          await saveRemindersToSheet(token, spreadsheetId, nextList);
          setReminders(nextList);
          showToast('Pripomienka odstránená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa odstrániť pripomienku.');
        }
      },
    });
  };

  const requestAddNote = (content: string) => {
    if (!token || !spreadsheetId) return;
    const newNote: NoteItem = {
      id: generateId('note'),
      content,
      pinned: false,
      updatedAt: new Date().toISOString(),
    };
    const nextList = [newNote, ...notes];
    setConfirmRequest({
      title: 'Uložiť rýchlu poznámku do Google Sheets?',
      description: 'Pridá poznámku do hárku Poznamky vo vašej tabuľke.',
      details: [content],
      confirmLabel: 'Uložiť poznámku',
      onConfirm: async () => {
        try {
          await saveNotesToSheet(token, spreadsheetId, nextList);
          setNotes(nextList);
          showToast('Poznámka uložená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa uložiť poznámku.');
        }
      },
    });
  };

  const requestTogglePinNote = (id: string) => {
    if (!token || !spreadsheetId) return;
    const target = notes.find((n) => n.id === id);
    if (!target) return;
    const nextPinned = !target.pinned;
    const nextList = notes.map((n) =>
      n.id === id ? { ...n, pinned: nextPinned } : n
    );
    setConfirmRequest({
      title: nextPinned ? 'Pripnúť poznámku navrch?' : 'Odopnúť poznámku?',
      description: 'Aktualizuje stav poznámky v Google Sheets.',
      details: [target.content],
      confirmLabel: nextPinned ? 'Pripnúť' : 'Odopnúť',
      onConfirm: async () => {
        try {
          await saveNotesToSheet(token, spreadsheetId, nextList);
          setNotes(nextList);
          showToast(nextPinned ? 'Poznámka pripnutá.' : 'Poznámka odopnutá.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa aktualizovať poznámku.');
        }
      },
    });
  };

  const requestDeleteNote = (id: string) => {
    if (!token || !spreadsheetId) return;
    const target = notes.find((n) => n.id === id);
    if (!target) return;
    const nextList = notes.filter((n) => n.id !== id);
    setConfirmRequest({
      title: 'Odstrániť poznámku z Google Sheets?',
      description: 'Poznámka bude natrvalo odstránená z tabuľky.',
      details: [target.content],
      confirmLabel: 'Odstrániť',
      destructive: true,
      onConfirm: async () => {
        try {
          await saveNotesToSheet(token, spreadsheetId, nextList);
          setNotes(nextList);
          showToast('Poznámka odstránená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa odstrániť poznámku.');
        }
      },
    });
  };

  const requestAddGeofence = (zoneData: Omit<GeofenceZone, 'id'>) => {
    if (!token || !spreadsheetId) return;
    const newZone: GeofenceZone = {
      ...zoneData,
      id: generateId('geo'),
    };
    const nextList = [newZone, ...geofences];
    setConfirmRequest({
      title: 'Uložiť geo-zónu do Google Sheets?',
      description: 'Pridá novú geo-fencing zónu do hárku GeoZony.',
      details: [
        `${newZone.name} (polomer ${newZone.radiusMeters} m)`,
        `Pripomienka: ${newZone.reminderText}`,
      ],
      confirmLabel: 'Uložiť geo-zónu',
      onConfirm: async () => {
        try {
          await saveGeofencesToSheet(token, spreadsheetId, nextList);
          setGeofences(nextList);
          showToast(`Geo-zóna „${newZone.name}“ bola uložená.`);
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa uložiť geo-zónu.');
        }
      },
    });
  };

  const requestToggleGeofenceActive = (id: string) => {
    if (!token || !spreadsheetId) return;
    const target = geofences.find((g) => g.id === id);
    if (!target) return;
    const nextActive = !target.active;
    const nextList = geofences.map((g) =>
      g.id === id ? { ...g, active: nextActive } : g
    );
    setConfirmRequest({
      title: nextActive ? `Aktivovať zónu „${target.name}“?` : `Pozastaviť zónu „${target.name}“?`,
      description: 'Aktualizuje stav geo-zóny v Google Sheets.',
      confirmLabel: nextActive ? 'Aktivovať' : 'Pozastaviť',
      onConfirm: async () => {
        try {
          await saveGeofencesToSheet(token, spreadsheetId, nextList);
          setGeofences(nextList);
          showToast(nextActive ? 'Geo-zóna aktivovaná.' : 'Geo-zóna pozastavená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa aktualizovať geo-zónu.');
        }
      },
    });
  };

  const requestDeleteGeofence = (id: string) => {
    if (!token || !spreadsheetId) return;
    const target = geofences.find((g) => g.id === id);
    if (!target) return;
    const nextList = geofences.filter((g) => g.id !== id);
    setConfirmRequest({
      title: `Odstrániť geo-zónu „${target.name}“?`,
      description: 'Zóna bude natrvalo odstránená z tabuľky Google Sheets.',
      details: [target.reminderText],
      confirmLabel: 'Odstrániť zónu',
      destructive: true,
      onConfirm: async () => {
        try {
          await saveGeofencesToSheet(token, spreadsheetId, nextList);
          setGeofences(nextList);
          showToast('Geo-zóna odstránená.');
        } catch (err) {
          handleApiError(err, 'Nepodarilo sa odstrániť geo-zónu.');
        }
      },
    });
  };

  const handleSwitchSpreadsheet = (newId: string) => {
    if (!token) return;
    setConfirmRequest({
      title: 'Prepojiť inú Google Sheets tabuľku?',
      description:
        'Aplikácia načíta dáta z tejto tabuľky a v prípade potreby vytvorí hárky Pripomienky, Poznamky, GeoZony a Nastavenia.',
      details: [`Spreadsheet ID: ${newId}`],
      confirmLabel: 'Prepojiť tabuľku',
      onConfirm: async () => {
        await loadSheetsDatabase(token, newId);
        showToast('Tabuľka bola úspešne prepojená.');
      },
    });
  };

  // --- Quota Banner (always rendered at top level so child unmount never erases it) ---
  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  // Loading auth gate
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        {quotaBanner}
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-blue-700" />
            <span>Kontrolujem prihlásenie…</span>
          </div>
        </div>
      </div>
    );
  }

  // Signed-out landing gate
  if (needsAuth) {
    return (
      <>
        {quotaBanner}
        <SignedOutLanding
          onSignIn={handleLogin}
          isSigningIn={isLoggingIn}
          notice={authNotice}
        />
      </>
    );
  }

  const activeNavLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Prehľad';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {quotaBanner}

      {/* Active Geofence arrival banner */}
      {activeGeoAlert && (
        <div
          role="alert"
          className="sticky top-0 z-40 border-b border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-950"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BellRing className="h-5 w-5 shrink-0 text-emerald-700" />
              <div className="text-sm">
                <strong className="font-semibold">
                  Príchod do zóny {activeGeoAlert.name}:
                </strong>{' '}
                <span>{activeGeoAlert.reminderText}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveGeoAlert(null)}
              aria-label="Zavrieť geo-pripomienku"
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar (248px) */}
        <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
          <div className="flex h-16 items-center px-6 border-b border-slate-100">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Denník &amp; Zmeny
            </span>
          </div>

          <nav className="flex-1 space-y-1 p-3" aria-label="Hlavná navigácia">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-blue-700' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-100 p-4">
            <div className="truncate text-xs font-semibold text-slate-800">
              {user?.displayName || 'Google účet'}
            </div>
            <div className="truncate text-xs text-slate-500">
              {user?.email || ''}
            </div>
          </div>
        </aside>

        {/* Main Workspace Area */}
        <div className="flex flex-1 flex-col min-w-0">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-display text-base font-bold text-slate-900 lg:hidden whitespace-nowrap">
                Denník &amp; Zmeny
              </span>
              <span className="hidden lg:inline text-sm text-slate-400">
                Dashboard
              </span>
              <span className="hidden lg:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                {activeNavLabel}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 sm:px-4 sm:text-sm"
              >
                <Mic className="h-4 w-4" />
                <span>Nadiktovať</span>
              </button>
            </div>
          </header>

          {/* Mobile compact tab strip */}
          <nav
            className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden"
            aria-label="Mobilná navigácia"
          >
            {NAV_ITEMS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === id
                    ? 'bg-blue-50 font-semibold text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Main Content Viewport */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {dbError && (
              <div
                role="alert"
                className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <span>{dbError}</span>
                <button
                  type="button"
                  onClick={() => token && void loadSheetsDatabase(token)}
                  className="whitespace-nowrap font-semibold underline"
                >
                  Skúsiť znova
                </button>
              </div>
            )}

            {isLoadingDb && !spreadsheetId ? (
              <div className="space-y-4">
                <div className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="h-80 animate-pulse rounded-xl bg-slate-200/70 lg:col-span-7" />
                  <div className="h-80 animate-pulse rounded-xl bg-slate-200/70 lg:col-span-5" />
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'overview' && (
                  <OverviewPanel
                    events={events}
                    isLoadingEvents={isLoadingEvents}
                    eventsError={eventsError}
                    reminders={reminders}
                    notes={notes}
                    geofences={geofences}
                    shiftConfig={shiftConfig}
                    isTrackingGps={isTrackingGps}
                    userPosition={userPosition}
                    onRefreshEvents={() => token && void loadCalendarEvents(token)}
                    onOpenVoiceModal={() => setVoiceModalOpen(true)}
                    onQuickAddShift={requestAddShift}
                    onDeleteEvent={requestDeleteEvent}
                    onAddReminder={requestAddReminder}
                    onToggleReminder={requestToggleReminder}
                    onAddNote={requestAddNote}
                    onNavigateTab={setActiveTab}
                  />
                )}

                {activeTab === 'shifts' && (
                  <ShiftPlanner
                    events={events}
                    shiftConfig={shiftConfig}
                    onSaveShiftConfig={requestSaveShiftConfig}
                    onBulkCreateShifts={requestBulkCreateShifts}
                  />
                )}

                {activeTab === 'notes' && (
                  <NotesAndRemindersPanel
                    reminders={reminders}
                    notes={notes}
                    onAddReminder={requestAddReminder}
                    onToggleReminder={requestToggleReminder}
                    onDeleteReminder={requestDeleteReminder}
                    onAddNote={requestAddNote}
                    onTogglePinNote={requestTogglePinNote}
                    onDeleteNote={requestDeleteNote}
                  />
                )}

                {activeTab === 'geofence' && (
                  <GeofencePanel
                    geofences={geofences}
                    isTrackingGps={isTrackingGps}
                    gpsError={gpsError}
                    userPosition={userPosition}
                    notificationsEnabled={notificationsEnabled}
                    onToggleGps={handleToggleGps}
                    onRequestNotifications={() => void handleRequestNotifications()}
                    onAddGeofence={requestAddGeofence}
                    onToggleGeofenceActive={requestToggleGeofenceActive}
                    onDeleteGeofence={requestDeleteGeofence}
                    onSimulateArrival={(zone) => triggerGeofenceAlert(zone)}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsPanel
                    user={user}
                    spreadsheetId={spreadsheetId}
                    spreadsheetUrl={spreadsheetUrl}
                    onSwitchSpreadsheet={handleSwitchSpreadsheet}
                    onReloadDatabase={() => token && void loadSheetsDatabase(token)}
                    onLogout={() => void handleLogout()}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Voice Dictation & Quick Add Modal */}
      <VoiceDictationModal
        open={voiceModalOpen}
        shiftConfig={shiftConfig}
        onClose={() => setVoiceModalOpen(false)}
        onSubmitShift={requestAddShift}
        onSubmitEvent={requestAddEvent}
        onSubmitReminder={requestAddReminder}
        onSubmitNote={requestAddNote}
      />

      {/* Mandatory Confirmation Dialog for all Workspace mutations */}
      <ConfirmDialog
        request={confirmRequest}
        onClose={() => setConfirmRequest(null)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-md rounded-lg border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.kind === 'err'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-slate-200 bg-slate-900 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
