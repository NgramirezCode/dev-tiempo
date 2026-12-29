import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles/tokens.css';
import './styles/global.css';

// Registrar Service Worker PWA tras el evento load para no competir con la hidratación inicial (Workbox best practice)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW();
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
