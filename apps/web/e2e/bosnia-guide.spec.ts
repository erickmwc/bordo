import { expect, test } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';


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

    // 1. Abrir Descobrir e validar banner multi-guias com TODOS os 5 países (BA, RS, HU, PL, CZ) e paginação
    await page.goto(`/trips/${tripId}/discover`);
    await expect(page.getByTestId('discover-country-guide-banner')).toBeVisible();
    await expect(page.getByTestId('discover-open-country-guide-BA')).toBeVisible();
    await expect(page.getByTestId('discover-open-country-guide-RS')).toBeVisible();
    await expect(page.getByTestId('discover-open-country-guide-HU')).toBeVisible();
    await expect(page.getByTestId('discover-open-country-guide-PL')).toBeVisible();
    await expect(page.getByTestId('discover-open-country-guide-CZ')).toBeVisible();
    await expect(page.getByTestId('discover-show-more-btn')).toBeVisible();
    await expect(page.getByTestId('discover-scoring-panel')).toBeVisible();

    // Validar Sérvia (339 + mídia), Polônia (492 + mídia), Hungria (702 + mídia) e República Tcheca (649 + mídia!)
    await page.getByTestId('discover-country-select').selectOption('RS');
    await expect(page.getByTestId('discover-results-count')).toContainText('339');
    await page.getByTestId('discover-open-country-guide-btn').click();
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/Underground/i);
    await expect(page.getByTestId('media-justwatch-link').first()).toBeVisible();
    await expect(page.getByTestId('media-goodreads-link').first()).toBeVisible();
    await expect(page.getByTestId('media-spotify-link').first()).toBeVisible();
    await expect(page.getByTestId('media-ytmusic-link').first()).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('discover-country-select').selectOption('PL');
    await expect(page.getByTestId('discover-results-count')).toContainText('492');
    await expect(page.getByTestId('discover-country-guide-banner')).toContainText(/6 regiões/i);
    await page.getByTestId('discover-open-country-guide-btn').click();
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/1\. O Pianista/i);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/poland-media-tab-${projectName}-light.png`,
      fullPage: false,
    });
    await page.keyboard.press('Escape');

    await page.getByTestId('discover-country-select').selectOption('HU');
    await expect(page.getByTestId('discover-results-count')).toContainText('702');
    await page.getByTestId('discover-country-select').selectOption('CZ');
    await expect(page.getByTestId('discover-results-count')).toContainText('649');
    await page.getByTestId('discover-open-country-guide-btn').click();
    await expect(page.getByTestId('guide-tab-media')).toBeVisible();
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
    await page.keyboard.press('Escape');

    // Filtrar Bósnia e Herzegovina expandida e confirmar 600 lugares
    await page.getByTestId('discover-country-select').selectOption('BA');
    await expect(page.getByTestId('discover-results-count')).toContainText('600');

    // Filtrar cidade-base Sarajevo e confirmar os 152 lugares (incluindo arredores/bairros)
    await page.getByTestId('discover-city-select').selectOption('Sarajevo');
    await expect(page.getByTestId('discover-results-count')).toContainText('152');
    await expect(page.getByTestId('discover-include-daytrips-toggle')).toBeVisible();
    await page.getByTestId('discover-include-daytrips-toggle').click();
    await expect(page.getByTestId('discover-results-count')).not.toContainText('152');
    // Voltar para todos da Bósnia
    await page.getByTestId('discover-include-daytrips-toggle').click();
    await page.getByTestId('discover-city-select').selectOption('all');
    await expect(page.getByTestId('discover-results-count')).toContainText('600');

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

    // 2. Abrir o Guia Completo da Bósnia e navegar pelas 5 abas (incluindo Filmes, livros e música!)
    await page.getByTestId('discover-open-country-guide-btn').click();
    await expect(page.getByTestId('country-guide-modal')).toBeVisible();
    await page.getByTestId('guide-month-5').click();
    await expect(page.getByTestId('country-guide-modal')).toContainText(/Maio/i);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/bosnia-guide-modal-${projectName}-light.png`,
      fullPage: false,
    });

    await page.getByTestId('guide-tab-regions').click();
    await expect(page.getByTestId('country-guide-modal')).toContainText(/Herzegovina/i);
    await page.getByTestId('guide-tab-practical').click();
    await expect(page.getByTestId('country-guide-modal')).toContainText(/BAM/i);
    await page.getByTestId('guide-tab-food').click();
    await expect(page.getByTestId('country-guide-modal')).toContainText(/Ćevapi/i);
    await page.getByTestId('guide-tab-media').click();
    await expect(page.getByTestId('guide-media-panel')).toContainText(/Terra de Ninguém/i);

    await page.keyboard.press('Escape');

    // 3. Testar sensibilidade real da nota 0-100: Lukomir em Janeiro vs Julho com carro
    await page.getByTestId('discover-search-input').fill('Lukomir');
    await page.getByTestId('discover-profile-month-select').selectOption('1');
    const lukomirCard = page.getByTestId('discover-card-sarajevo-lukomir');
    await expect(lukomirCard).toBeVisible();
    await expect(lukomirCard).toContainText(/Evitar em jan/i);
    const janScoreText =
      (await page.getByTestId('discover-score-badge-sarajevo-lukomir').textContent()) ?? '';
    const janScore = Number(janScoreText.match(/(\d+)/)?.[1] ?? 100);
    expect(janScore).toBeLessThanOrEqual(42);

    // Mudar para Julho + marcar Vou de carro -> nota sobe muito!
    await page.getByTestId('discover-profile-month-select').selectOption('7');
    await page.getByTestId('discover-toggle-car').click();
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

  test('a faixa dos guias cabe em qualquer largura, mesmo com mais países', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)?.[1] ?? '';
    await page.goto(`/trips/${tripId}/discover`);

    const banner = page.getByTestId('discover-country-guide-banner');
    await expect(page.getByTestId('discover-open-country-guide-RS')).toBeVisible();

    const expectBannerToFit = async (label: string) => {
      for (const width of [390, 640, 1024, 1200, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const { textWidth, overflow } = await banner.evaluate((el) => {
          const rights = [...el.querySelectorAll('button')].map(
            (button) => button.getBoundingClientRect().right,
          );
          return {
            textWidth: el.firstElementChild?.getBoundingClientRect().width ?? 0,
            overflow: Math.max(...rights) - el.getBoundingClientRect().right,
          };
        });
        expect(overflow, `${label}, ${width}px: botão fora da faixa`).toBeLessThanOrEqual(0);
        expect(textWidth, `${label}, ${width}px: texto espremido`).toBeGreaterThanOrEqual(300);
      }
    };

    await expectBannerToFit('guias de hoje');

    // Simula o app com o triplo de guias
    await banner.evaluate((el) => {
      const list = el.lastElementChild;
      const buttons = [...(list?.children ?? [])];
      for (const button of [...buttons, ...buttons]) list?.append(button.cloneNode(true));
    });
    await expectBannerToFit('com mais guias');
  });
});
