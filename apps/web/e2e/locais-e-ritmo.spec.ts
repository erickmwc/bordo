import { expect, test, type Page } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';

async function openDemoTrip(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByTestId('home-load-demo-btn').click();
  await expect(page).toHaveURL(/\/trips\//);
  return page.url().match(/\/trips\/([^/?]+)/)![1]!;
}

/** Guia que a pessoa removeu: o app só volta a baixar quando ela pede. */
async function markGuideRemoved(page: Page, code: string): Promise<void> {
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

/** Aparelho que nunca recebeu a lista de guias. */
async function forgetGuidesIndex(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('bordo_local_db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('sync_meta', 'readwrite');
          tx.objectStore('sync_meta').delete('rec_countries_index_v1');
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
}

/** Como fica a cidade escolhida na busca online antes de o guia chegar: com o nome local. */
async function renameCity(page: Page, from: string, to: string): Promise<void> {
  await page.evaluate(
    ([oldName, newName]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('bordo_local_db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('destinations', 'readwrite');
          const store = tx.objectStore('destinations');
          const all = store.getAll();
          all.onsuccess = () => {
            for (const row of all.result) {
              if (row.name === oldName) store.put({ ...row, name: newName });
            }
          };
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    [from, to],
  );
}

const toMinutes = (label: string) => {
  const [, h = '0', m = '0'] = label.match(/(?:(\d+)h)?(\d+)?/) ?? [];
  return Number(h) * 60 + Number(m);
};

test.describe('Local certo no mapa e tempo do dia', () => {
  test('Descobrir em uma cidade salva com o nome local mostra o guia dela', async ({
    page,
  }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await renameCity(page, 'Budapeste', 'Budapest');
    await page.goto(`/trips/${tripId}?date=2027-04-27`);
    await page.getByTestId('day-discover-city-link').click();
    await expect(page).toHaveURL(/city=Budapest$/);
    await expect(page.getByTestId('discover-city-select')).toHaveValue('Budapeste');
    await expect(page.getByTestId('discover-results-count')).toContainText('152');
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/descobrir-cidade-${testInfo.project.name}.png`,
    });
  });

  test('cidade cujo guia não está no aparelho oferece o download', async ({ page }) => {
    const tripId = await openDemoTrip(page);
    await markGuideRemoved(page, 'HU');
    await page.route('**/recommendations/HU.json', (route) => route.abort());
    await page.goto(`/trips/${tripId}/discover`);
    await page.getByTestId('discover-offline-guides-btn').waitFor();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const open = indexedDB.open('bordo_local_db');
          open.onsuccess = () => {
            const tx = open.result.transaction('sync_meta', 'readwrite');
            tx.objectStore('sync_meta').delete('rec_pack_data_v1:HU');
            tx.objectStore('sync_meta').delete('rec_pack_meta_v1:HU');
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
    );
    await page.goto(`/trips/${tripId}/discover?city=Budapeste`);
    await expect(page.getByTestId('discover-empty-needs-download')).toBeVisible();
    await expect(page.getByTestId('discover-city-select')).toHaveValue('Budapeste');
  });

  test('reserva com link do Maps e do Airbnb guarda a posição exata', async ({
    page,
  }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/reservations?new=1&type=lodging&date=2027-04-26&city=Budapeste`);
    await page.getByTestId('res-provider-input').fill('Apartamento da Ana');
    await expect(page.getByTestId('res-location-approximate')).toBeVisible();

    await page.getByTestId('res-maps-input').fill('https://exemplo.com/maps');
    await expect(page.getByTestId('res-submit-btn')).toBeDisabled();
    // Link curto: vale para abrir, mas a posição precisa ser marcada
    await page.getByTestId('res-maps-input').fill('Casa da Ana https://maps.app.goo.gl/abc123');
    await expect(page.getByRole('status').first()).toBeVisible();
    await page.getByTestId('res-pick-on-map-btn').click();
    await page.getByTestId('location-picker').locator('canvas').click();
    await expect(page.getByTestId('res-location-exact')).toBeVisible();
    await page.getByTestId('location-picker').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/reserva-local-${testInfo.project.name}.png` });

    // Link completo: a posição vem dele
    await page
      .getByTestId('res-maps-input')
      .fill('https://www.google.com/maps/place/Casa/@47.5,19.0,15z/data=!3d47.4969!4d19.0634');
    await page
      .getByTestId('res-booking-input')
      .fill('Olha esse lugar! https://www.airbnb.com.br/rooms/123?s=67');
    await page.getByTestId('res-submit-btn').click();

    const card = page.locator('article').filter({ hasText: 'Apartamento da Ana' });
    await expect(card.getByRole('link', { name: 'Abrir reserva' })).toHaveAttribute(
      'href',
      'https://www.airbnb.com.br/rooms/123?s=67',
    );
    await expect(card.getByRole('link', { name: 'Abrir no Google Maps' })).toHaveAttribute(
      'href',
      /place\/Casa/,
    );
    await expect(card).not.toContainText('Posição aproximada');
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/reserva-card-${testInfo.project.name}.png` });

    // Reabrir mantém a posição que veio do link
    await card.getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByTestId('res-location-exact')).toBeVisible();
  });

  test('parada abre a ficha do lugar, e o link certo pode ser colado', async ({ page }) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=2027-04-26`);
    await page.getByText('Parlamento da Hungria').first().click();
    const link = page.getByTestId('detail-open-gmaps');
    await expect(link).toHaveAttribute('href', /query=Parlamento/);

    await page.getByTestId('place-link-toggle').click();
    await page.getByTestId('place-link-input').fill('https://maps.app.goo.gl/certo');
    await page.getByTestId('place-link-save').click();
    await expect(link).toHaveAttribute('href', 'https://maps.app.goo.gl/certo');
  });

  test('o roteiro mostra a mesma conta de tempo do Autoplanejar', async ({ page }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=2027-04-26`);
    await page.getByTestId('day-auto-plan-btn').click();
    const load = page.getByTestId('auto-plan-load-2027-04-26');
    await expect(load).toHaveText(/ de 7h30$/);
    // O botão só libera depois que o guia carrega e a prévia está completa
    await expect(page.getByTestId('auto-plan-apply-btn')).toBeEnabled();
    const text = (await load.innerText()).trim();
    expect(toMinutes(text.split(' de ')[0]!)).toBeGreaterThanOrEqual(330);
    await load.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/completar-dia-${testInfo.project.name}.png`,
    });

    await page.getByTestId('auto-plan-apply-btn').click();
    await expect(page.getByTestId('auto-plan-modal-body')).toHaveCount(0);
    await expect(page.getByTestId('day-load-badge')).toContainText(text);
  });

  test('guia da Sérvia mostra a ordem das obras e as joias com aviso', async ({ page }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/discover`);
    await page.getByTestId('discover-country-select').selectOption('RS');
    await page.getByTestId('discover-open-country-guide-btn').click();
    await page.getByTestId('guide-tab-media').click();
    const panel = page.getByTestId('guide-media-panel');
    await expect(panel.locator('h4').first()).toContainText('1. The Death of Yugoslavia');
    await expect(page.getByTestId('media-tier-essential')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/obras-${testInfo.project.name}.png` });
    await panel.getByRole('button', { name: 'Séries' }).click();
    await expect(panel.locator('h4')).toHaveCount(5);
    await panel.getByText('Srbija u Velikom ratu').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/series-${testInfo.project.name}.png` });
    await page.keyboard.press('Escape');

    await page.getByTestId('discover-search-input').fill('Trem Azul');
    await page.getByTestId('discover-details-belgrado-trem-azul-de-tito').click();
    await expect(page.getByTestId('discover-gem-why')).toBeVisible();
    await page.getByTestId('place-needs-planning').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/joia-${testInfo.project.name}.png` });
    await page.keyboard.press('Escape');

    await page.getByTestId('theme-toggle').click();
    await page.getByTestId('discover-open-country-guide-btn').click();
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('media-tier-essential')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/obras-escuro-${testInfo.project.name}.png` });
  });

  test('Portugal abre no Descobrir e no guia', async ({ page }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/discover`);
    await page.getByTestId('discover-country-select').selectOption('PT');
    await expect(page.getByTestId('discover-results-count')).toContainText('669');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/portugal-${testInfo.project.name}.png` });
    await page.getByTestId('discover-open-country-guide-btn').click();
    await expect(page.getByRole('dialog')).toContainText('Guia completo: Portugal');
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText('Capitães de Abril');
    await expect(page.getByTestId('media-order-hint')).toHaveCount(0);
  });

  for (const [code, name, total, work] of [
    ['AT', 'Áustria', '904', 'O Terceiro Homem'],
    ['ES', 'Espanha', '1761', 'Dom Quixote'],
  ] as const) {
    test(`${name} abre no Descobrir e no guia`, async ({ page }, testInfo) => {
      const tripId = await openDemoTrip(page);
      await page.goto(`/trips/${tripId}/discover`);
      await page.getByTestId('discover-country-select').selectOption(code);
      await expect(page.getByTestId('discover-results-count')).toContainText(total);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${code}-${testInfo.project.name}.png` });
      await page.getByTestId('discover-open-country-guide-btn').click();
      await expect(page.getByRole('dialog')).toContainText(`Guia completo: ${name}`);
      await page.getByTestId('guide-tab-media').click();
      await expect(page.getByTestId('guide-media-panel')).toContainText(work);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${code}-obras-${testInfo.project.name}.png` });
    });
  }

  test.describe('com internet lenta', () => {
    // Pelo service worker os pedidos não passariam pelo atraso simulado
    test.use({ serviceWorkers: 'block' });

    test('escolher o país antes de a lista de guias chegar', async ({ page }) => {
      const tripId = await openDemoTrip(page);
      await markGuideRemoved(page, 'PT');
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route('**/countries-index.json', async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`/trips/${tripId}/discover`);
      await page.getByTestId('discover-country-select').selectOption('PT');
      await page.waitForTimeout(300);
      release();
      await expect(page.getByTestId('discover-results-count')).toContainText('669');
    });

    test('país escolhido abre mesmo se a lista de guias não chegar', async ({ page }) => {
      const tripId = await openDemoTrip(page);
      await markGuideRemoved(page, 'PT');
      await forgetGuidesIndex(page);
      await page.route('**/countries-index.json', (route) => route.abort());
      await page.goto(`/trips/${tripId}/discover`);
      await page.getByTestId('discover-country-select').selectOption('PT');
      await expect(page.getByTestId('discover-results-count')).toContainText('669');
    });

    test('download que falha avisa e deixa tentar de novo', async ({ page }, testInfo) => {
      const tripId = await openDemoTrip(page);
      await markGuideRemoved(page, 'PT');
      let online = false;
      await page.route('**/recommendations/PT.json', (route) =>
        online ? route.continue() : route.abort(),
      );
      await page.goto(`/trips/${tripId}/discover`);
      await page.getByTestId('discover-country-select').selectOption('PT');
      await expect(page.getByTestId('toast')).toContainText('Portugal');
      const missing = page.getByTestId('discover-country-needs-download');
      await expect(missing).toContainText('Portugal');
      await missing.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/guia-falhou-${testInfo.project.name}.png`,
      });
      await page.getByTestId('theme-toggle').click();
      await missing.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/guia-falhou-escuro-${testInfo.project.name}.png`,
      });

      online = true;
      await page.getByTestId('discover-country-download-btn').click();
      await expect(page.getByTestId('discover-results-count')).toContainText('669');
      await expect(missing).toHaveCount(0);
    });

    test('guia da viagem que chega depois não apaga o país escolhido', async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route('**/recommendations/HU.json', async (route) => {
        await held;
        await route.continue();
      });
      const tripId = await openDemoTrip(page);
      await markGuideRemoved(page, 'PT');
      await page.goto(`/trips/${tripId}/discover`);
      const select = page.getByTestId('discover-country-select');
      const count = page.getByTestId('discover-results-count');
      await expect(select.locator('option[value="PT"]')).toContainText('(baixar)');
      await select.selectOption('PT');
      await expect(count).toContainText('669');

      release();
      await expect(select.locator('option[value="HU"]')).not.toContainText('(baixar)');
      await expect(count).toContainText('669');
      await select.selectOption('HU');
      await expect(count).toContainText('702');
    });
  });

  test('viagem a Maceió usa o guia de Alagoas, com maré e história', async ({ page }, testInfo) => {
    const shot = (name: string) =>
      page.screenshot({ path: `${SCREENSHOT_DIR}/alagoas-${name}-${testInfo.project.name}.png` });
    const demoId = await openDemoTrip(page);
    await page.goto(`/trips/${demoId}/discover`);
    await page.getByTestId('discover-country-select').selectOption('BR-AL');
    await expect(page.getByTestId('discover-results-count')).toContainText('161');

    // A cidade vem do guia baixado, sem internet
    await page.goto('/');
    await page.getByTestId('new-trip-btn').first().click();
    await page.getByTestId('wizard-title-input').fill('Alagoas');
    await page.getByTestId('wizard-start-date').fill('2027-01-11');
    await page.getByTestId('wizard-end-date').fill('2027-01-14');
    await page.getByTestId('wizard-next-1').click();
    await page.getByTestId('wizard-city-search').fill('Maceió');
    await page.getByTestId('city-result').first().click();
    await expect(page.getByTestId('city-row-Maceió')).toBeVisible();
    await page.getByTestId('wizard-next-2').click();
    await page.getByTestId('wizard-create-btn').click();
    await expect(page).toHaveURL(/\/trips\/(?!$)/);
    await expect.poll(() => page.url()).not.toContain(demoId);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)![1]!;

    await page.goto(`/trips/${tripId}/discover`);
    await expect(page.getByTestId('discover-offline-ready-pill')).toContainText('Alagoas');
    await page.getByTestId('discover-country-select').selectOption('BR-AL');
    await expect(page.getByTestId('discover-results-count')).toContainText('161');
    await page.getByTestId('discover-open-country-guide-btn').click();
    await expect(page.getByRole('dialog')).toContainText('Guia completo: Alagoas');
    await page.getByTestId('guide-tab-practical').click();
    await expect(page.getByTestId('guide-tide')).toContainText('Porto de Maceió');
    await page.getByTestId('guide-tide').scrollIntoViewIfNeeded();
    await shot('mare');
    await page.getByTestId('guide-tab-history').click();
    await expect(page.getByTestId('guide-history-panel').locator('li')).toHaveCount(13);
    await shot('historia');
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel').locator('h4').first()).toContainText(
      '1. Angola Janga',
    );
    await page.keyboard.press('Escape');

    await page.getByTestId('discover-search-input').fill('Galés');
    const pool = 'maragogi-piscinas-naturais-das-gales';
    await expect(page.getByTestId(`discover-card-${pool}`)).toContainText('Depende da maré');
    await page.getByTestId(`discover-details-${pool}`).click();
    const tide = page.getByTestId('place-tide');
    await expect(tide).toContainText('até 0,6 m');
    // Janeiro é verão em Alagoas
    await expect(page.getByTestId('discover-place-detail-modal')).toContainText('Como é nessa estação');
    await tide.scrollIntoViewIfNeeded();
    await shot('piscina');
    await page.keyboard.press('Escape');
    await page.getByTestId(`discover-add-ideas-${pool}`).click();
    await expect(page.getByTestId('discover-added-toast')).toBeVisible();

    await page.goto(`/trips/${tripId}?date=2027-01-12`);
    await page.getByTestId('day-auto-plan-btn').click();
    await expect(page.getByTestId('auto-plan-apply-btn')).toBeEnabled();
    await expect(
      page.getByTestId('auto-plan-day-2027-01-12').locator('ol > li').nth(1),
    ).toBeVisible();
    await shot('autoplanejar');
    await page.getByTestId('auto-plan-apply-btn').click();
    await expect(page.getByTestId('auto-plan-modal-body')).toHaveCount(0);
  });

  test('a série da BBC sobre a Iugoslávia está nos guias da Sérvia e da Bósnia', async ({
    request,
  }) => {
    for (const country of ['RS', 'BA']) {
      const guide = await (await request.get(`/recommendations/${country}.json`)).json();
      expect(guide.overview.culturalMedia[0]).toMatchObject({
        title: 'The Death of Yugoslavia',
        type: 'series',
      });
    }
  });
});
