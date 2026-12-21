import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/b37b909c-5d5f-4dfb-85eb-632dd624e0f8/scratch';

test.describe('Fase 1 — Roteiro, Mapa, Drag&Drop entre dias, Ctrl+Z, Offline e Convergência', () => {
  test('carrega viagem demo, arrasta item para outro dia (atualizando lista e mapa), Ctrl+Z desfaz e edita em modo avião', async ({
    page,
    context,
  }, testInfo) => {
    const projectName = testInfo.project.name;

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Minhas viagens/i })).toBeVisible();

    // Carregar viagem de demonstração Bálcãs 2027
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    await expect(page.getByText('Bálcãs e Europa Central — abr/mai 2027')).toBeVisible();

    // Ir para o dia 18/04/2027 (Belgrado: Fortaleza de Kalemegdan, Rua Knez Mihailova, Skadarlija)
    await page.getByTestId('ribbon-day-2027-04-18').click();
    await expect(page.getByText('Fortaleza de Kalemegdan')).toBeVisible();

    // Aguardar tiles iniciais do mapa e capturar visual claro
    await page.waitForTimeout(800);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase1-itinerary-${projectName}-light.png`,
    });

    // Alternar para escuro, aguardar transição CSS + estilo escuro do mapa e capturar visual
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.waitForTimeout(700);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase1-itinerary-${projectName}-dark.png`,
    });
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(300);

    // Selecionar o item "Rua Knez Mihailova" no dia 18/04 e arrastar até o carimbo do dia 19/04 na Fita!
    const sourceCard = page.locator('[data-item-title="Rua Knez Mihailova"]').first();
    await sourceCard.scrollIntoViewIfNeeded();
    await expect(sourceCard).toBeVisible();
    const dragHandle = sourceCard.locator('[data-testid^="drag-handle-"]');
    await dragHandle.scrollIntoViewIfNeeded();
    const targetDayStamp = page.getByTestId('ribbon-day-2027-04-19');
    await targetDayStamp.scrollIntoViewIfNeeded();

    const handleBox = await dragHandle.boundingBox();
    const targetBox = await targetDayStamp.boundingBox();
    expect(handleBox).not.toBeNull();
    expect(targetBox).not.toBeNull();

    // Arrastar com mouse (suporta PointerSensor nos dois viewports)
    await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y - 25, { steps: 6 });
    await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, {
      steps: 16,
    });
    await page.waitForTimeout(100);
    await page.mouse.up();

    // Confirmar que saiu do dia 18/04 e foi para o dia 19/04 (lista e pino do mapa atualizam)
    await expect(page.locator('[data-item-title="Rua Knez Mihailova"]')).toHaveCount(0);

    await targetDayStamp.click();
    await expect(page.locator('[data-item-title="Rua Knez Mihailova"]').first()).toBeVisible();

    // Desfazer com Ctrl+Z (desktop) ou botão Undo (mobile) -> deve voltar ao dia 18/04!
    if (projectName === 'desktop-1440') {
      await page.keyboard.press('Control+z');
    } else {
      await page.getByTestId('undo-btn').click();
    }
    await expect(page.locator('[data-item-title="Rua Knez Mihailova"]')).toHaveCount(0);
    await page.getByTestId('ribbon-day-2027-04-18').click();
    await expect(page.locator('[data-item-title="Rua Knez Mihailova"]').first()).toBeVisible();

    // Testar vistas alternativas Linha do tempo e Calendário
    await page.getByTestId('view-mode-timeline').click();
    await expect(page.getByTestId('itinerary-timeline-view')).toBeVisible();
    await page.getByTestId('view-mode-calendar').click();
    await expect(page.getByTestId('itinerary-calendar-view')).toBeVisible();
    await page.getByRole('button', { name: /Roteiro/i }).first().click();

    // Modo avião: desligar rede e adicionar nova parada livre offline!
    await context.setOffline(true);
    await page.getByTestId('add-item-btn').click();
    await page.getByTestId('add-tab-free').click();
    await page.getByTestId('free-item-title-input').fill('Café Offline em Belgrado');
    await page.getByTestId('free-item-submit').click();
    await expect(page.getByText('Café Offline em Belgrado')).toBeVisible();
    await context.setOffline(false);
  });

  test('dois navegadores logados na mesma conta convergem após editar offline e reconectar', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Teste de convergência roda uma vez em desktop');

    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    const sharedEmail = `sync-${Date.now()}@bordo.local`;
    const sharedPass = 'SyncSenha123!';

    // 1. Navegador A cria conta, carrega viagem demo e sincroniza
    await pageA.goto('/settings');
    await pageA.getByTestId('auth-mode-signup').click();
    await pageA.getByTestId('auth-name-input').fill('Viajante A');
    await pageA.getByTestId('auth-email-input').fill(sharedEmail);
    await pageA.getByTestId('auth-password-input').fill(sharedPass);
    await pageA.getByTestId('auth-submit-btn').click();
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-status',
      'synced',
      { timeout: 15_000 },
    );

    await pageA.getByTestId('load-demo-trip-btn').click();
    await expect(pageA).toHaveURL(/\/trips\//);
    const tripUrl = pageA.url();
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-status',
      'synced',
      { timeout: 15_000 },
    );

    // 2. Navegador B faz login na MESMA conta e puxa a mesma viagem
    await pageB.goto('/settings');
    await pageB.getByTestId('auth-email-input').fill(sharedEmail);
    await pageB.getByTestId('auth-password-input').fill(sharedPass);
    await pageB.getByTestId('auth-submit-btn').click();
    await expect(pageB.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-status',
      'synced',
      { timeout: 15_000 },
    );
    await pageB.goto(tripUrl);
    await pageB.getByTestId('ribbon-day-2027-04-18').click();
    await expect(pageB.getByText('Fortaleza de Kalemegdan')).toBeVisible();

    await pageA.getByTestId('ribbon-day-2027-04-18').click();
    await expect(pageA.getByText('Fortaleza de Kalemegdan')).toBeVisible();

    // 3. Ambos ficam OFFLINE e editam campos diferentes do MESMO item (e adicionam paradas)
    await ctxA.setOffline(true);
    await ctxB.setOffline(true);

    // Navegador A altera o TÍTULO da Fortaleza de Kalemegdan offline
    await pageA.locator('[data-item-title="Fortaleza de Kalemegdan"]').first().click();
    await pageA.getByTestId('detail-title-input').fill('Fortaleza Kalemegdan (Edit A)');
    await pageA.getByTestId('detail-save-btn').click();
    await expect(pageA.getByText('Fortaleza Kalemegdan (Edit A)')).toBeVisible();

    // Navegador B altera as NOTAS do MESMO item offline
    await pageB.locator('[data-item-title="Fortaleza de Kalemegdan"]').first().click();
    await pageB.getByTestId('detail-notes-input').fill('Nota concorrente do Navegador B!');
    await pageB.getByTestId('detail-save-btn').click();
    await expect(pageB.getByText('Nota concorrente do Navegador B!')).toBeVisible();

    // 4. Ambos reconectam e sincronizam -> devem CONVERGIR preservando título de A + nota de B!
    await ctxA.setOffline(false);
    await ctxB.setOffline(false);

    await pageA.getByTestId('sync-status-badge').click();
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-status',
      'synced',
      { timeout: 15_000 },
    );

    await pageB.getByTestId('sync-status-badge').click();
    await expect(pageB.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-status',
      'synced',
      { timeout: 15_000 },
    );

    // Puxar merge final em A também
    await pageA.getByTestId('sync-status-badge').click();
    await expect(pageA.getByTestId('sync-status-badge')).toHaveAttribute(
      'data-sync-status',
      'synced',
      { timeout: 15_000 },
    );

    // Verificar convergência idêntica em A e B: título de A E nota de B presentes nos dois!
    await expect(pageA.getByText('Fortaleza Kalemegdan (Edit A)')).toBeVisible();
    await expect(pageA.getByText('Nota concorrente do Navegador B!')).toBeVisible();

    await expect(pageB.getByText('Fortaleza Kalemegdan (Edit A)')).toBeVisible();
    await expect(pageB.getByText('Nota concorrente do Navegador B!')).toBeVisible();

    await ctxA.close();
    await ctxB.close();
  });
});
