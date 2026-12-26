import { useState } from 'react';
import { ExternalLink, FileSpreadsheet, LogOut, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';
import { extractSpreadsheetId } from '../services/googleSheets';

interface SettingsPanelProps {
  user: User | null;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  onSwitchSpreadsheet: (id: string) => void;
  onReloadDatabase: () => void;
  onLogout: () => void;
}

export function SettingsPanel({
  user,
  spreadsheetId,
  spreadsheetUrl,
  onSwitchSpreadsheet,
  onReloadDatabase,
  onLogout,
}: SettingsPanelProps) {
  const [customSheetInput, setCustomSheetInput] = useState('');

  const handleConnectSheet = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedId = extractSpreadsheetId(customSheetInput);
    if (!parsedId) return;
    onSwitchSpreadsheet(parsedId);
    setCustomSheetInput('');
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Connected Google Account */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Google účet</h2>
            <p className="mt-1 text-sm text-slate-600">
              Prihlásený ako{' '}
              <strong className="font-semibold text-slate-900">
                {user?.displayName || user?.email || 'Používateľ'}
              </strong>
              {user?.email ? ` (${user.email})` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-red-50 hover:border-red-200 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
            <span>Odhlásiť sa</span>
          </button>
        </div>
      </section>

      {/* Google Sheets Database */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Databáza v Google Sheets
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Všetky pripomienky, rýchle poznámky, definície zmien a geo-fencing zóny sú uložené vo vašej vlastnej tabuľke.
              </p>
              {spreadsheetId && (
                <p className="mt-2 font-mono text-xs text-slate-500 break-all">
                  ID tabuľky: {spreadsheetId}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReloadDatabase}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Znovu načítať</span>
            </button>
            {spreadsheetUrl && (
              <a
                href={spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Otvoriť v Google Sheets</span>
              </a>
            )}
          </div>
        </div>

        <form onSubmit={handleConnectSheet} className="mt-5 border-t border-slate-100 pt-4">
          <label className="block text-xs font-medium text-slate-600">
            Pripojiť inú existujúcu Google Sheets tabuľku (vložte URL alebo ID)
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={customSheetInput}
              onChange={(e) => setCustomSheetInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!customSheetInput.trim()}
              className="h-10 whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500"
            >
              Prepojiť tabuľku
            </button>
          </div>
        </form>
      </section>

      {/* Hosting & Privacy Note */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          GitHub Pages &amp; súkromie
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Aplikácia je navrhnutá ako čistá statická webová aplikácia (bez vlastného backend servera) s relatívnymi cestami pre jednoduché hostovanie na GitHub Pages. Pri nasadení na vlastnú doménu stačí pridať URL GitHub Pages do autorizovaných pôvodov vo vašom Google Cloud / Firebase projekte.
        </p>
      </section>
    </div>
  );
}
