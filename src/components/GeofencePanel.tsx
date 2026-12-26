import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  BellRing,
  Crosshair,
  MapPin,
  Navigation,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { GeofenceZone } from '../types';
import {
  isMapsQuotaError,
  useAutocompleteSuggestions,
} from '../hooks/useAutocompleteSuggestions';
import { formatDistance, haversineDistanceMeters } from '../utils/slovakVoiceParser';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: 48.1486, lng: 17.1077 }; // Bratislava fallback center for map viewport

interface GeofenceCircleProps {
  center: { lat: number; lng: number };
  radius: number;
  active: boolean;
  isDraft?: boolean;
}

function GeofenceCircleOverlay({
  center,
  radius,
  active,
  isDraft,
}: GeofenceCircleProps) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map) return;

    const circle = new google.maps.Circle({
      map,
      center,
      radius,
      strokeColor: isDraft ? '#1d4ed8' : active ? '#15803d' : '#94a3b8',
      strokeOpacity: 0.85,
      strokeWeight: 2,
      fillColor: isDraft ? '#3b82f6' : active ? '#22c55e' : '#cbd5e1',
      fillOpacity: isDraft ? 0.2 : 0.14,
      clickable: false,
    });
    circleRef.current = circle;

    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, center.lat, center.lng, radius, active, isDraft]);

  return null;
}

interface PlaceSearchInputProps {
  onSelectPlace: (result: {
    name: string;
    lat: number;
    lng: number;
    placeId?: string;
  }) => void;
}

