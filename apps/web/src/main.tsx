import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import i18n from './i18n';
import './styles/index.css';
import { App } from './App';
import { showToast } from './components/feedback/feedback';

const STARTUP_WINDOW_MS = 3000;

// Registra o Service Worker Workbox para funcionamento offline-first (em HTTP/HTTPS)
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
  !(window as unknown as { __BORDO_STANDALONE__?: boolean }).__BORDO_STANDALONE__
) {
  // Uma versão baixada na visita anterior entra ao abrir; durante o uso, só se a pessoa quiser:
  // recarregar sozinho apagaria um formulário pela metade.
  const updateApp = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (performance.now() < STARTUP_WINDOW_MS && !navigator.userActivation?.hasBeenActive) {
        void updateApp(true);
        return;
      }
      showToast(i18n.t('app.updateReady'), null, {
        label: i18n.t('app.updateNow'),
        run: () => void updateApp(true),
      });
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
