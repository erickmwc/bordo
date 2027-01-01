import { expect, test, type Page } from '@playwright/test';
import { markGuideRemoved, mockPlacePhotos, SCREENSHOT_DIR } from './support';

async function openDiscover(page: Page, removedGuide?: string): Promise<void> {
  await mockPlacePhotos(page);
  await page.goto('/');
  await page.getByTestId('home-load-demo-btn').click();
  await expect(page).toHaveURL(/\/trips\//);
  const tripId = page.url().match(/\/trips\/([^/?]+)/)![1]!;
  if (removedGuide) await markGuideRemoved(page, removedGuide);
  await page.goto(`/trips/${tripId}/discover`);
  await expect(page.getByTestId('discover-trip-countries')).toBeVisible();
}

test.describe('Descobrir: busca e mapa-múndi', () => {
  test('uma busca só acha país, cidade e lugar, com ou sem acento', async ({ page }) => {
    await openDiscover(page);
    const search = page.getByTestId('discover-home-search');
    const results = page.getByTestId('discover-home-results');

    await search.fill('austria');
    await expect(results).toContainText('Áustria');

    await search.fill('pecs');
    await results.getByTestId('discover-city-Pécs').click();
    await expect(page.getByTestId('city-page').getByRole('heading', { level: 2 })).toHaveText('Pécs');
    await page.getByTestId('discover-crumb-home').click();

    await search.fill('xyzxyz');
    await expect(page.getByTestId('discover-home-no-results')).toBeVisible();

    await search.fill('parlamento da hungria');
    await results.getByTestId('discover-details-budapeste-parlamento-da-hungria').click();
    await expect(page.getByTestId('discover-place-detail-modal')).toContainText('Parlamento');
  });

  test('o mapa-múndi vai do país à cidade e às atividades, sem internet', async ({
    page,
  }, testInfo) => {
    const shot = (name: string) =>
      page.screenshot({ path: `${SCREENSHOT_DIR}/mundo-${name}-${testInfo.project.name}.png` });
    await openDiscover(page);
    await page.getByTestId('discover-open-world-map').click();
    const map = page.getByTestId('discover-map-container');
    await expect(map).toHaveAttribute('data-level', 'countries');
    await expect(page.getByTestId('world-map-hint')).toBeVisible();
    await page.waitForTimeout(1500);
    await shot('globo');

    await page.getByTestId('world-map-goto').selectOption('HU');
    await expect(page.getByTestId('map-guide-preview')).toContainText('Hungria');
    await expect(map).toHaveAttribute('data-level', 'cities');

    // Aproxima no botão do próprio mapa até as atividades aparecerem
    const zoomIn = page.locator('.maplibregl-ctrl-zoom-in');
    await expect(async () => {
      await zoomIn.click();
      await expect(map).toHaveAttribute('data-level', 'places', { timeout: 1500 });
    }).toPass();
    await expect(page.getByTestId('map-guide-preview')).toHaveCount(0);
    await page.getByTestId('world-map-kind-food').click();
    await expect(page.getByTestId('world-map-kind-food')).toHaveAttribute('aria-pressed', 'true');
    await shot('atividades');

    await page.getByTestId('world-map-back').click();
    await expect(page.getByTestId('discover-home-search')).toBeVisible();
  });

  test('de perto, um país sem guia no aparelho oferece o download', async ({ page }) => {
    await openDiscover(page, 'MT');
    await page.getByTestId('discover-open-world-map').click();
    const map = page.getByTestId('discover-map-container');
    await expect(map).toHaveAttribute('data-level', 'countries');
    await page.getByTestId('world-map-goto').selectOption('MT');
    await expect(page.getByTestId('map-guide-preview')).toContainText('Malta');
    await expect(map).not.toHaveAttribute('data-level', 'countries');
    await expect(async () => {
      if ((await map.getAttribute('data-level')) !== 'places')
        await page.locator('.maplibregl-ctrl-zoom-in').click();
      await expect(page.getByTestId('world-map-download')).toBeVisible({ timeout: 1500 });
    }).toPass();
    await page.getByTestId('world-map-download').click();
    await expect(page.getByTestId('world-map-download')).toHaveCount(0);
  });
});