function PlaceSearchInput({ onSelectPlace }: PlaceSearchInputProps) {
  const placesLib = useMapsLibrary('places');
  const map = useMap();
  const [query, setQuery] = useState('');
  const { suggestions, isLoading, error, retry, resetSession } =
    useAutocompleteSuggestions(query, 'sk', 'SK');
  const [fetchErr, setFetchErr] = useState<string | null>(null);

  const handleSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      setFetchErr(null);

      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });

        const loc = place.location;
        if (!loc) {
          setFetchErr('Pre toto miesto sa nepodarilo načítať súradnice.');
          return;
        }

        const lat = loc.lat();
        const lng = loc.lng();
        const name = place.displayName || suggestion.placePrediction.text.text;

        if (map) {
          if (place.viewport) {
            map.fitBounds(place.viewport);
          } else {
            map.panTo({ lat, lng });
            map.setZoom(16);
          }
        }

        onSelectPlace({
          name,
          lat,
          lng,
          placeId: place.id || suggestion.placePrediction.placeId,
        });
        setQuery(name);
        resetSession();
      } catch (err: unknown) {
        if (isMapsQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setFetchErr('Nepodarilo sa načítať detaily miesta. Skúste vybrať bod kliknutím na mapu.');
        console.error('Place detail fetch failed:', err);
      }
    },
    [placesLib, map, onSelectPlace, resetSession]
  );

  return (
    <div className="relative">
      <label className="block text-xs font-medium text-slate-600">
        Vyhľadať miesto (napr. Hornbach, obchod, adresa)
      </label>
      <div className="relative mt-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setFetchErr(null);
          }}
          placeholder="Zadajte názov miesta alebo kliknite do mapy…"
          className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
        />
      </div>

      {isLoading && (
        <p className="mt-1 text-xs text-slate-500">Vyhľadávam miesta…</p>
      )}

      {(error || fetchErr) && (
        <div role="alert" className="mt-1.5 flex items-center gap-2 text-xs text-red-700">
          <span>{fetchErr || 'Vyhľadávanie miest zlyhalo.'}</span>
          {error && (
            <button type="button" onClick={retry} className="font-semibold underline">
              Skúsiť znova
            </button>
          )}
        </div>
      )}

      {suggestions.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {suggestions.map((suggestion) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelect(suggestion)}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm text-slate-800 transition-colors hover:bg-slate-50"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span className="line-clamp-2">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface MapPannerProps {
  target: { lat: number; lng: number } | null;
}

function MapPanner({ target }: MapPannerProps) {
  const map = useMap();
  useEffect(() => {
    if (!map || !target) return;
    map.panTo(target);
    map.setZoom(15);
  }, [map, target?.lat, target?.lng]);
  return null;
}

interface GeofencePanelProps {
  geofences: GeofenceZone[];
  isTrackingGps: boolean;
  gpsError: string | null;
  userPosition: { lat: number; lng: number; accuracy?: number } | null;
  notificationsEnabled: boolean;
  onToggleGps: () => void;
  onRequestNotifications: () => void;
  onAddGeofence: (zone: Omit<GeofenceZone, 'id'>) => void;
  onToggleGeofenceActive: (id: string) => void;
  onDeleteGeofence: (id: string) => void;
  onSimulateArrival: (zone: GeofenceZone) => void;
}

export function GeofencePanel({
  geofences,
  isTrackingGps,
  gpsError,
  userPosition,
  notificationsEnabled,
  onToggleGps,
  onRequestNotifications,
  onAddGeofence,
  onToggleGeofenceActive,
  onDeleteGeofence,
  onSimulateArrival,
}: GeofencePanelProps) {
  const [draftName, setDraftName] = useState('');
  const [draftReminder, setDraftReminder] = useState('');
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [draftPlaceId, setDraftPlaceId] = useState<string | undefined>(undefined);
  const [draftRadius, setDraftRadius] = useState(250);
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingCurrent, setLocatingCurrent] = useState(false);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) return;
    setLocatingCurrent(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setDraftCoords(coords);
        setDraftPlaceId(undefined);
        setPanTarget(coords);
        if (!draftName.trim()) {
          setDraftName('Domov');
        }
        setLocatingCurrent(false);
      },
      () => {
        setLocatingCurrent(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim() || !draftReminder.trim() || !draftCoords) return;
    onAddGeofence({
      name: draftName.trim(),
      reminderText: draftReminder.trim(),
      lat: draftCoords.lat,
      lng: draftCoords.lng,
      radiusMeters: draftRadius,
      placeId: draftPlaceId,
      active: true,
    });
    setDraftName('');
    setDraftReminder('');
    setDraftCoords(null);
    setDraftPlaceId(undefined);
    setDraftRadius(250);
  };

  const mapContent = (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Interactive map & add geofence form */}
      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Pridať novú geo-zónu
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Vyhľadajte miesto (napr. Hornbach), kliknite priamo na mapu alebo použite aktuálnu GPS polohu (napr. Domov).
          </p>

          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            {MAPS_API_KEY && (
              <PlaceSearchInput
                onSelectPlace={({ name, lat, lng, placeId }) => {
                  setDraftName(name);
                  setDraftCoords({ lat, lng });
                  setDraftPlaceId(placeId);
                  setPanTarget({ lat, lng });
                }}
              />
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Názov miesta
                </label>
                <input
                  type="text"
                  required
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Napr. Hornbach, Domov"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Polomer zóny ({draftRadius} m)
                </label>
                <div className="mt-2 flex items-center gap-3">
                  <input
                    type="range"
                    min={50}
                    max={2000}
                    step={50}
                    value={draftRadius}
                    onChange={(e) => setDraftRadius(Number(e.target.value))}
                    className="w-full accent-blue-700"
                  />
                  <span className="w-16 text-right font-mono text-xs tabular-nums text-slate-700">
                    {draftRadius} m
                  </span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Čo pripomenúť pri príchode
              </label>
              <input
                type="text"
                required
                value={draftReminder}
                onChange={(e) => setDraftReminder(e.target.value)}
                placeholder="Napr. Kúpiť hmoždinky, maliarsku pásku a valček"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {/* Interactive Google Map */}
            <div className="overflow-hidden rounded-lg border border-slate-200">
              {MAPS_API_KEY ? (
                <div className="h-[340px] w-full">
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    defaultCenter={userPosition || DEFAULT_CENTER}
                    defaultZoom={13}
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    onClick={(ev) => {
                      const ll = ev.detail.latLng;
                      if (!ll) return;
                      setDraftCoords({ lat: ll.lat, lng: ll.lng });
                      setDraftPlaceId(undefined);
                    }}
                  >
                    <MapPanner target={panTarget} />

                    {userPosition && (
                      <AdvancedMarker position={userPosition} title="Vaša aktuálna poloha">
                        <div className="h-4 w-4 rounded-full border-2 border-white bg-blue-600 shadow-md" />
                      </AdvancedMarker>
                    )}

                    {draftCoords && (
                      <>
                        <AdvancedMarker
                          position={draftCoords}
                          title={draftName || 'Nová geo-zóna'}
                        >
                          <Pin background="#1d4ed8" glyphColor="#ffffff" borderColor="#1e3a8a" />
                        </AdvancedMarker>
                        <GeofenceCircleOverlay
                          center={draftCoords}
                          radius={draftRadius}
                          active
                          isDraft
                        />
                      </>
                    )}

                    {geofences.map((zone) => (
                      <div key={zone.id}>
                        <AdvancedMarker
                          position={{ lat: zone.lat, lng: zone.lng }}
                          title={`${zone.name}: ${zone.reminderText}`}
                        >
                          <Pin
                            background={zone.active ? '#15803d' : '#64748b'}
                            glyphColor="#ffffff"
                            borderColor={zone.active ? '#14532d' : '#475569'}
                          />
                        </AdvancedMarker>
                        <GeofenceCircleOverlay
                          center={{ lat: zone.lat, lng: zone.lng }}
                          radius={zone.radiusMeters}
                          active={zone.active}
                        />
                      </div>
                    ))}
                  </GoogleMap>
                </div>
              ) : (
                <div className="flex h-[220px] flex-col items-center justify-center bg-slate-50 p-6 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    Google Maps API kľúč nie je nakonfigurovaný.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Súradnice môžete nastaviť pomocou tlačidla „Použiť moju polohu“.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={locatingCurrent}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>{locatingCurrent ? 'Zisťujem polohu…' : 'Použiť moju polohu'}</span>
                </button>
                {draftCoords && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {draftCoords.lat.toFixed(5)}, {draftCoords.lng.toFixed(5)}
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={!draftCoords || !draftName.trim() || !draftReminder.trim()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
              >
                <Plus className="h-4 w-4" />
                <span>Uložiť geo-zónu</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Right: GPS consent controls & saved zones list */}
      <div className="space-y-4 lg:col-span-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Sledovanie polohy (Geo-fencing)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Sledovanie polohy funguje iba s vaším výslovným súhlasom a môžete ho kedykoľvek vypnúť. Poloha sa vyhodnocuje lokálne vo vašom prehliadači.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleGps}
              className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                isTrackingGps
                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Navigation className="h-4 w-4" />
              <span>{isTrackingGps ? 'GPS sledovanie zapnuté' : 'Zapnúť GPS sledovanie'}</span>
            </button>

            <button
              type="button"
              onClick={onRequestNotifications}
              disabled={notificationsEnabled}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:text-emerald-700"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>
                {notificationsEnabled ? 'Notifikácie povolené' : 'Povoliť notifikácie'}
              </span>
            </button>
          </div>

          {userPosition && (
            <p className="mt-3 font-mono text-xs tabular-nums text-slate-500">
              Aktuálna poloha: {userPosition.lat.toFixed(5)}, {userPosition.lng.toFixed(5)}
              {userPosition.accuracy ? ` (±${Math.round(userPosition.accuracy)} m)` : ''}
            </p>
          )}

          {gpsError && (
            <p role="alert" className="mt-3 text-xs font-medium text-red-700">
              {gpsError}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Uložené geo-zóny ({geofences.length})
            </h2>
            <span className="text-xs text-slate-500">Google Sheets</span>
          </div>

          {geofences.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                Zatiaľ nemáte žiadne geo-zóny
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Vyhľadajte obchod alebo uložte svoj domov na mape vľavo a nastavte si pripomienku.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {geofences.map((zone) => {
                const dist = userPosition
                  ? haversineDistanceMeters(
                      userPosition.lat,
                      userPosition.lng,
                      zone.lat,
                      zone.lng
                    )
                  : null;
                const isInside = dist !== null && dist <= zone.radiusMeters;

                return (
                  <li key={zone.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setPanTarget({ lat: zone.lat, lng: zone.lng })}
                        className="text-left"
                      >
                        <div className="text-sm font-semibold text-slate-900 hover:text-blue-700">
                          {zone.name}
                        </div>
                        <p className="mt-0.5 text-sm text-slate-700">
                          {zone.reminderText}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                          <span>Polomer {zone.radiusMeters} m</span>
                          <span aria-hidden="true">·</span>
                          <span className={zone.active ? 'text-emerald-700 font-sans font-medium' : 'text-slate-400 font-sans'}>
                            {zone.active ? 'Aktívna' : 'Pozastavená'}
                          </span>
                          {dist !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={isInside ? 'font-semibold text-emerald-700' : ''}>
                                {isInside ? 'V zóne' : formatDistance(dist)}
                              </span>
                            </>
                          )}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSimulateArrival(zone)}
                          title="Otestovať upozornenie pri príchode"
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleGeofenceActive(zone.id)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                        >
                          {zone.active ? 'Vypnúť' : 'Zapnúť'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGeofence(zone.id)}
                          aria-label={`Odstrániť zónu ${zone.name}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );

  if (!MAPS_API_KEY) {
    return mapContent;
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="sk" region="SK">
      {mapContent}
    </APIProvider>
  );
}
