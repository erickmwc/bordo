import { expect, test, type Page } from '@playwright/test';
import { mockPlacePhotos, SCREENSHOT_DIR } from './support';

const DAY = '2027-04-28';

async function openDemoTrip(page: Page): Promise<string> {
  await mockPlacePhotos(page);
  await page.goto('/');
  await page.getByTestId('home-load-demo-btn').click();
  await expect(page).toHaveURL(/\/trips\//);
  return page.url().match(/\/trips\/([^/?]+)/)![1]!;
}

const planStops = (page: Page) => page.getByTestId(`auto-plan-day-${DAY}`).locator('ol > li');
/** Cartões do dia aberto (e não os botões que ficam dentro deles) */
const deleteButtons = (page: Page) => page.locator('[data-testid^="itinerary-item-delete-"]:visible');

type Finger = { x: number; y: number };
async function touch(page: Page, steps: Array<{ type: string; fingers: Finger[]; wait?: number }>) {
  const cdp = await page.context().newCDPSession(page);
  for (const { type, fingers, wait } of steps) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: fingers.map((f, id) => ({ ...f, id })),
    });
    if (wait) await page.waitForTimeout(wait);
  }
  await cdp.detach();
}

test.describe('Autoplanejar, filtros, previsão e gestos', () => {
  test('autoplanejar completa o dia, muda com o ritmo e tem um só desfazer', async ({
    page,
  }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    await expect(page.getByTestId('day-auto-plan-btn')).toBeVisible();
    await expect(deleteButtons(page).first()).toBeVisible();
    const before = await deleteButtons(page).count();

    await page.getByTestId('day-auto-plan-btn').click();
    const apply = page.getByTestId('auto-plan-apply-btn');
    // Nenhuma escolha à mão: o plano já vem pronto para aplicar
    await expect(apply).toBeEnabled();
    await expect(page.getByTestId(`auto-plan-load-${DAY}`)).toContainText('de 7h30');
    const balanced = await planStops(page).count();
    expect(balanced).toBeGreaterThan(before);

    await page.getByTestId('auto-plan-pace-relaxed').click();
    await expect(page.getByTestId(`auto-plan-load-${DAY}`)).toContainText('de 5h30');
    const relaxed = await planStops(page).count();
    await page.getByTestId('auto-plan-pace-intense').click();
    await expect(page.getByTestId(`auto-plan-load-${DAY}`)).toContainText('de 9h30');
    expect(await planStops(page).count()).toBeGreaterThan(relaxed);
    await page.getByTestId('auto-plan-pace-balanced').click();
    await expect(planStops(page)).toHaveCount(balanced);

    // Recusar uma sugestão põe outra no lugar
    const list = page.getByTestId(`auto-plan-day-${DAY}`);
    const firstNew = list.locator('li', { has: page.getByTestId('auto-plan-swap-btn') }).first();
    const refused = (await firstNew.locator('.truncate').first().textContent())!;
    await firstNew.getByTestId('auto-plan-swap-btn').click();
    await expect(list.getByText(refused, { exact: true })).toHaveCount(0);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/autoplanejar-${testInfo.project.name}-light.png`,
    });
    // Nada pode passar da largura da janela no celular
    const body = page.getByTestId('auto-plan-modal-body');
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const final = await planStops(page).count();
    await apply.click();
    await expect(page.getByTestId('auto-plan-modal-body')).toHaveCount(0);
    await expect(deleteButtons(page)).toHaveCount(final);
    await page.getByTestId('toast-undo-btn').click();
    await expect(deleteButtons(page)).toHaveCount(before);
  });

  test('refazer do zero solta as paradas sem horário e um desfazer devolve', async ({ page }) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    const synagogue = page.getByRole('button', { name: /^Excluir Sinagoga da Rua Dohány/ });
    await expect(deleteButtons(page).first()).toBeVisible();
    const before = await deleteButtons(page).count();
    await page.getByTestId('day-auto-plan-btn').click();
    await expect(page.getByTestId('auto-plan-apply-btn')).toBeEnabled();
    await page.getByTestId('auto-plan-start-over-checkbox').check();
    await expect.poll(() => planStops(page).count()).toBeGreaterThan(2);
    // Nenhum trecho do plano novo atravessa a cidade
    await expect(page.getByTestId('auto-plan-far-notice')).toHaveCount(0);
    const planned = await planStops(page).count();
    await page.getByTestId('auto-plan-apply-btn').click();
    await expect(deleteButtons(page)).toHaveCount(planned);
    await page.getByTestId('toast-undo-btn').click();
    await expect(deleteButtons(page)).toHaveCount(before);
    await expect(synagogue.or(page.getByText('Sinagoga da Rua Dohány')).first()).toBeVisible();
  });

  test('os números do mapa seguem a ordem da lista em todos os dias da cidade', async ({ page }) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    await page.getByTestId('day-auto-plan-btn').click();
    await page.getByTestId('auto-plan-scope-city').click();
    await page.getByTestId('auto-plan-start-over-checkbox').check();
    await expect(page.getByTestId('auto-plan-apply-btn')).toBeEnabled();
    await page.getByTestId('auto-plan-apply-btn').click();
    await expect(page.getByTestId('auto-plan-modal-body')).toHaveCount(0);

    for (const day of ['2027-04-26', '2027-04-27', '2027-04-28', '2027-04-29']) {
      await page.goto(`/trips/${tripId}?date=${day}`);
      await expect(deleteButtons(page).first()).toBeVisible();
      const listed = await deleteButtons(page).evaluateAll((buttons) =>
        buttons.map((b) => b.getAttribute('data-testid')!.replace('itinerary-item-delete-', '')),
      );
      expect(listed.length).toBeGreaterThan(2);
      const pins = page.locator('[data-testid^="map-pin-"]');
      await expect(pins).toHaveCount(listed.length);
      const onMap = await pins.evaluateAll((els) =>
        els
          .map((el) => ({ n: Number(el.textContent), id: el.getAttribute('data-testid')!.slice(8) }))
          .sort((a, b) => a.n - b.n)
          .map((pin) => pin.id),
      );
      expect(onMap).toEqual(listed);
    }
  });

  test('viajar com a mãe tira esqui e aventura, e clássicos encolhem a lista', async ({
    page,
  }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/discover`);
    const count = page.getByTestId('discover-results-count');
    const total = async () => Number((await count.textContent())!.match(/[\d.]+/)![0].replace('.', ''));
    await expect(count).toContainText(/\d/);
    await page.getByTestId('discover-country-select').selectOption('BA');
    await expect(count).toContainText('600');

    await page.getByTestId('discover-preferences-toggle').click();
    await page.getByTestId('pref-party-seniors').click();
    await expect(page.getByTestId('pref-theme-winter_sports')).toHaveAttribute(
      'data-state',
      'avoided',
    );
    await expect(count).not.toContainText('600');
    const calm = await total();
    await page.getByTestId('pref-popularity-hidden_gems').click();
    await expect(page.getByTestId('pref-gems-note')).toBeVisible();
    await page.getByTestId('pref-popularity-classics').click();
    await expect.poll(total).toBeGreaterThan(0);
    const classics = await total();
    expect(classics).toBeLessThan(calm);
    await page.getByTestId('pref-theme-art').click();
    await expect.poll(total).toBeLessThan(classics);
    await page.getByTestId('discover-scoring-panel').scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/filtros-${testInfo.project.name}-light.png`,
      fullPage: true,
    });
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/filtros-${testInfo.project.name}-dark.png`,
      fullPage: true,
    });

    // A escolha fica guardada na viagem e vale no Autoplanejar
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    await page.getByTestId('day-auto-plan-btn').click();
    await expect(page.getByTestId('preferences-summary')).toContainText(/clássicos/i);
    // Joias são poucas: pedir só elas não pode deixar o dia vazio
    await page.getByTestId('auto-plan-preferences-toggle').click();
    await page.getByTestId('pref-popularity-hidden_gems').click();
    await page.getByTestId('pref-theme-art').click();
    await page.getByTestId('pref-theme-art').click();
    await expect.poll(() => planStops(page).count()).toBeGreaterThan(1);
  });

  test('guardar ideia avisa na tela e leva ao Banco de Ideias', async ({ page }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/discover`);
    const button = page.locator('[data-testid^="discover-add-ideas-"]:not([disabled])').nth(6);
    await button.scrollIntoViewIfNeeded();
    const testId = (await button.getAttribute('data-testid'))!;
    await button.click();
    await expect(page.getByTestId('discover-added-toast')).toBeInViewport();
    await expect(page.getByTestId(testId)).toBeDisabled();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/ideia-${testInfo.project.name}-light.png` });
    await page.getByTestId('discover-open-itinerary-link').click();
    await expect(page).toHaveURL(/ideas=1/);
    await expect(page.getByTestId('idea-bank-toggle').first()).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  test('lixeira no cartão, e o "já fiz" só durante a viagem', async ({ page }) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=2027-04-18`);
    await expect(page.getByText('Fortaleza de Kalemegdan')).toBeVisible();
    await expect(page.getByRole('button', { name: /feito|concluíd|já fiz/i })).toHaveCount(0);
    const before = await deleteButtons(page).count();
    await page.getByRole('button', { name: /Fortaleza de Kalemegdan/ }).last().waitFor();
    await page
      .locator('[data-testid^="itinerary-item-delete-"][aria-label*="Kalemegdan"]')
      .click();
    await expect(deleteButtons(page)).toHaveCount(before - 1);
    await page.getByTestId('toast-undo-btn').click();
    await expect(deleteButtons(page)).toHaveCount(before);
  });

  test('previsão: avisa a chuva, oferece o Plano B e continua sem internet', async ({
    page,
  }, testInfo) => {
    await page.clock.setFixedTime('2027-04-25T09:00:00');
    let requests = 0;
    await page.route('https://api.open-meteo.com/**', (route) => {
      requests += 1;
      const time = Array.from({ length: 16 }, (_, i) =>
        new Date(Date.UTC(2027, 3, 25 + i)).toISOString().slice(0, 10),
      );
      const wet = (a: number, b: number) => time.map((d) => (d === DAY ? a : b));
      return route.fulfill({
        json: {
          daily: {
            time,
            weather_code: wet(63, 1),
            temperature_2m_max: wet(13, 21),
            temperature_2m_min: wet(8, 11),
            precipitation_probability_max: wet(90, 5),
            precipitation_sum: wet(14, 0),
            wind_speed_10m_max: wet(20, 8),
          },
        },
      });
    });
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/overview`);
    await expect(page.getByTestId(`weather-day-${DAY}`)).toContainText('90%');
    expect(requests).toBeGreaterThan(0);
    await page.getByTestId('trip-weather-card').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/tempo-${testInfo.project.name}-light.png` });

    await page.unroute('https://api.open-meteo.com/**');
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    await expect(page.getByTestId('day-weather-alert')).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/tempo-roteiro-${testInfo.project.name}-light.png`,
    });
    await page.getByTestId('day-weather-plan-b-btn').click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('dois dedos no mapa não abrem "adicionar"; um dedo parado abre', async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('mobile'), 'gesto de celular');
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    await expect(page.getByTestId('mobile-bottom-sheet')).toBeVisible();
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
    await page.waitForTimeout(1500);
    const box = (await page.getByTestId('trip-map-container').boundingBox())!;
    const a = { x: 40, y: box.y + 60 };
    const b = { x: 110, y: box.y + 110 };
    // Segundo dedo chega um pouco depois do primeiro, e os dois ficam mais que o toque longo
    await touch(page, [
      { type: 'touchStart', fingers: [a], wait: 60 },
      { type: 'touchStart', fingers: [a, b], wait: 900 },
      { type: 'touchMove', fingers: [a, { x: 130, y: b.y }], wait: 100 },
      { type: 'touchEnd', fingers: [a], wait: 900 },
      { type: 'touchEnd', fingers: [] },
    ]);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await touch(page, [
      { type: 'touchStart', fingers: [a], wait: 900 },
      { type: 'touchEnd', fingers: [] },
    ]);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('o painel do celular segue o dedo e ainda aceita clique', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('mobile'), 'gesto de celular');
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=${DAY}`);
    const sheet = page.getByTestId('mobile-bottom-sheet');
    const handle = page.getByTestId('bottom-sheet-handle');
    await expect(sheet).toHaveAttribute('data-sheet-stage', 'half');

    const drag = async (from: Finger, dy: number) => {
      const steps = [0.25, 0.5, 0.75, 1].map((f) => ({
        type: 'touchMove',
        fingers: [{ x: from.x, y: from.y + dy * f }],
        wait: 60,
      }));
      await touch(page, [
        { type: 'touchStart', fingers: [from] },
        ...steps,
        { type: 'touchEnd', fingers: [], wait: 400 },
      ]);
    };
    const grip = async () => {
      const box = (await handle.boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + 10 };
    };

    await drag(await grip(), 320);
    await expect(sheet).toHaveAttribute('data-sheet-stage', 'collapsed');
    await drag(await grip(), -330);
    await expect(sheet).toHaveAttribute('data-sheet-stage', 'half');
    // Puxando o próprio conteúdo para baixo, já no topo
    const top = await grip();
    await drag({ x: top.x, y: top.y + 130 }, 280);
    await expect(sheet).toHaveAttribute('data-sheet-stage', 'collapsed');

    await handle.click();
    await expect(sheet).toHaveAttribute('data-sheet-stage', 'half');
    await handle.click();
    await expect(sheet).toHaveAttribute('data-sheet-stage', 'full');
  });
});
