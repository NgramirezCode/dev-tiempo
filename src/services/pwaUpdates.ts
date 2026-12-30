const PRELOAD_RELOAD_STORAGE_KEY = 'alertaclima:preload-reload-at';
const PRELOAD_RELOAD_COOLDOWN_MS = 15_000;

export interface PwaUpdateState {
  updateAvailable: boolean;
  applyUpdate: () => void;
  dismissUpdate: () => void;
}

type PwaUpdateListener = (updateAvailable: boolean) => void;

let updateAvailable = false;
let triggerUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<PwaUpdateListener>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener(updateAvailable);
  }
}

export function getPwaUpdateAvailable(): boolean {
  return updateAvailable;
}

export function subscribePwaUpdate(listener: PwaUpdateListener): () => void {
  listeners.add(listener);
  listener(updateAvailable);
  return () => {
    listeners.delete(listener);
  };
}

export function markPwaUpdateAvailable(updateSw?: (reloadPage?: boolean) => Promise<void>): void {
  if (updateSw) {
    triggerUpdateFn = updateSw;
  }
  updateAvailable = true;
  notifyListeners();
}

export function dismissPwaUpdate(): void {
  updateAvailable = false;
  notifyListeners();
}

export function applyPwaUpdate(): void {
  updateAvailable = false;
  notifyListeners();
  if (triggerUpdateFn) {
    void triggerUpdateFn(true);
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function resetPwaUpdateState(): void {
  updateAvailable = false;
  triggerUpdateFn = null;
  listeners.clear();
}

/**
 * Intercepta `vite:preloadError` (chunk lazy ausente tras un deploy con SW activo)
 * y ejecuta una recarga única segura protegida contra bucles mediante `sessionStorage`.
 */
export function setupVitePreloadErrorHandler(
  reloadFn: () => void = () => window.location.reload(),
  nowFn: () => number = () => Date.now(),
): () => void {
  if (typeof window === 'undefined') return () => {};

  const onPreloadError = (event: Event) => {
    const now = nowFn();
    let lastReloadMs = 0;
    try {
      const raw = window.sessionStorage.getItem(PRELOAD_RELOAD_STORAGE_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) lastReloadMs = parsed;
      }
    } catch {
      // Continuar sin sessionStorage (modo privado restringido)
    }

    if (now - lastReloadMs < PRELOAD_RELOAD_COOLDOWN_MS) {
      return;
    }

    event.preventDefault();
    try {
      window.sessionStorage.setItem(PRELOAD_RELOAD_STORAGE_KEY, String(now));
    } catch {
      // Sin acción
    }
    reloadFn();
  };

  window.addEventListener('vite:preloadError', onPreloadError);
  return () => {
    window.removeEventListener('vite:preloadError', onPreloadError);
  };
}
