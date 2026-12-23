import { expect, test, type Page } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';

async function openDemoTrip(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByTestId('home-load-demo-btn').click();
  await expect(page).toHaveURL(/\/trips\//);
  return page.url().match(/\/trips\/([^/?]+)/)![1]!;
}

test.describe('Editar, excluir com aviso e cópia de segurança', () => {
  test('mudar o início da viagem move tudo junto, e um desfazer devolve', async ({
    page,
  }, testInfo) => {
    const tripId = await openDemoTrip(page);
    await page.getByTestId('edit-trip-btn').click();
    await expect(page.getByTestId('edit-trip-start')).toHaveValue('2027-04-17');
    await page.getByTestId('edit-trip-title').fill('Bálcãs remarcada');
    await page.getByTestId('edit-trip-start').fill('2027-04-20');
    await expect(page.getByTestId('edit-trip-end')).toHaveValue('2027-05-14');
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/editar-viagem-${testInfo.project.name}.png`,
    });
    await page.getByTestId('edit-trip-save').click();
    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bálcãs remarcada' })).toBeVisible();

    // Kalemegdan estava em 18/04
    await page.getByTestId('ribbon-day-2027-04-21').click();
    await expect(page.getByText('Fortaleza de Kalemegdan')).toBeVisible();

    await page.getByTestId('toast-undo-btn').click();
    await expect(page.getByRole('heading', { name: 'Bálcãs remarcada' })).toHaveCount(0);
    await page.goto(`/trips/${tripId}?date=2027-04-18`);
    await expect(page.getByText('Fortaleza de Kalemegdan')).toBeVisible();
  });

  test('encurtar a viagem avisa e guarda as paradas que sobram', async ({ page }) => {
    await openDemoTrip(page);
    await page.getByTestId('edit-trip-btn').click();
    await page.getByTestId('edit-trip-end').fill('2027-05-01');
    // Cidades além do novo fim precisam ser ajustadas antes de salvar
    await expect(page.getByTestId('edit-trip-outside')).toBeVisible();
    await expect(page.getByTestId('edit-trip-save')).toBeDisabled();
  });

  test('excluir a viagem pede confirmação e dá para desfazer', async ({ page }) => {
    await openDemoTrip(page);
    await page.getByTestId('edit-trip-btn').click();
    await page.getByTestId('delete-trip-btn').click();
    await page.getByTestId('confirm-cancel-btn').click();
    await expect(page.getByTestId('edit-trip-form')).toBeVisible();

    await page.getByTestId('delete-trip-btn').click();
    await page.getByTestId('confirm-accept-btn').click();
    await expect(page.getByTestId('home-load-demo-btn')).toBeVisible();
    await page.getByTestId('toast-undo-btn').click();
    await expect(page.getByText('Bálcãs e Europa Central — abr/mai 2027').first()).toBeVisible();
  });

  test('editar reserva mantém o resto, e excluir pede confirmação', async ({ page }) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/reservations`);
    await page.locator('[data-testid^="edit-reservation-"]').first().click();
    const provider = page.getByTestId('res-provider-input');
    const original = await provider.inputValue();
    const start = await page.getByTestId('res-start-input').inputValue();
    await provider.fill('Reserva corrigida');
    await page.getByTestId('res-price-input').fill('1.250,50');
    await page.getByTestId('res-submit-btn').click();
    await expect(page.getByRole('heading', { name: 'Reserva corrigida' })).toBeVisible();
    await expect(page.getByRole('heading', { name: original, exact: true })).toHaveCount(0);
    await expect(page.getByText(/1\.250,50/)).toBeVisible();

    await page.locator('[data-testid^="edit-reservation-"]').first().click();
    await expect(page.getByTestId('res-start-input')).toHaveValue(start);
    // Fim antes do início não é aceito
    await page.getByTestId('res-end-input').fill('2020-01-01T10:00');
    await expect(page.getByTestId('res-submit-btn')).toBeDisabled();
    await page.keyboard.press('Escape');

    await page.locator('[data-testid^="delete-reservation-"]').first().click();
    await page.getByTestId('confirm-accept-btn').click();
    await expect(page.getByRole('heading', { name: 'Reserva corrigida' })).toHaveCount(0);
    await page.getByTestId('toast-undo-btn').click();
    await expect(page.getByRole('heading', { name: 'Reserva corrigida' })).toBeVisible();
  });

  test('cópia de segurança salva e restaurada em um aparelho vazio', async ({ page, browser }) => {
    await openDemoTrip(page);
    await page.goto('/settings');
    const download = page.waitForEvent('download');
    await page.getByTestId('export-zip-btn').click();
    const zipPath = await (await download).path();
    await expect(page.getByTestId('last-backup')).toContainText('Última cópia');

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.goto('/settings');
    await otherPage.getByTestId('restore-zip-input').setInputFiles({
      name: 'foto.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('não é um zip'),
    });
    await expect(otherPage.getByTestId('backup-notice')).toContainText('não é uma cópia do Bordo');

    await otherPage.getByTestId('restore-zip-input').setInputFiles(zipPath);
    await expect(otherPage.getByTestId('confirm-dialog')).toContainText('Bálcãs');
    await otherPage.getByTestId('confirm-accept-btn').click();
    await expect(otherPage.getByTestId('backup-notice')).toContainText('Cópia restaurada');
    await otherPage.goto('/');
    await expect(
      otherPage.getByText('Bálcãs e Europa Central — abr/mai 2027').first(),
    ).toBeVisible();
    await other.close();
  });

  test('gasto de 15.000 é quinze mil, e apagar gasto em dinheiro devolve à carteira', async ({
    page,
  }) => {
    const tripId = await openDemoTrip(page);
    await page.goto(`/trips/${tripId}/expenses`);
    await page.getByTestId('expenses-tab-wallet').click();
    await expect(page.getByTestId('wallet-remaining-EUR')).toContainText(/455/);
    await page.getByTestId('expenses-tab-list').click();

    const chooseMethod = async (name: RegExp) => {
      const options = await page
        .getByTestId('expense-method-select')
        .locator('option')
        .allTextContents();
      await page
        .getByTestId('expense-method-select')
        .selectOption({ index: options.findIndex((text) => name.test(text)) });
    };

    await page.getByTestId('new-expense-btn').click();
    await page.getByTestId('expense-desc-input').fill('Banhos de Gellért');
    await page.getByTestId('expense-currency-select').selectOption('HUF');
    await page.getByTestId('expense-amount-input').fill('15.000');
    await expect(page.getByText(/Entendido como.*15\.000/)).toBeVisible();
    await chooseMethod(/Cartão de Crédito/i);

    // Partes que não somam o total não são gravadas
    await page.getByTestId('expense-split-mode-select').selectOption('exact');
    const firstPart = page.getByLabel(/^Parte de/).first();
    const evenPart = await firstPart.inputValue();
    await firstPart.fill('1');
    await expect(page.getByTestId('expense-split-error')).toBeVisible();
    await expect(page.getByTestId('expense-submit-btn')).toBeDisabled();
    await firstPart.fill(evenPart);
    await page.getByTestId('expense-submit-btn').click();
    const card = page.locator('[data-testid^="expense-card-"]').filter({ hasText: 'Banhos de Gellért' });
    await expect(card).toContainText(/15\.000/);

    // Dinheiro vivo: gastar 55, corrigir para 80 e apagar
    const wallet = async (expected: RegExp) => {
      await page.getByTestId('expenses-tab-wallet').click();
      await expect(page.getByTestId('wallet-remaining-EUR')).toContainText(expected);
      await page.getByTestId('expenses-tab-list').click();
    };
    await page.getByTestId('new-expense-btn').click();
    await page.getByTestId('expense-desc-input').fill('Feira');
    await page.getByTestId('expense-currency-select').selectOption('EUR');
    await page.getByTestId('expense-amount-input').fill('55');
    await chooseMethod(/Dinheiro vivo/i);
    await page.getByTestId('expense-submit-btn').click();
    await wallet(/400/);

    const cash = page.locator('[data-testid^="expense-card-"]').filter({ hasText: 'Feira' });
    await cash.getByRole('button', { name: 'Editar' }).click();
    await page.getByTestId('expense-amount-input').fill('80');
    await page.getByTestId('expense-submit-btn').click();
    await wallet(/375/);

    await cash.getByRole('button', { name: 'Excluir' }).click();
    await page.getByTestId('confirm-accept-btn').click();
    await expect(cash).toHaveCount(0);
    await wallet(/455/);
  });

  test('nova viagem: cidade não encontrada é avisada, sem posição inventada', async ({ page }) => {
    await page.route(/photon|nominatim/, (route) =>
      route.fulfill({ json: { type: 'FeatureCollection', features: [] } }),
    );
    await page.goto('/');
    await page.getByTestId('new-trip-btn').first().click();
    await page.getByTestId('wizard-title-input').fill('Teste');
    await page.getByTestId('wizard-start-date').fill('2027-06-01');
    await page.getByTestId('wizard-next-1').click();
    await page.getByTestId('wizard-city-search').fill('Xyzópolis');
    await expect(page.getByTestId('city-not-found')).toBeVisible();
  });

  test('perder a internet logo após abrir não impede de navegar', async ({ browser }) => {
    // Sem Service Worker, como nos primeiros segundos da primeira visita
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByTestId('home-load-demo-btn')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('export-zip-btn')).toBeVisible();
    await context.close();
  });
});
