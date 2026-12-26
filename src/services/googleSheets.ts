import {
  DEFAULT_SHIFT_CONFIG,
  type DashboardDatabase,
  type GeofenceZone,
  type NoteItem,
  type ReminderItem,
  type ShiftConfig,
} from '../types';
import { AuthExpiredError } from './googleCalendar';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DB_SPREADSHEET_TITLE = 'DennikZmeny_DB';
const STORED_SHEET_KEY = 'dennik_zmeny_spreadsheet_id';

const TABS = {
  reminders: 'Pripomienky',
  notes: 'Poznamky',
  geofences: 'GeoZony',
  settings: 'Nastavenia',
} as const;

async function handleApiResponse<T>(res: Response, context: string): Promise<T> {
  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const detail = errBody?.error?.message || `HTTP ${res.status}`;
    throw new Error(`${context}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

export function getSavedSpreadsheetId(): string | null {
  try {
    return localStorage.getItem(STORED_SHEET_KEY);
  } catch {
    return null;
  }
}

export function saveSpreadsheetId(id: string | null) {
  try {
    if (id) {
      localStorage.setItem(STORED_SHEET_KEY, id);
    } else {
      localStorage.removeItem(STORED_SHEET_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function findExistingDatabaseSpreadsheet(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name='${DB_SPREADSHEET_TITLE}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`
  );
  const res = await fetch(`${DRIVE_API}?q=${q}&fields=files(id,name)&pageSize=5`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleApiResponse<{ files?: { id: string; name: string }[] }>(
    res,
    'Vyhľadávanie databázovej tabuľky'
  );
  return data.files?.[0]?.id ?? null;
}

async function createDatabaseSpreadsheet(accessToken: string): Promise<string> {
  const res = await fetch(SHEETS_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: DB_SPREADSHEET_TITLE,
        locale: 'sk_SK',
      },
      sheets: [
        { properties: { title: TABS.reminders } },
        { properties: { title: TABS.notes } },
        { properties: { title: TABS.geofences } },
        { properties: { title: TABS.settings } },
      ],
    }),
  });

  const created = await handleApiResponse<{ spreadsheetId: string }>(
    res,
    'Vytvorenie Google Sheets databázy'
  );
  const spreadsheetId = created.spreadsheetId;

  // Write initial headers + default shift settings
  await batchWriteValues(accessToken, spreadsheetId, [
    {
      range: `${TABS.reminders}!A1:E1`,
      values: [['id', 'title', 'dueDate', 'done', 'createdAt']],
    },
    {
      range: `${TABS.notes}!A1:D1`,
      values: [['id', 'content', 'pinned', 'updatedAt']],
    },
    {
      range: `${TABS.geofences}!A1:I1`,
      values: [['id', 'name', 'reminderText', 'lat', 'lng', 'radiusMeters', 'placeId', 'active', 'lastTriggeredAt']],
    },
    {
      range: `${TABS.settings}!A1:B2`,
      values: [
        ['key', 'value'],
        ['shiftConfig', JSON.stringify(DEFAULT_SHIFT_CONFIG)],
      ],
    },
  ]);

  return spreadsheetId;
}

