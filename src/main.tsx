import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { markPwaUpdateAvailable, setupVitePreloadErrorHandler } from './services/pwaUpdates';
import './styles/tokens.css';
import './styles/global.css';

// Recuperación limpia ante chunks diferidos obsoletos tras un despliegue (AUD-34)
setupVitePreloadErrorHandler();

// Registrar Service Worker en modo controlado (`prompt`) para avisar de nueva versión sin romper chunks abiertos
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const updateSW = registerSW({
    onNeedRefresh() {
      markPwaUpdateAvailable(updateSW);
    },
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
