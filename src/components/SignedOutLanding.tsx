import type { User } from 'firebase/auth';
import { Calendar, FileSpreadsheet, LogOut, MapPin, Mic } from 'lucide-react';

interface SignedOutLandingProps {
  rememberedUser: User | null;
  onSignIn: (options?: { loginHint?: string; forceAccountSelect?: boolean }) => void;
  onSignOutCompletely?: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      style={{ display: 'block' }}
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export function SignedOutLanding({
  rememberedUser,
  onSignIn,
  onSignOutCompletely,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  // Fast 1-click reconnect view when Firebase Auth already remembers the user
  if (rememberedUser) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              Denník &amp; Zmeny
            </span>
            <span className="hidden sm:inline text-sm text-slate-500 whitespace-nowrap shrink-0">
              {rememberedUser.email}
            </span>
            {onSignOutCompletely && (
              <button
                type="button"
                onClick={onSignOutCompletely}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Odhlásiť sa</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-6 py-12">
          <div className="w-full rounded-xl border border-slate-200 bg-white p-7">
            <p className="text-xs font-medium text-blue-700">
              Účet je zapamätaný
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Vitajte späť{rememberedUser.displayName ? `, ${rememberedUser.displayName.split(' ')[0]}` : ''}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Váš účet <strong className="font-semibold text-slate-900">{rememberedUser.email}</strong> je stále prihlásený. Pre bezpečnosť sa prístup k Google Kalendáru a Google Sheets po obnovení stránky obnovuje jedným kliknutím bez ukladania tokenov do prehliadača.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() =>
                  onSignIn({
                    loginHint: rememberedUser.email || undefined,
                    forceAccountSelect: false,
                  })
                }
                disabled={isSigningIn}
                className="gsi-material-button w-full"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <GoogleLogoSvg />
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn
                      ? 'Obnovujem spojenie…'
                      : `Pokračovať ako ${rememberedUser.displayName || rememberedUser.email}`}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSignIn({ forceAccountSelect: true })}
                disabled={isSigningIn}
                className="w-full whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                Prihlásiť sa iným Google účtom
              </button>
            </div>

            {notice && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {notice}
              </p>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Denník &amp; Zmeny
          </span>
          <span className="hidden sm:inline text-sm text-slate-500 whitespace-nowrap shrink-0">
            Google Kalendár · Google Sheets · Geo-fencing
          </span>
          <button
            type="button"
            onClick={() => onSignIn({ forceAccountSelect: true })}
            disabled={isSigningIn}
            className="whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
          >
            {isSigningIn ? 'Pripájam…' : 'Prihlásiť sa'}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-14">
        <div className="grid w-full grid-cols-1 items-stretch gap-12 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-sm font-medium text-blue-700">
              Osobný prehľad bez zbytočností
            </p>
            <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl [text-wrap:balance]">
              Kalendár, zmeny, poznámky a pripomienky na jednom mieste.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Pripojte svoj Google účet a získajte živý prehľad nadchádzajúcich udalostí z Google Kalendára, rýchle hromadné plánovanie denných a nočných zmien, hlasové diktovanie udalostí a vlastnú tabuľku v Google Sheets pre poznámky a geo-fencing pripomienky.
            </p>

            <div className="mt-8 flex flex-col items-start gap-4">
              <button
                type="button"
                onClick={() => onSignIn({ forceAccountSelect: true })}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <GoogleLogoSvg />
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Prihlasujem…' : 'Prihlásiť sa cez Google'}
                  </span>
                </div>
              </button>

              {notice && (
                <p
                  role="alert"
                  className="max-w-md rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                >
                  {notice}
                </p>
              )}

              <p className="text-xs text-slate-500">
                Aplikácia pristupuje iba k vášmu Google Kalendáru a vlastnej tabuľke v Google Sheets. Žiadne dáta sa neodosielajú na tretie servery.
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-7 lg:col-span-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Čo pripojenie odomkne
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Všetko beží priamo vo vašom prehliadači s vašimi Google službami.
              </p>
            </div>

            <div className="mt-6 divide-y divide-slate-100">
              <div className="flex items-start gap-3.5 py-4 first:pt-0">
                <Calendar className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Google Kalendár &amp; Plánovač zmien
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Zobrazujte nadchádzajúce udalosti a hromadne zapisujte denné a nočné zmeny podľa vlastných časov.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 py-4">
                <Mic className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Hlasové diktovanie v slovenčine
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Stačí povedať „na zajtra mám nočnú“ alebo „v piatok o 15:00 zubár“ a udalosť sa pripraví na zápis.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 py-4">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Google Sheets ako osobná databáza
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Pripomienky, rýchle poznámky, nastavenia zmien aj geo-zóny sa automaticky ukladajú do vášho Google Sheetu.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 py-4 last:pb-0">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Geo-fencing pripomienky na mape
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Nastavte si miesta ako Hornbach či Domov a dostanete upozornenie hneď po príchode do zóny.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