async function ensureRequiredTabs(accessToken: string, spreadsheetId: string): Promise<void> {
  const metaRes = await fetch(
    `${SHEETS_API}/${spreadsheetId}?fields=sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const meta = await handleApiResponse<{
    sheets?: { properties?: { title?: string } }[];
  }>(metaRes, 'Načítanie štruktúry Google Sheets');

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );

  const missingTabs = Object.values(TABS).filter((tab) => !existingTitles.has(tab));
  if (missingTabs.length > 0) {
    const batchRes = await fetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: missingTabs.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    });
    await handleApiResponse(batchRes, 'Pridanie chýbajúcich hárkov do Google Sheets');

    const headerUpdates: { range: string; values: string[][] }[] = [];
    if (missingTabs.includes(TABS.reminders)) {
      headerUpdates.push({
        range: `${TABS.reminders}!A1:E1`,
        values: [['id', 'title', 'dueDate', 'done', 'createdAt']],
      });
    }
    if (missingTabs.includes(TABS.notes)) {
      headerUpdates.push({
        range: `${TABS.notes}!A1:D1`,
        values: [['id', 'content', 'pinned', 'updatedAt']],
      });
    }
    if (missingTabs.includes(TABS.geofences)) {
      headerUpdates.push({
        range: `${TABS.geofences}!A1:I1`,
        values: [['id', 'name', 'reminderText', 'lat', 'lng', 'radiusMeters', 'placeId', 'active', 'lastTriggeredAt']],
      });
    }
    if (missingTabs.includes(TABS.settings)) {
      headerUpdates.push({
        range: `${TABS.settings}!A1:B2`,
        values: [
          ['key', 'value'],
          ['shiftConfig', JSON.stringify(DEFAULT_SHIFT_CONFIG)],
        ],
      });
    }
    if (headerUpdates.length > 0) {
      await batchWriteValues(accessToken, spreadsheetId, headerUpdates);
    }
  }
}

async function batchWriteValues(
  accessToken: string,
  spreadsheetId: string,
  data: { range: string; values: string[][] }[]
): Promise<void> {
  const res = await fetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data,
    }),
  });
  await handleApiResponse(res, 'Zápis do Google Sheets');
}

async function replaceSheetRows(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  rows: string[][]
): Promise<void> {
  const clearRes = await fetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${tabName}!A:Z`)}:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  await handleApiResponse(clearRes, `Aktualizácia hárku ${tabName}`);

  const updateRes = await fetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${tabName}!A1`)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: rows,
      }),
    }
  );
  await handleApiResponse(updateRes, `Uloženie hárku ${tabName}`);
}

export async function initializeAndLoadDatabase(
  accessToken: string,
  preferredSpreadsheetId?: string
): Promise<DashboardDatabase> {
  let spreadsheetId = preferredSpreadsheetId || getSavedSpreadsheetId();

  if (spreadsheetId) {
    try {
      await ensureRequiredTabs(accessToken, spreadsheetId);
    } catch (err) {
      if (err instanceof AuthExpiredError) throw err;
      if (preferredSpreadsheetId) {
        throw err;
      }
      // Saved sheet may have been deleted; locate or recreate
      spreadsheetId = null;
    }
  }

  if (!spreadsheetId) {
    spreadsheetId = await findExistingDatabaseSpreadsheet(accessToken);
    if (spreadsheetId) {
      await ensureRequiredTabs(accessToken, spreadsheetId);
    } else {
      spreadsheetId = await createDatabaseSpreadsheet(accessToken);
    }
  }

  saveSpreadsheetId(spreadsheetId);
  return loadDatabaseContents(accessToken, spreadsheetId);
}

export async function loadDatabaseContents(
  accessToken: string,
  spreadsheetId: string
): Promise<DashboardDatabase> {
  const ranges = [
    `${TABS.reminders}!A2:E500`,
    `${TABS.notes}!A2:D500`,
    `${TABS.geofences}!A2:I200`,
    `${TABS.settings}!A2:B50`,
  ];
  const params = new URLSearchParams();
  ranges.forEach((r) => params.append('ranges', r));

  const res = await fetch(`${SHEETS_API}/${spreadsheetId}/values:batchGet?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleApiResponse<{
    valueRanges?: { values?: string[][] }[];
  }>(res, 'Načítanie dát z Google Sheets');

  const vr = data.valueRanges ?? [];

  const reminders: ReminderItem[] = (vr[0]?.values ?? [])
    .filter((row) => row[0] && row[1])
    .map((row) => ({
      id: row[0],
      title: row[1],
      dueDate: row[2] || '',
      done: row[3] === 'true',
      createdAt: row[4] || new Date().toISOString(),
    }));

  const notes: NoteItem[] = (vr[1]?.values ?? [])
    .filter((row) => row[0] && row[1])
    .map((row) => ({
      id: row[0],
      content: row[1],
      pinned: row[2] === 'true',
      updatedAt: row[3] || new Date().toISOString(),
    }));

  const geofences: GeofenceZone[] = (vr[2]?.values ?? [])
    .filter((row) => row[0] && row[1] && row[3] && row[4])
    .map((row) => ({
      id: row[0],
      name: row[1],
      reminderText: row[2] || '',
      lat: Number(row[3]),
      lng: Number(row[4]),
      radiusMeters: Number(row[5]) || 200,
      placeId: row[6] || undefined,
      active: row[7] !== 'false',
      lastTriggeredAt: row[8] || undefined,
    }))
    .filter((g) => Number.isFinite(g.lat) && Number.isFinite(g.lng));

  let shiftConfig: ShiftConfig = DEFAULT_SHIFT_CONFIG;
  const settingsRows = vr[3]?.values ?? [];
  const shiftRow = settingsRows.find((r) => r[0] === 'shiftConfig');
  if (shiftRow?.[1]) {
    try {
      const parsed = JSON.parse(shiftRow[1]) as Partial<ShiftConfig>;
      shiftConfig = {
        day: { ...DEFAULT_SHIFT_CONFIG.day, ...parsed.day, type: 'day' },
        night: { ...DEFAULT_SHIFT_CONFIG.night, ...parsed.night, type: 'night' },
      };
    } catch {
      shiftConfig = DEFAULT_SHIFT_CONFIG;
    }
  }

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    reminders,
    notes,
    geofences,
    shiftConfig,
  };
}

export async function saveRemindersToSheet(
  accessToken: string,
  spreadsheetId: string,
  reminders: ReminderItem[]
): Promise<void> {
  const rows: string[][] = [
    ['id', 'title', 'dueDate', 'done', 'createdAt'],
    ...reminders.map((r) => [r.id, r.title, r.dueDate, String(r.done), r.createdAt]),
  ];
  await replaceSheetRows(accessToken, spreadsheetId, TABS.reminders, rows);
}

export async function saveNotesToSheet(
  accessToken: string,
  spreadsheetId: string,
  notes: NoteItem[]
): Promise<void> {
  const rows: string[][] = [
    ['id', 'content', 'pinned', 'updatedAt'],
    ...notes.map((n) => [n.id, n.content, String(n.pinned), n.updatedAt]),
  ];
  await replaceSheetRows(accessToken, spreadsheetId, TABS.notes, rows);
}

export async function saveGeofencesToSheet(
  accessToken: string,
  spreadsheetId: string,
  geofences: GeofenceZone[]
): Promise<void> {
  const rows: string[][] = [
    ['id', 'name', 'reminderText', 'lat', 'lng', 'radiusMeters', 'placeId', 'active', 'lastTriggeredAt'],
    ...geofences.map((g) => [
      g.id,
      g.name,
      g.reminderText,
      String(g.lat),
      String(g.lng),
      String(g.radiusMeters),
      g.placeId || '',
      String(g.active),
      g.lastTriggeredAt || '',
    ]),
  ];
  await replaceSheetRows(accessToken, spreadsheetId, TABS.geofences, rows);
}

export async function saveShiftConfigToSheet(
  accessToken: string,
  spreadsheetId: string,
  shiftConfig: ShiftConfig
): Promise<void> {
  const rows: string[][] = [
    ['key', 'value'],
    ['shiftConfig', JSON.stringify(shiftConfig)],
  ];
  await replaceSheetRows(accessToken, spreadsheetId, TABS.settings, rows);
}
