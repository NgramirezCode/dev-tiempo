import { DEFAULT_LOCATION_DATA } from '@shared/constants/geography';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '@shared/constants/sources';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { LocationItem } from '@shared/schemas/location';
import type {
  TempUnit,
  ThemePreference,
  UserPreferences,
  WindUnit,
} from '@shared/schemas/preferences';
import type { WeatherSnapshot } from '@shared/schemas/weather';
import type { WildfireSnapshot } from '@shared/schemas/wildfire';
import { ExternalLink, ShieldCheck, Trash2 } from 'lucide-react';
import { useId, useRef } from 'react';

interface SettingsViewProps {
  preferences: UserPreferences;
  favorites: LocationItem[];
  weather: WeatherSnapshot | null;
  airQuality: AirQualitySnapshot | null;
  flood: FloodRiskSnapshot | null;
  wildfire: WildfireSnapshot | null;
  onUpdatePreferences: (partial: Partial<UserPreferences>) => void;
  onSelectLocation: (loc: LocationItem) => void;
  onRemoveFavorite: (id: string) => void;
  onClearAllData: () => Promise<void>;
}

export function SettingsView({
  preferences,
  favorites,
  weather,
  airQuality,
  flood,
  wildfire,
  onUpdatePreferences,
  onSelectLocation,
  onRemoveFavorite,
  onClearAllData,
}: SettingsViewProps) {
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmTitleId = useId();

  const themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Sistema' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Oscuro' },
  ];

  const tempOptions: { value: TempUnit; label: string }[] = [
    { value: 'C', label: '°C (Celsius)' },
    { value: 'F', label: '°F (Fahrenheit)' },
  ];

  const windOptions: { value: WindUnit; label: string }[] = [
    { value: 'kmh', label: 'km/h' },
    { value: 'ms', label: 'm/s' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Tema y Unidades */}
      <section className="card" aria-labelledby="prefs-heading">
        <h2 id="prefs-heading">Apariencia y unidades</h2>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div>
            <p className="metric-label" style={{ marginBottom: '6px' }}>
              Tema de color (sincroniza OpenFreeMap liberty / dark)
            </p>
            <div className="segmented-control" role="group" aria-label="Selector de tema">
              {themeOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="segmented-btn"
                  aria-pressed={preferences.theme === opt.value}
                  onClick={() => onUpdatePreferences({ theme: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="metric-label" style={{ marginBottom: '6px' }}>
              Unidad de temperatura
            </p>
            <div className="segmented-control" role="group" aria-label="Unidad de temperatura">
              {tempOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="segmented-btn"
                  aria-pressed={preferences.tempUnit === opt.value}
                  onClick={() => onUpdatePreferences({ tempUnit: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="metric-label" style={{ marginBottom: '6px' }}>
              Unidad de velocidad del viento
            </p>
            <div className="segmented-control" role="group" aria-label="Unidad de viento">
              {windOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="segmented-btn"
                  aria-pressed={preferences.windUnit === opt.value}
                  onClick={() => onUpdatePreferences({ windUnit: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Favoritos locales */}
      <section className="card" aria-labelledby="favorites-settings-heading">
        <h2 id="favorites-settings-heading">Localidades favoritas guardadas</h2>
        <ul className="location-results-list">
          {favorites.map((fav) => (
            <li key={fav.id} className="location-result-row">
              <button
                type="button"
                className="location-select-btn"
                onClick={() => onSelectLocation(fav)}
              >
                <span style={{ display: 'block', fontWeight: 600 }}>
                  {fav.name} {fav.id === DEFAULT_LOCATION_DATA.id ? '(Por defecto)' : ''}
                </span>
                <span className="meta-text" style={{ display: 'block' }}>
                  {[fav.admin2, fav.admin1].filter(Boolean).join(', ')}
                </span>
              </button>
              {fav.id !== DEFAULT_LOCATION_DATA.id && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onRemoveFavorite(fav.id)}
                  aria-label={`Eliminar ${fav.name} de favoritos`}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Estado de fuentes */}
      <section className="card" aria-labelledby="sources-status-heading">
        <h2 id="sources-status-heading">Estado de fuentes en la última consulta</h2>
        <ul className="factors-list">
          <li className="factor-row">
            <span>Clima ({weather?.attribution.sourceName ?? 'Open-Meteo'})</span>
            <strong>
              {weather
                ? weather.attribution.isFallback
                  ? 'Respaldo MET Norway'
                  : 'Operativo'
                : 'Sin datos'}
            </strong>
          </li>
          <li className="factor-row">
            <span>Calidad del aire / Humo (CAMS)</span>
            <strong>{airQuality ? 'Operativo' : 'No disponible'}</strong>
          </li>
          <li className="factor-row">
            <span>Hidrometría real (INA SIyAH / PNA)</span>
            <strong>
              {flood?.primaryStation
                ? `Operativo (${flood.primaryStation.name})`
                : flood?.corridorStations && flood.corridorStations.length > 0
                  ? `Corredor Paraná (${flood.corridorStations.length} puertos)`
                  : 'Respaldo GloFAS'}
            </strong>
          </li>
          <li className="factor-row">
            <span>Hidrología de cuenca (GloFAS v4)</span>
            <strong>
              {flood ? (flood.status === 'ok' ? 'Operativo' : 'Parcial') : 'Sin datos'}
            </strong>
          </li>
          <li className="factor-row">
            <span>Focos satelitales (NASA FIRMS)</span>
            <strong>
              {wildfire
                ? wildfire.configStatus === 'MISSING_CONFIG'
                  ? 'Sin clave FIRMS_MAP_KEY'
                  : wildfire.status === 'ok'
                    ? 'Operativo'
                    : 'Parcial'
                : 'Sin datos'}
            </strong>
          </li>
        </ul>
      </section>

      {/* Atribuciones legales y licencias */}
      <section className="card" aria-labelledby="attributions-heading">
        <h2 id="attributions-heading">Fuentes abiertas y atribuciones legales</h2>
        <ul className="factors-list">
          {Object.entries(SOURCE_CATALOG).map(([key, item]) => (
            <li key={key} className="factor-row" style={{ alignItems: 'flex-start' }}>
              <div>
                <strong>{item.sourceName}</strong>
                <p className="meta-text">{item.attributionTextEs}</p>
              </div>
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.8125rem',
                }}
              >
                <span>{item.license}</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </li>
          ))}
          <li className="factor-row" style={{ alignItems: 'flex-start' }}>
            <div>
              <strong>OpenFreeMap · OpenMapTiles · OpenStreetMap</strong>
              <p className="meta-text">
                Estilos vectoriales liberty y dark (sin clave). © OpenMapTiles · Datos de
                OpenStreetMap (ODbL).
              </p>
            </div>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.8125rem',
              }}
            >
              <span>ODbL</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </li>
          <li className="factor-row" style={{ alignItems: 'flex-start' }}>
            <div>
              <strong>Prefectura Naval Argentina (Alturas de Ríos)</strong>
              <p className="meta-text">
                Consulta oficial directa de alturas en puertos del Río Paraná, Delta y Río de la
                Plata.
              </p>
            </div>
            <a
              href={OFFICIAL_URLS.pnaAlturas}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.8125rem',
              }}
            >
              <span>Ver PNA</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </li>
          <li className="factor-row" style={{ alignItems: 'flex-start' }}>
            <div>
              <strong>Servicio Meteorológico Nacional (SAT)</strong>
              <p className="meta-text">
                Fuente oficial de alertas meteorológicas vigentes para la República Argentina.
              </p>
            </div>
            <a
              href={OFFICIAL_URLS.smnAlerts}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.8125rem',
              }}
            >
              <span>Ir al SAT</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </li>
        </ul>
      </section>

      {/* Privacidad por diseño (Ley 25.326) y borrado local */}
      <section className="card" aria-labelledby="privacy-heading">
        <span className="card-title-row">
          <ShieldCheck size={18} aria-hidden="true" />
          <h2 id="privacy-heading">Privacidad y datos locales (Ley 25.326)</h2>
        </span>
        <p className="meta-text">
          AlertaClima no usa cuentas, cookies de rastreo ni bases de datos remotas. La
          geolocalización GPS solo se activa cuando la solicitás y las coordenadas enviadas al proxy
          BFF se redondean a 2 decimales (~1,1 km) para proteger tu ubicación exacta y optimizar la
          caché. Tus favoritos, preferencias y último snapshot offline permanecen únicamente en este
          dispositivo.
        </p>
        <div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              confirmDialogRef.current?.showModal();
              cancelBtnRef.current?.focus();
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
            <span>Borrar datos guardados en este dispositivo</span>
          </button>
        </div>
      </section>

      <dialog ref={confirmDialogRef} className="app-dialog" aria-labelledby={confirmTitleId}>
        <div className="dialog-inner">
          <h1 id={confirmTitleId} style={{ fontSize: '1.125rem' }}>
            ¿Borrar datos guardados en este dispositivo?
          </h1>
          <p className="meta-text">
            Se eliminarán tus preferencias, localidades favoritas y la caché offline almacenada en
            este navegador. La aplicación volverá a iniciar en San Pedro.
          </p>
          <div
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}
          >
            <button
              ref={cancelBtnRef}
              type="button"
              className="btn btn-secondary"
              onClick={() => confirmDialogRef.current?.close()}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                confirmDialogRef.current?.close();
                void onClearAllData();
              }}
            >
              Confirmar borrado
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export default SettingsView;
