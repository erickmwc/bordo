import { expect, test } from '@playwright/test';
import { openGuide, SCREENSHOT_DIR } from './support';

test.describe('Link do Google Maps e cerca da cidade', () => {
  test('lugares de Rabat e Victoria levam a cidade e o país; lugar fora da cerca fica sem link', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)![1]!;

    const abrir = async (guia: string, busca: string, id: string) => {
      await openGuide(page, tripId, guia);
      await page.getByTestId('discover-search-input').fill(busca);
      await page.getByTestId(`discover-details-${id}`).click();
      await expect(page.getByTestId('discover-place-detail-modal')).toBeVisible();
    };
    const consulta = async (id: string) => {
      const href = await page.getByTestId(`discover-gmaps-${id}`).getAttribute('href');
      return new URL(href!).searchParams.get('query');
    };

    await abrir('MT', 'Catacumbas', 'catacumbas-de-sao-paulo');
    expect(await consulta('catacumbas-de-sao-paulo')).toMatch(/, Rabat, Malta$/);
    await abrir('MT', 'Cittadella', 'cittadella');
    expect(await consulta('cittadella')).toMatch(/Victoria, Gozo, Malta$/);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/cerca-malta-${testInfo.project.name}.png` });

    await abrir('BA', 'Potkuk', 'trebinje-potkuk');
    await expect(page.getByTestId('discover-gmaps-trebinje-potkuk')).toHaveCount(0);
  });
});
