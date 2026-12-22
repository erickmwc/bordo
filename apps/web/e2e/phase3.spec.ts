import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/b1bcae29-cf35-43c2-a0c5-0b1ae0f1bb59/scratch';

test.describe('Fase 3 — Gastos, Câmbio Honesto e Aba Descobrir Offline', () => {
  test('lote de câmbio, gasto HUF no cartão + EUR no dinheiro vivo, conciliação com fatura, acerto e Descobrir offline', async ({
    page,
    context,
  }, testInfo) => {
    const projectName = testInfo.project.name;
    const isDesktop = projectName === 'desktop-1440';

    // 1. Abrir app e carregar viagem de demonstração (também pré-aquece os 5 catálogos offline)
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const match = page.url().match(/\/trips\/([^/?]+)/);
    const tripId = match?.[1] ?? '';
    expect(tripId).not.toBe('');

    // Garantir que o cache de recomendações no Dexie foi aquecido antes do teste offline
    await page.waitForTimeout(1200);

    // 2. Ir para a tela de Gastos
    await page.goto(`/trips/${tripId}/expenses`);
    await expect(page.getByRole('heading', { name: /Gastos e câmbio honesto/i })).toBeVisible();
    await expect(page.getByText('Ingressos Parlamento da Hungria')).toBeVisible();

    // Captura visual: Lançamentos (claro)
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase3-expenses-list-${projectName}-light.png`,
      fullPage: true,
    });

    // 3. Carteira de câmbio: conferir saldo inicial (455 EUR) e registrar novo lote de 200 EUR por 1200 BRL
    await page.getByTestId('expenses-tab-wallet').click();
    await expect(page.getByTestId('wallet-remaining-EUR')).toContainText(/455/);

    await page.getByTestId('add-currency-lot-btn').click();
    await page.getByTestId('lot-amount-input').fill('200');
    await page.getByTestId('lot-currency-select').selectOption('EUR');
    await page.getByTestId('lot-paid-input').fill('1200');
    await page.getByTestId('lot-paid-currency-select').selectOption('BRL');
    await expect(page.getByTestId('lot-effective-rate-preview')).toContainText(/6,00/);
    await page.getByTestId('lot-notes-input').fill('Segundo lote teste E2E');
    await page.getByTestId('lot-submit-btn').click();

    // Saldo deve somar para 655 EUR
    await expect(page.getByTestId('wallet-remaining-EUR')).toContainText(/655/);

    // 4. Lançar gasto em HUF no Cartão de Crédito (BRL)
    await page.getByTestId('expenses-tab-list').click();
    await page.getByTestId('new-expense-btn').click();
    await page.getByTestId('expense-amount-input').fill('10000');
    await page.getByTestId('expense-currency-select').selectOption('HUF');
    await page.getByTestId('expense-desc-input').fill('Café New York Budapeste');
    // Selecionar o cartão de crédito BRL (primeira opção real)
    const methodOptions = await page
      .getByTestId('expense-method-select')
      .locator('option')
      .allTextContents();
    const creditOptIdx = methodOptions.findIndex((txt) => /Cartão de Crédito/i.test(txt));
    expect(creditOptIdx).toBeGreaterThan(0);
    await page.getByTestId('expense-method-select').selectOption({ index: creditOptIdx });
    await expect(page.getByTestId('expense-conversion-preview')).toBeVisible();
    await page.getByTestId('expense-submit-btn').click();

    await expect(page.getByText('Café New York Budapeste')).toBeVisible();

    // 5. Lançar gasto em EUR no Dinheiro vivo (abate automaticamente da carteira de câmbio!)
    await page.getByTestId('new-expense-btn').click();
    await page.getByTestId('expense-amount-input').fill('55');
    await page.getByTestId('expense-currency-select').selectOption('EUR');
    await page.getByTestId('expense-desc-input').fill('Almoço em espécie Sarajevo');
    const cashOptIdx = methodOptions.findIndex((txt) => /Dinheiro vivo/i.test(txt));
    expect(cashOptIdx).toBeGreaterThan(0);
    await page.getByTestId('expense-method-select').selectOption({ index: cashOptIdx });
    await expect(page.getByTestId('expense-conversion-preview')).toContainText(/carteira de câmbio/i);
    await page.getByTestId('expense-submit-btn').click();

    await expect(page.getByText('Almoço em espécie Sarajevo')).toBeVisible();

    // Conferir na carteira que 55 EUR foram abatidos (655 -> 600 EUR)
    await page.getByTestId('expenses-tab-wallet').click();
    await expect(page.getByTestId('wallet-remaining-EUR')).toContainText(/600/);

    // 6. Confirmar valor da fatura no gasto em HUF e validar "% acima da referência"
    await page.getByTestId('expenses-tab-list').click();
    const cafeCard = page
      .locator('[data-testid^="expense-card-"]')
      .filter({ hasText: 'Café New York Budapeste' })
      .first();
    await cafeCard.locator('[data-testid^="confirm-statement-btn-"]').click();

    // Preencher valor cobrado ~5% acima da referência (ex.: 190 BRL garante acima de qualquer cotação HUF)
    await page.getByTestId('statement-amount-input').fill('190.00');
    await expect(page.getByTestId('statement-diff-badge')).toContainText(
      /acima da cotação de referência/i,
    );
    await page.getByTestId('statement-confirm-btn').click();

    await expect(cafeCard.locator('[data-testid^="expense-diff-label-"]')).toContainText(
      /acima da cotação de referência/i,
    );

    // 7. Validar Relatórios: Orçado x Gasto, Custo do câmbio por meio e Acerto de contas
    await page.getByTestId('expenses-tab-reports').click();
    await expect(page.getByTestId('report-budget-vs-actual')).toBeVisible();
    await expect(page.getByTestId('report-exchange-cost-card')).toBeVisible();
    await expect(page.getByTestId('exchange-cost-row-0')).toBeVisible();
    await expect(page.getByTestId('report-settlement-card')).toBeVisible();
    await expect(page.getByTestId('settlement-transfer-0')).toBeVisible();

    // Captura visual: Relatórios (claro + escuro)
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase3-expenses-reports-${projectName}-light.png`,
      fullPage: true,
    });

    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase3-expenses-reports-${projectName}-dark.png`,
      fullPage: true,
    });
    await page.getByTestId('theme-toggle').click();

    // 8. Modo avião (OFFLINE): abrir aba Descobrir via navegação interna, filtrar Budapeste e Praga,
    // adicionar um lugar ao roteiro e confirmar que aparece no dia e no mapa!
    await context.setOffline(true);

    if (isDesktop) {
      await page.getByRole('link', { name: 'Descobrir' }).first().click();
    } else {
      await page.getByTestId('mobile-nav-more').click();
      await page.getByRole('link', { name: 'Descobrir' }).first().click();
    }

    await expect(page).toHaveURL(/\/discover/);
    await expect(page.getByRole('heading', { name: /Descobrir lugares/i })).toBeVisible();
    await expect(page.getByTestId('discover-attribution-footer')).toContainText(/Wikidata \(CC0/i);
    await expect(page.getByTestId('discover-attribution-footer')).toContainText(/Wikipedia \(CC BY-SA/i);

    // Filtrar por Praga para validar o filtro tcheco
    await page.getByTestId('discover-city-select').selectOption('Praga');
    await expect(page.getByTestId('discover-cards-grid').locator('[data-testid^="discover-card-"]').first()).toBeVisible();

    // Filtrar por Budapeste
    await page.getByTestId('discover-city-select').selectOption('Budapeste');
    const firstBudapestCard = page
      .getByTestId('discover-cards-grid')
      .locator('[data-testid^="discover-card-"]')
      .first();
    await expect(firstBudapestCard).toBeVisible();
    const chosenPlaceName = (await firstBudapestCard.locator('h3').textContent())?.trim() ?? '';
    expect(chosenPlaceName.length).toBeGreaterThan(2);

    // Captura visual: Descobrir Lista (claro + escuro)
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase3-discover-list-${projectName}-light.png`,
      fullPage: true,
    });

    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase3-discover-list-${projectName}-dark.png`,
      fullPage: true,
    });
    await page.getByTestId('theme-toggle').click();

    // Alternar para visualização Mapa
    await page.getByTestId('discover-view-map').click();
    await expect(page.getByTestId('discover-map-container')).toBeVisible();
    await page.getByTestId('discover-view-list').click();

    // Adicionar o lugar de Budapeste ao dia 2027-04-28 do roteiro
    await firstBudapestCard.locator('[data-testid^="discover-add-itinerary-"]').click();
    await page.getByTestId('discover-day-select').selectOption('2027-04-28');
    await page.getByTestId('discover-confirm-add-btn').click();

    await expect(page.getByTestId('discover-added-toast')).toContainText(chosenPlaceName);

    // Ir para o roteiro no dia escolhido e confirmar que o lugar aparece na lista do dia e no mapa!
    await page.getByTestId('discover-open-itinerary-link').click();
    await expect(page).toHaveURL(/date=2027-04-28/);
    await expect(page.getByText(chosenPlaceName).first()).toBeVisible();
    await expect(page.locator('[data-testid^="map-pin-"]').first()).toBeVisible();

    await context.setOffline(false);
  });
});
