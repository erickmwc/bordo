import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

/** Fora do Git; o Playwright limpa a pasta a cada execução. */
export const SCREENSHOT_DIR = 'test-results/telas';

/** Testes de conta e sincronização precisam do PocketBase no ar (`pnpm rodar`). */
export const HAS_SERVER = process.env.E2E_WITH_SERVER === '1';

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * As fotos vêm da Wikimedia ou da cópia do servidor (`/fotos`): o teste não depende de nenhuma.
 * Vale no contexto, não só na página, porque as de `/fotos` são pedidas pelo service worker.
 */
export async function mockPlacePhotos(page: Page): Promise<void> {
  await page.context().route(/wikimedia\.org|\/fotos\/commons\//, (route) =>
    route.fulfill({ body: PIXEL, contentType: 'image/png' }),
  );
}

type GuideTab = 'cities' | 'places' | 'calendar' | 'food' | 'media' | 'history' | 'practical';

/** Abre o guia de um país pela tela inicial do Descobrir, na parte pedida. */
export async function openGuide(
  page: Page,
  tripId: string,
  code: string,
  tab: GuideTab = 'places',
): Promise<void> {
  await page.goto(`/trips/${tripId}/discover`);
  await page.getByTestId(`discover-country-${code}`).click();
  await page.getByTestId(`guide-tab-${tab}`).click();
  await expect(page.getByTestId(`guide-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
}

/** Guia que a pessoa removeu: o app só volta a baixar quando ela pede. */
export async function markGuideRemoved(page: Page, code: string): Promise<void> {
  await page.evaluate(
    (guide) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('bordo_local_db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('sync_meta', 'readwrite');
          tx.objectStore('sync_meta').put({
            key: 'discover_removed_country_packs_v1',
            value: JSON.stringify([guide]),
          });
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    code,
  );
}

const TEST_MAP = fileURLToPath(new URL('./fixtures/budapeste.pmtiles', import.meta.url));

/** Simula os mapas publicados com o site: um índice só com Budapeste, com um arquivo de verdade. */
export async function publishTestMap(page: Page): Promise<void> {
  const body = readFileSync(TEST_MAP);
  const map = {
    file: 'hu-budapeste-teste.pmtiles',
    sizeBytes: body.length,
    sha256: createHash('sha256').update(body).digest('hex'),
  };
  const city = {
    id: 'hu-budapeste',
    name: 'Budapeste',
    countryCode: 'HU',
    lat: 47.5,
    lng: 19.05,
    bbox: [18.9, 47.4, 19.2, 47.6],
    maxZoom: 14,
    ...map,
  };
  const index = { schemaVersion: 1, baseVersion: 'teste', world: null, cities: [city] };
  await page.route('**/offline-maps/index.json', (route) => route.fulfill({ json: index }));
  await page.route(`**/offline-maps/${map.file}`, (route) => route.fulfill({ body }));
}
