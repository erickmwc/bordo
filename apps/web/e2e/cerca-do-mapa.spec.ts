import { expect, test } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';

test.describe('Link do Google Maps e cerca da cidade', () => {
  test('Rabat e Victoria levam o país; lugar fora da cerca fica sem link', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)![1]!;

    const abrir = async (guia: string, busca: string) => {
      await page.goto(`/trips/${tripId}/discover?country=${guia}`);
      await page.getByTestId('discover-country-select').selectOption(guia);
      await page.getByTestId('discover-search-input').fill(busca);
    };
    const consulta = async (id: string) => {
      const href = await page.getByTestId(`discover-gmaps-${id}`).getAttribute('href');
      return new URL(href!).searchParams.get('query');
    };

    await abrir('MT', 'Rabat');
    expect(await consulta('rabat')).toBe('Rabat, Malta');
    await abrir('MT', 'Victoria');
    expect(await consulta('victoria-gozo')).toBe('Victoria, Gozo, Malta');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/cerca-malta-${testInfo.project.name}.png` });

    await abrir('BA', 'Potkuk');
    await expect(page.getByTestId('discover-add-ideas-trebinje-potkuk')).toBeVisible();
    await expect(page.getByTestId('discover-gmaps-trebinje-potkuk')).toHaveCount(0);
  });
});
