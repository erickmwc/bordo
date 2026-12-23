import { expect, test, type Page } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';

async function openDemoTrip(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByTestId('home-load-demo-btn').click();
  await expect(page).toHaveURL(/\/trips\//);
  return page.url().match(/\/trips\/([^/?]+)/)![1]!;
}

const toMinutes = (label: string) => {
  const [, h = '0', m = '0'] = label.match(/(?:(\d+)h)?(\d+)?/) ?? [];
  return Number(h) * 60 + Number(m);
};

test.describe('Local certo no mapa e tempo do dia', () => {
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

  test('completar o dia respeita o ritmo, e o roteiro mostra a mesma conta', async ({
    page,
  }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}?date=2027-04-26`);
    await page.getByTestId('day-auto-plan-btn').click();
    await page.getByTestId('auto-plan-scope-day').click();
    const load = page.getByTestId('auto-plan-load-2027-04-26');
    const before = toMinutes((await load.innerText()).split(' de ')[0]!);
    await page.getByTestId('auto-plan-fill-btn').click();
    await expect(page.getByTestId('auto-plan-remove-suggestion').first()).toBeVisible();

    const text = (await load.innerText()).trim();
    expect(text).toMatch(/ de 7h30$/);
    const after = toMinutes(text.split(' de ')[0]!);
    expect(after).toBeGreaterThan(before);
    expect(after).toBeGreaterThanOrEqual(360);
    expect(after).toBeLessThanOrEqual(450);
    await load.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/completar-dia-${testInfo.project.name}.png`,
    });

    await page.getByTestId('auto-plan-apply-btn').click();
    await expect(page.getByTestId('auto-plan-modal-body')).toHaveCount(0);
    await expect(page.getByTestId('day-load-badge')).toContainText(text);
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
