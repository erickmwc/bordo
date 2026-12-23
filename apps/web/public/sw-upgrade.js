/*
 * Tira do lugar as versões do app que não sabem oferecer a atualização: nelas a versão nova ficava
 * esperando todas as abas fecharem, e recarregar a página não adiantava. Quem já tem o aviso
 * "Há uma versão nova do Bordo" deixa a marca abaixo (`main.tsx`) e continua escolhendo a hora.
 */
const PROMPT_MARKER = 'bordo-avisa-atualizacao';
let replacingOldApp = false;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if (!self.registration.active || (await caches.has(PROMPT_MARKER))) return;
      replacingOldApp = true;
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  if (!replacingOldApp) return;
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const pages = await self.clients.matchAll({ type: 'window' });
      // Sem esperar: a página só recarrega depois que esta ativação termina
      for (const page of pages) page.navigate(page.url).catch(() => {});
    })(),
  );
});
