import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/b37b909c-5d5f-4dfb-85eb-632dd624e0f8/scratch';

// PDF mínimo válido (1 página com texto "Bordo Voucher Offline")
const MINIMAL_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 300 144]/Parent 2 0 R/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length 53>>stream\nBT /F1 18 Tf 24 80 Td (Bordo Voucher Offline OK) Tj ET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000309 00000 n \ntrailer<</Size 6/Root 1 0 R>>\nstartxref\n412\n%%EOF',
  'utf-8',
);

test.describe('Fase 2 — Saúde, Reservas, Documentos Offline, Checklists e Mapa Offline de Budapeste', () => {
  test('alerta de Praga aparece e some ao cadastrar hospedagem, PDF abre offline e mapa de Budapeste funciona sem rede', async ({
    page,
    context,
  }, testInfo) => {
    const projectName = testInfo.project.name;

    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const match = page.url().match(/\/trips\/([^/?]+)/);
    const tripId = match?.[1] ?? '';
    expect(tripId).not.toBe('');

    // 1. Painel de Saúde: verificar alerta "Noite sem hospedagem em Praga (2027-05-07)"
    await page.goto(`/trips/${tripId}/overview`);
    await expect(page.getByTestId('health-alert-missing_lodging')).toBeVisible();
    await expect(page.getByText(/Noite sem hospedagem em Praga/i)).toBeVisible();

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase2-overview-${projectName}-light.png`,
      fullPage: true,
    });

    // 2. Clicar em "Corrigir" -> pré-preenche hospedagem em Praga e resolve o alerta!
    await page.getByTestId('fix-alert-missing_lodging').click();
    await expect(page).toHaveURL(/\/reservations/);
    await expect(page.getByTestId('res-provider-input')).toBeVisible();
    await page.getByTestId('res-provider-input').fill('Hotel Old Town Praga');
    await page.getByTestId('res-code-input').fill('PRG-FIX-0705');
    await page.getByTestId('res-submit-btn').click();
    await expect(page.getByText('Hotel Old Town Praga')).toBeVisible();

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase2-reservations-${projectName}-light.png`,
      fullPage: true,
    });

    // Voltar para Visão Geral e confirmar que o alerta de Praga SUMIU!
    await page.goto(`/trips/${tripId}/overview`);
    await expect(page.getByTestId('health-alert-missing_lodging')).toHaveCount(0);
    await expect(page.getByText('24 de 24 noites cobertas')).toBeVisible();

    // 3. Checklists: verificar checklist Schengen carregado + adicionar modelo Mala
    await page.goto(`/trips/${tripId}/checklists`);
    await expect(
      page.getByRole('heading', { name: 'Documentos para o espaço Schengen' }),
    ).toBeVisible();
    await page.getByTestId('template-luggage').click();
    await expect(page.getByRole('heading', { name: 'Mala', exact: true })).toBeVisible();

    // 4. Documentos offline: subir PDF real, desligar a rede e abrir em tela cheia offline!
    await page.goto(`/trips/${tripId}/documents`);
    await page.getByTestId('upload-doc-btn').click();
    await page.getByTestId('doc-file-input').setInputFiles({
      name: 'voucher-budapeste.pdf',
      mimeType: 'application/pdf',
      buffer: MINIMAL_PDF_BUFFER,
    });
    await page.getByTestId('doc-title-input').fill('Voucher Callas House Budapeste');
    await page.getByTestId('doc-local-only-checkbox').check();
    await page.getByTestId('doc-submit-btn').click();
    await expect(page.getByText('Voucher Callas House Budapeste')).toBeVisible();

    // 5. Mapas Offline: baixar pacote REAL de Budapeste via services/tiles (go-pmtiles)
    if (projectName === 'desktop-1440') {
      await page.goto(`/trips/${tripId}/offline-maps`);
      await expect(page.getByTestId('offline-city-card-Budapeste')).toBeVisible();

      // Estimar tamanho via dry-run
      await page.getByTestId('estimate-city-Budapeste').click();
      await expect(page.getByText(/Budapeste:\s*\d/i)).toBeVisible({ timeout: 25_000 });

      // Baixar pacote .pmtiles real de Budapeste para o OPFS
      await page.getByTestId('download-city-Budapeste').click();
      await expect(page.getByTestId('offline-ready-Budapeste')).toBeVisible({ timeout: 60_000 });

      await page.screenshot({
        path: `${SCREENSHOT_DIR}/phase2-offline-maps-desktop-light.png`,
        fullPage: true,
      });

      // Ir para o Roteiro no dia 26/04/2027 (Budapeste), DESLIGAR A REDE e validar mapa offline real!
      await page.goto(`/trips/${tripId}?date=2027-04-26`);
      await expect(page.getByText('Parlamento da Hungria')).toBeVisible();

      await context.setOffline(true);
      await expect(page.getByTestId('map-offline-banner')).toContainText(
        /Offline: mapa de Budapeste disponível/i,
        { timeout: 15_000 },
      );
      await expect(page.getByTestId('trip-map-container')).toHaveAttribute(
        'data-map-provider',
        'offline_pmtiles',
        { timeout: 15_000 },
      );

      // Aguardar tiles vetoriais do OPFS renderizarem com nomes de ruas de Budapeste!
      await page.waitForTimeout(2000);
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/phase2-budapest-offline-map-desktop-light.png`,
      });

      // Alternar para escuro offline e capturar também!
      await page.getByTestId('theme-toggle').click();
      await page.waitForTimeout(1000);
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/phase2-budapest-offline-map-desktop-dark.png`,
      });
      await page.getByTestId('theme-toggle').click();

      // Ainda SEM REDE: navegar para Documentos e abrir o PDF anexado offline!
      await page.getByRole('link', { name: /Documentos/i }).first().click();
      await expect(page.getByText('Voucher Callas House Budapeste')).toBeVisible();
      await page.locator('[data-testid^="open-doc-"]').first().click();
      await expect(page.getByTestId('document-fullscreen-viewer')).toBeVisible();
      await expect(page.getByTestId('offline-pdf-iframe')).toHaveAttribute('src', /^blob:/);
      await page.getByTestId('close-doc-viewer').click();

      await context.setOffline(false);
    } else {
      // No mobile 390px: testar abertura offline do PDF também e capturar screenshot escuro
      await context.setOffline(true);
      await page.locator('[data-testid^="open-doc-"]').first().click();
      await expect(page.getByTestId('document-fullscreen-viewer')).toBeVisible();
      await expect(page.getByTestId('offline-pdf-iframe')).toHaveAttribute('src', /^blob:/);
      await page.getByTestId('close-doc-viewer').click();
      await context.setOffline(false);

      await page.getByTestId('theme-toggle').click();
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/phase2-documents-${projectName}-dark.png`,
        fullPage: true,
      });
    }
  });
});
