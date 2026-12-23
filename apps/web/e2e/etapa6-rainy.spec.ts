import { expect, test } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';


test.describe('Etapa 6 (Guias Offline Sob Demanda) + Dia Gêmeo de Chuva', () => {
  test('gerencia pacotes por país com SHA-256 sem quebrar paradas e executa Dia Gêmeo de Chuva 100% offline', async ({
    page,
    context,
  }, testInfo) => {
    const projectName = testInfo.project.name;

    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)?.[1] ?? '';
    expect(tripId).not.toBe('');

    // 1. Descobrir: selo único de prontidão offline + Gerenciador de Guias por País
    await page.goto(`/trips/${tripId}/discover`);
    await expect(page.getByTestId('discover-offline-ready-pill')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('discover-offline-ready-pill')).toContainText(
      /Pronto para usar sem internet/i,
    );

    await page.getByTestId('discover-offline-guides-btn').click();
    await expect(page.getByTestId('offline-guides-modal')).toBeVisible();
    await expect(page.getByTestId('offline-guides-ready-banner')).toBeVisible();

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/etapa6-offline-guides-${projectName}-light.png`,
      fullPage: false,
    });

    // Remover guia da Bósnia (BA): deve liberar espaço e avisar que as paradas do roteiro continuam intactas
    await page.getByTestId('offline-pack-remove-BA').click();
    await expect(page.getByTestId('offline-guides-removed-notice')).toBeVisible();
    await expect(page.getByTestId('offline-guides-removed-notice')).toContainText(
      /Liberou .*parada\(s\) continuam intactas no roteiro/i,
    );

    // Rebaixar Bósnia (BA) com validação SHA-256 -> selo pronto para usar sem internet volta!
    await page.getByTestId('offline-pack-download-BA').click();
    await expect(page.getByTestId('offline-guides-ready-banner')).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');

    // 2. Ativar MODO AVIÃO (100% offline!) e testar Dia Gêmeo de Chuva em Sarajevo
    // 2027-04-22 tem Teleférico do Monte Trebević (15:00 + 30 BAM) -> protegido com aviso "Mantido · Leve capa"!
    await page.goto(`/trips/${tripId}?date=2027-04-22`);
    await expect(page.getByTestId('day-rainy-plan-btn')).toBeVisible();

    // As telas só abrem sem internet depois que o app terminou de se guardar no aparelho
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);

    await page.getByTestId('day-rainy-plan-btn').click();
    await expect(page.getByTestId('rainy-day-modal-body')).toBeVisible();
    // Teleférico do Monte Trebević (horário marcado + ingresso pago + ao ar livre) deve mostrar aviso de capa
    await expect(page.getByTestId('rainy-day-modal-body')).toContainText(/Mantido · Leve capa/i);
    // Baščaršija sem flag indoor confirmada não deve ser tratada como coberta!
    await expect(page.getByTestId('rainy-day-modal-body')).toContainText(
      /Não sabemos se é coberto/i,
    );
    await page.keyboard.press('Escape');

    // 3. Ir para 2027-04-23 (Sarajevo com Bastião Amarelo ao ar livre flexível) — ainda em MODO AVIÃO!
    await page.goto(`/trips/${tripId}?date=2027-04-23`);
    await expect(page.getByText(/Bastião Amarelo/i).first()).toBeVisible();

    await page.getByTestId('day-rainy-plan-btn').click();
    await expect(page.getByTestId('rainy-day-modal-body')).toBeVisible();
    await expect(page.getByTestId('rainy-window-now')).toBeVisible();
    await expect(page.getByTestId('rainy-window-afternoon')).toBeVisible();
    await expect(page.getByTestId('rainy-window-full_day')).toBeVisible();

    // Deve propor mover Bastião Amarelo e oferecer sugestões cobertas próximas com motivo humano
    await expect(page.getByTestId('rainy-day-modal-body')).toContainText(/Bastião Amarelo/i);
    await expect(page.getByTestId('rainy-day-modal-body')).toContainText(/Coberto/i);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/etapa6-rainy-modal-${projectName}-light.png`,
      fullPage: false,
    });

    // Aplicar Plano B em 1 toque
    await page.getByTestId('rainy-apply-btn').click();
    await expect(page.getByTestId('rainy-day-modal-body')).toBeHidden();

    // Faixa fixa persistente aparece no dia
    await expect(page.getByTestId('rainy-plan-b-active-banner')).toBeVisible();
    await expect(page.getByTestId('rainy-plan-b-active-banner')).toContainText(
      /Plano B de chuva ativo/i,
    );

    // Capturar no tema escuro também
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(200);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/etapa6-rainy-active-${projectName}-dark.png`,
      fullPage: false,
    });
    await page.getByTestId('theme-toggle').click();

    // 4. Recarregar a página AINDA EM MODO AVIÃO -> faixa fixa precisa sobreviver!
    await page.reload();
    await expect(page.getByTestId('rainy-plan-b-active-banner')).toBeVisible();

    // 5. Abrir Modo "Hoje" offline na data simulada 2027-04-23 -> faixa fixa aparece lá também!
    await page.goto(`/trips/${tripId}/today`);
    await page.getByTestId('today-simulate-date-input').fill('2027-04-23');
    await expect(page.getByTestId('today-rainy-plan-b-banner')).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/etapa6-today-rainy-banner-${projectName}-light.png`,
      fullPage: false,
    });

    // 6. Voltar ao original em 1 toque no Modo "Hoje" (em modo avião!)
    await page.getByTestId('today-rainy-plan-b-revert-btn').click();
    await expect(page.getByTestId('today-rainy-plan-b-banner')).toBeHidden();

    // Confirmar que Bastião Amarelo voltou intacto para 2027-04-23!
    await expect(page.getByText(/Bastião Amarelo/i).first()).toBeVisible();

    await context.setOffline(false);
  });
});
