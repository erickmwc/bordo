import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/b37b909c-5d5f-4dfb-85eb-632dd624e0f8/scratch';

test.describe('Fase 0 — Fundação, Tema, Conta PocketBase e PWA Offline', () => {
  test('abre /design, alterna tema, cria conta no PocketBase e funciona offline após recarregar', async ({
    page,
    context,
  }, testInfo) => {
    const projectName = testInfo.project.name;

    await page.goto('/design');
    await expect(page.getByRole('heading', { name: /Design System/i })).toBeVisible();

    // Captura visual tema claro
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase0-design-${projectName}-light.png`,
      fullPage: true,
    });

    // Alternar para tema escuro
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase0-design-${projectName}-dark.png`,
      fullPage: true,
    });

    // Voltar para claro e ir para Configurações
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.getByTestId('nav-settings').click();
    await expect(page).toHaveURL(/\/settings$/);

    // Criar conta real no PocketBase (apenas no projeto desktop para evitar duplicação desnecessária)
    if (projectName === 'desktop-1440') {
      const uniqueEmail = `fase0-${Date.now()}@bordo.local`;
      await page.getByTestId('auth-mode-signup').click();
      await page.getByTestId('auth-name-input').fill('Erick Teste');
      await page.getByTestId('auth-email-input').fill(uniqueEmail);
      await page.getByTestId('auth-password-input').fill('SenhaSegura123!');
      await page.getByTestId('auth-submit-btn').click();

      await expect(page.getByText(new RegExp(uniqueEmail))).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('sync-status-badge')).toHaveAttribute(
        'data-sync-status',
        'synced',
        { timeout: 15_000 },
      );

      // Alterar moeda de casa para EUR
      await page.getByTestId('home-currency-select').selectOption('EUR');
      await expect(page.getByTestId('home-currency-select')).toHaveValue('EUR');

      // Aguardar Service Worker estar ativo e controlar a página
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready;
        }
      });
      // Recarregar uma vez online para o SW assumir controle da aba
      await page.reload();
      await expect(page.getByTestId('home-currency-select')).toHaveValue('EUR');

      // Desligar internet (modo avião) e recarregar a página!
      await context.setOffline(true);
      await page.reload();
      await expect(page.getByRole('heading', { name: /Configurações/i })).toBeVisible();
      await expect(page.getByTestId('home-currency-select')).toHaveValue('EUR');
      await expect(page.getByTestId('sync-status-badge')).toHaveAttribute(
        'data-sync-status',
        'offline',
      );
      await context.setOffline(false);
    }
  });
});
