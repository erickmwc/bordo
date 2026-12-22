import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './i18n';
import './styles/index.css';
import { App } from './App';

// Registra o Service Worker Workbox para funcionamento offline-first (em HTTP/HTTPS)
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
  !(window as unknown as { __BORDO_STANDALONE__?: boolean }).__BORDO_STANDALONE__
) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
