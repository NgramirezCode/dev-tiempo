import {
  DEFAULT_LOCATION_DATA,
  MAX_FAVORITE_LOCATIONS,
  PBA_QUICK_LOCATIONS,
} from '@shared/constants/geography';
import { isInsidePbaBbox, roundCoordsForCache } from '@shared/risk/geo';
import type { LocationItem } from '@shared/schemas/location';
import { LocateFixed, MapPin, Search, Star, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { fetchGeocodeLocations } from '@/services/apiClient';
import { DEFAULT_LOCATION } from '@/services/storage';

interface LocationModalProps {
  open: boolean;
  isOnline: boolean;
  activeLocation: LocationItem;
  favorites: LocationItem[];
  onClose: () => void;
  onSelectLocation: (location: LocationItem) => void;
  onToggleFavorite: (location: LocationItem) => void;
  onRequestGps: () => void;
  gpsLoading: boolean;
}

export function LocationModal({
  open,
  isOnline,
  activeLocation,
  favorites,
  onClose,
  onSelectLocation,
  onToggleFavorite,
  onRequestGps,
  gpsLoading,
}: LocationModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();
  const inputId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  // Abrir / cerrar <dialog> nativo con showModal() (Modern Web Guidance)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss cuando el navegador no soporta `closedby="any"`
  const isPointerOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>): boolean => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      setSearching(false);
      setActiveIndex(-1);
      return;
    }

    if (!isOnline) {
      const normalized = trimmed.toLowerCase();
      const offlineMatches = PBA_QUICK_LOCATIONS.filter(
        (loc) =>
          loc.name.toLowerCase().includes(normalized) ||
          loc.admin2.toLowerCase().includes(normalized),
      ).map((loc) => ({ ...loc }));
      setResults(offlineMatches);
      setSearchError('Sin conexión: buscando solo en localidades frecuentes de PBA.');
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await fetchGeocodeLocations(trimmed, controller.signal);
        setResults(res.results);
        setActiveIndex(res.results.length > 0 ? 0 : -1);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchError(
          'No pudimos consultar el buscador remoto; podés elegir de las localidades frecuentes de PBA.',
        );
        const normalized = trimmed.toLowerCase();
        setResults(
          PBA_QUICK_LOCATIONS.filter((loc) => loc.name.toLowerCase().includes(normalized)).map(
            (loc) => ({ ...loc }),
          ),
        );
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, isOnline]);

  const isFavorite = (id: string) => favorites.some((f) => f.id === id);

  const displayedResults: LocationItem[] =
    query.trim().length >= 2
      ? results
      : PBA_QUICK_LOCATIONS.map((loc) => ({
          ...loc,
          isFavorite: isFavorite(loc.id),
        }));

  const activeOptionId =
    activeIndex >= 0 && displayedResults[activeIndex]
      ? `${listboxId}-opt-${displayedResults[activeIndex].id}`
      : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    const el = document.getElementById(activeOptionId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeOptionId]);

  const handleSelect = (loc: LocationItem) => {
    const rounded = roundCoordsForCache(loc.latitude, loc.longitude);
    onSelectLocation({
      ...loc,
      isInPba: isInsidePbaBbox(rounded.latitude, rounded.longitude),
    });
    setQuery('');
    setActiveIndex(-1);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        displayedResults.length > 0 ? (prev + 1) % displayedResults.length : -1,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        displayedResults.length > 0
          ? (prev - 1 + displayedResults.length) % displayedResults.length
          : -1,
      );
    } else if (e.key === 'Enter' && activeIndex >= 0 && displayedResults[activeIndex]) {
      e.preventDefault();
      handleSelect(displayedResults[activeIndex]);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutsideDialog(e)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-inner">
        <div className="dialog-header">
          <h2 id={titleId} style={{ fontSize: '1.25rem' }}>
            Cambiar ubicación
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Cerrar selector de ubicación"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div>
          <label
            htmlFor={inputId}
            className="metric-label"
            style={{ display: 'block', marginBottom: '4px' }}
          >
            Buscar localidad en Provincia de Buenos Aires o Argentina
          </label>
          <div style={{ position: 'relative' }}>
            <input
              ref={inputRef}
              id={inputId}
              type="search"
              role="combobox"
              className="search-input"
              aria-expanded={displayedResults.length > 0}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={activeOptionId}
              placeholder="Ej.: Zárate, Pergamino, La Plata, Bahía Blanca..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(-1);
              }}
              onKeyDown={handleKeyDown}
            />
          </div>
          {!isOnline && (
            <p className="meta-text" style={{ marginTop: '4px' }}>
              Sin conexión: la búsqueda remota está deshabilitada. Podés elegir favoritos o
              localidades frecuentes de PBA.
            </p>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onRequestGps();
              onClose();
            }}
            disabled={gpsLoading}
          >
            <LocateFixed size={16} aria-hidden="true" />
            <span>{gpsLoading ? 'Obteniendo GPS...' : 'Usar mi ubicación actual (GPS)'}</span>
          </button>
          {activeLocation.id !== DEFAULT_LOCATION_DATA.id && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleSelect(DEFAULT_LOCATION)}
            >
              <MapPin size={16} aria-hidden="true" />
              <span>Volver a San Pedro</span>
            </button>
          )}
        </div>

        <section aria-label="Mis localidades favoritas">
          <h3
            style={{ fontSize: '0.875rem', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}
          >
            Mis favoritos ({favorites.length}/{MAX_FAVORITE_LOCATIONS})
          </h3>
          <div className="favorites-chips">
            {favorites.map((fav) => (
              <button
                key={fav.id}
                type="button"
                className="favorite-chip"
                onClick={() => handleSelect(fav)}
                aria-current={fav.id === activeLocation.id ? 'true' : undefined}
              >
                <Star size={14} aria-hidden="true" fill="currentColor" />
                <span>{fav.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section aria-label="Resultados de localidades">
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}
          >
            <Search size={15} aria-hidden="true" />
            <h3 style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {query.trim().length >= 2
                ? searching
                  ? 'Buscando localidades...'
                  : `Resultados (${displayedResults.length})`
                : 'Localidades frecuentes de PBA'}
            </h3>
          </div>

          {searchError && (
            <p className="meta-text" role="status" style={{ marginBottom: '0.5rem' }}>
              {searchError}
            </p>
          )}

          {displayedResults.length === 0 && !searching ? (
            <p className="meta-text">No encontramos localidades coincidentes en Argentina.</p>
          ) : (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Localidades sugeridas"
              className="location-results-list"
            >
              {displayedResults.map((loc, idx) => {
                const fav = isFavorite(loc.id);
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={loc.id}
                    id={`${listboxId}-opt-${loc.id}`}
                    role="option"
                    aria-selected={isActive}
                    className={`location-result-row ${isActive ? 'location-result-active' : ''}`}
                  >
                    <button
                      type="button"
                      className="location-select-btn"
                      onClick={() => handleSelect(loc)}
                      onMouseEnter={() => setActiveIndex(idx)}
                    >
                      <span style={{ display: 'block', fontWeight: 600 }}>
                        {loc.name}
                        {!loc.isInPba ? ' (Fuera de PBA)' : ''}
                      </span>
                      <span className="meta-text" style={{ display: 'block' }}>
                        {[loc.admin2, loc.admin1].filter(Boolean).join(', ')}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onToggleFavorite(loc)}
                      aria-label={
                        fav ? `Quitar ${loc.name} de favoritos` : `Guardar ${loc.name} en favoritos`
                      }
                      aria-pressed={fav}
                    >
                      <Star size={16} aria-hidden="true" fill={fav ? 'currentColor' : 'none'} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </dialog>
  );
}

export default LocationModal;
