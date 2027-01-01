import { expect, test } from '@playwright/test';
import { openGuide, SCREENSHOT_DIR } from './support';

test.describe('Guia da Bósnia v2 + Pontuação 0-100 (Descobrir e Autoplanejador)', () => {
  test('guia completo, 124 lugares da Bósnia, pontuação 0-100 dinâmica por mês/perfil e Autoplanejador', async ({
    page,
  }, testInfo) => {
    const projectName = testInfo.project.name;

    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)?.[1] ?? '';
    expect(tripId).not.toBe('');

    // 1. Descobrir: os 5 países da viagem primeiro, na ordem dela
    await page.goto(`/trips/${tripId}/discover`);
    const tripCards = page.getByTestId('discover-trip-countries').getByRole('button');
    await expect(tripCards.nth(4)).toBeVisible();
    await expect(tripCards.nth(0)).toContainText('Sérvia');
    await expect(tripCards.nth(1)).toContainText('Bósnia e Herzegovina');
    await expect(tripCards.nth(2)).toContainText('Hungria');
    await expect(tripCards.nth(3)).toContainText('Polônia');
    await expect(tripCards.nth(4)).toContainText('República Tcheca');

    // Sérvia (339 + mídia), Polônia (492 + mídia), Hungria (702) e República Tcheca (649 + mídia)
    const count = page.getByTestId('discover-results-count');
    await page.getByTestId('discover-trip-country-RS').click();
    await page.getByTestId('guide-tab-places').click();
    await expect(count).toContainText('339');
    await expect(page.getByTestId('discover-show-more-btn')).toBeVisible();
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/Underground/i);
    await expect(page.getByTestId('media-justwatch-link').first()).toBeVisible();
    await expect(page.getByTestId('media-goodreads-link').first()).toBeVisible();
    await expect(page.getByTestId('media-spotify-link').first()).toBeVisible();
    await expect(page.getByTestId('media-ytmusic-link').first()).toBeVisible();

    await openGuide(page, tripId, 'PL', 'cities');
    await expect(page.locator('[data-testid^="discover-region-"]')).toHaveCount(6);
    await page.getByTestId('guide-tab-places').click();
    await expect(count).toContainText('492');
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/1\. O Pianista/i);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/poland-media-tab-${projectName}-light.png`,
      fullPage: false,
    });

    await openGuide(page, tripId, 'HU');
    await expect(count).toContainText('702');
    await openGuide(page, tripId, 'CZ');
    await expect(count).toContainText('649');
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/Amadeus/i);
    await expect(page.getByTestId('media-justwatch-link').first()).toHaveAttribute(
      'href',
      /justwatch\.com\/br\/busca/,
    );
    await expect(page.getByTestId('media-trailer-link').first()).toHaveAttribute(
      'href',
      /youtube\.com\/results/,
    );
    await expect(page.getByTestId('media-goodreads-link').first()).toHaveAttribute(
      'href',
      /goodreads\.com\/search/,
    );
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/czech-media-tab-${projectName}-light.png`,
      fullPage: false,
    });

    // Cidade-base Sarajevo: 152 lugares com os arredores, menos sem os bate-voltas
    await openGuide(page, tripId, 'BA', 'cities');
    await page.getByTestId('discover-city-Sarajevo').click();
    await expect(page.getByTestId('city-page')).toContainText('Sarajevo');
    await expect(count).toContainText('152');
    await page.getByTestId('discover-include-daytrips-toggle').click();
    await expect(count).not.toContainText('152');
    // Voltar para todos da Bósnia
    await page.getByTestId('discover-crumb-country').click();
    await page.getByTestId('guide-tab-places').click();
    await expect(count).toContainText('600');

    // Capturar tela Descobrir Bósnia (claro e escuro)
    await page.waitForTimeout(600);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/bosnia-discover-${projectName}-light.png`,
      fullPage: false,
    });

    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/bosnia-discover-${projectName}-dark.png`,
      fullPage: false,
    });
    await page.getByTestId('theme-toggle').click();

    // 2. As outras partes do guia, uma por vez
    const panel = page.getByTestId('country-guide-panel');
    await page.getByTestId('guide-tab-calendar').click();
    await page.getByTestId('guide-month-5').click();
    await expect(panel).toContainText(/Maio/i);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/bosnia-guide-${projectName}-light.png`,
      fullPage: false,
    });
    await page.getByTestId('guide-tab-cities').click();
    await expect(panel).toContainText(/Herzegovina/i);
    await page.getByTestId('guide-tab-practical').click();
    await expect(panel).toContainText(/BAM/i);
    await page.getByTestId('guide-tab-food').click();
    await expect(panel).toContainText(/Ćevapi/i);
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/Terra de Ninguém/i);

    // 3. Testar sensibilidade real da nota 0-100: Lukomir em Janeiro vs Julho com carro
    await page.getByTestId('guide-tab-places').click();
    await page.getByTestId('discover-search-input').fill('Lukomir');
    await page.getByTestId('discover-preferences-toggle').click();
    await page.getByTestId('discover-profile-month-select').selectOption('1');
    await page.getByTestId('discover-filters-apply').click();
    const lukomirCard = page.getByTestId('discover-card-sarajevo-lukomir');
    await expect(lukomirCard).toBeVisible();
    await expect(lukomirCard).toContainText(/Evitar em jan/i);
    const janScoreText =
      (await page.getByTestId('discover-score-badge-sarajevo-lukomir').textContent()) ?? '';
    const janScore = Number(janScoreText.match(/(\d+)/)?.[1] ?? 100);
    expect(janScore).toBeLessThanOrEqual(42);

    // Mudar para Julho + marcar Vou de carro -> nota sobe muito!
    await page.getByTestId('discover-preferences-toggle').click();
    await page.getByTestId('discover-profile-month-select').selectOption('7');
    await page.getByTestId('discover-toggle-car').click();
    await page.getByTestId('discover-filters-apply').click();
    await page.waitForTimeout(150);
    const julScoreText =
      (await page.getByTestId('discover-score-badge-sarajevo-lukomir').textContent()) ?? '';
    const julScore = Number(julScoreText.match(/(\d+)/)?.[1] ?? 0);
    expect(julScore).toBeGreaterThanOrEqual(75);

    // Abrir modal de detalhes do lugar e validar composição da nota + dicas práticas
    await page.getByTestId('discover-details-sarajevo-lukomir').click();
    await expect(page.getByTestId('discover-place-detail-modal')).toBeVisible();
    await expect(page.getByTestId('discover-place-detail-modal')).toContainText(/Como chegamos na nota/i);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/bosnia-place-detail-${projectName}-light.png`,
      fullPage: false,
    });
    await page.keyboard.press('Escape');

    // 4. Validar Autoplanejador em Sarajevo exibindo notas 0-100 nas sugestões
    await page.goto(`/trips/${tripId}?date=2027-04-18`);
    await page.getByTestId('day-auto-plan-btn').click();
    await expect(page.getByTestId('auto-plan-modal-body')).toBeVisible();
    await expect(page.getByTestId('auto-plan-modal-body')).toContainText(/\/100/);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/bosnia-autoplan-${projectName}-light.png`,
      fullPage: false,
    });
  });

  test('nenhuma tela do Descobrir passa da largura do aparelho', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)?.[1] ?? '';

    const screens: Array<[path: string, ready: string]> = [
      ['', 'discover-trip-countries'],
      ['?guide=BA', 'guide-cities-panel'],
      ['?guide=BA&tab=practical', 'country-guide-panel'],
      ['?guide=BA&city=Sarajevo', 'discover-cards-grid'],
    ];
    for (const [path, ready] of screens) {
      await page.goto(`/trips/${tripId}/discover${path}`);
      await expect(page.getByTestId(ready)).toBeVisible();
      for (const width of [360, 390, 640, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${path || 'início'} em ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });
});
