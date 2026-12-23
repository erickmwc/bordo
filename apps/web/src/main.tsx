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
  // Marca lida por `public/sw-upgrade.js`: esta versão sabe avisar que há atualização
  if ('caches' in window) void caches.open('bordo-avisa-atualizacao').catch(() => {});

  // Uma versão baixada na visita anterior entra ao abrir; durante o uso, só se a pessoa quiser:
  // recarregar sozinho apagaria um formulário pela metade.
  const applyUpdate = () => {
    // O registro só recarrega sozinho a partir da segunda visita; aqui vale sempre
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
      once: true,
    });
    void updateApp(true);
  };
  const updateApp = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (performance.now() < STARTUP_WINDOW_MS && !navigator.userActivation?.hasBeenActive) {
        applyUpdate();
        return;
      }
      showToast(i18n.t('app.updateReady'), null, {
        label: i18n.t('app.updateNow'),
        run: applyUpdate,
      });
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
