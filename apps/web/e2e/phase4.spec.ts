import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/42103088-2a9c-4786-b5b7-17d6e48d5259/scratch';

/**
 * Constrói um arquivo JPEG mínimo válido contendo um segmento EXIF APP1 real
 * (header TIFF little-endian + ExifIFD com DateTimeOriginal/OffsetTimeOriginal +
 * GPSInfoIFD com latitude/longitude em graus/minutos/segundos).
 */
function buildJpegWithRealExif(params: {
  dateTimeOriginal: string; // "YYYY:MM:DD HH:MM:SS"
  lat: number;
  lng: number;
}): Buffer {
  const toDmsRationals = (decimal: number): Array<[number, number]> => {
    const abs = Math.abs(decimal);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const secScaled = Math.round((minFloat - min) * 60 * 100);
    return [
      [deg, 1],
      [min, 1],
      [secScaled, 100],
    ];
  };

  const latRef = params.lat >= 0 ? 'N' : 'S';
  const lngRef = params.lng >= 0 ? 'E' : 'W';
  const latDms = toDmsRationals(params.lat);
  const lngDms = toDmsRationals(params.lng);

  // Construir payload TIFF em buffer de 512 bytes (sobra espaço para offsets fixos)
  const tiff = Buffer.alloc(512);
  // Byte order: Little Endian ("II"), magic 42, offset para IFD0 = 8
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);

  // Layout fixo de offsets dentro do TIFF:
  // IFD0 em 8: 2 entradas (ExifIFDPointer 0x8769, GPSInfoIFDPointer 0x8825) -> 2 + 2*12 + 4 = 30 bytes (8..38)
  const exifIfdOffset = 40; // 2 entradas -> 2 + 2*12 + 4 = 30 bytes (40..70)
  const gpsIfdOffset = 80; // 4 entradas -> 2 + 4*12 + 4 = 54 bytes (80..134)
  const dateStrOffset = 150; // 20 bytes ("YYYY:MM:DD HH:MM:SS\0")
  const tzStrOffset = 180; // 7 bytes ("+00:00\0")
  const latDataOffset = 200; // 3 * 8 = 24 bytes
  const lngDataOffset = 232; // 3 * 8 = 24 bytes
  const tiffLength = 264;

  const writeIfdEntry = (
    offset: number,
    tag: number,
    type: number,
    count: number,
    valueOrOffset: number,
  ) => {
    tiff.writeUInt16LE(tag, offset);
    tiff.writeUInt16LE(type, offset + 2);
    tiff.writeUInt32LE(count, offset + 4);
    tiff.writeUInt32LE(valueOrOffset, offset + 8);
  };

  // IFD0
  tiff.writeUInt16LE(2, 8);
  writeIfdEntry(10, 0x8769, 4, 1, exifIfdOffset); // ExifIFDPointer (LONG)
  writeIfdEntry(22, 0x8825, 4, 1, gpsIfdOffset); // GPSInfoIFDPointer (LONG)
  tiff.writeUInt32LE(0, 34); // next IFD = 0

  // ExifIFD
  tiff.writeUInt16LE(2, exifIfdOffset);
  writeIfdEntry(exifIfdOffset + 2, 0x9003, 2, 20, dateStrOffset); // DateTimeOriginal (ASCII)
  writeIfdEntry(exifIfdOffset + 14, 0x9011, 2, 7, tzStrOffset); // OffsetTimeOriginal (ASCII)
  tiff.writeUInt32LE(0, exifIfdOffset + 26);

  tiff.write(`${params.dateTimeOriginal}\0`, dateStrOffset, 'ascii');
  tiff.write('+00:00\0', tzStrOffset, 'ascii');

  // GPSInfoIFD
  tiff.writeUInt16LE(4, gpsIfdOffset);
  // 0x0001 GPSLatitudeRef (ASCII count 2, embutido nos 4 bytes de valor)
  tiff.writeUInt16LE(0x0001, gpsIfdOffset + 2);
  tiff.writeUInt16LE(2, gpsIfdOffset + 4);
  tiff.writeUInt32LE(2, gpsIfdOffset + 6);
  tiff.write(`${latRef}\0\0\0`, gpsIfdOffset + 10, 'ascii');

  // 0x0002 GPSLatitude (RATIONAL count 3)
  writeIfdEntry(gpsIfdOffset + 14, 0x0002, 5, 3, latDataOffset);

  // 0x0003 GPSLongitudeRef (ASCII count 2)
  tiff.writeUInt16LE(0x0003, gpsIfdOffset + 26);
  tiff.writeUInt16LE(2, gpsIfdOffset + 28);
  tiff.writeUInt32LE(2, gpsIfdOffset + 30);
  tiff.write(`${lngRef}\0\0\0`, gpsIfdOffset + 34, 'ascii');

  // 0x0004 GPSLongitude (RATIONAL count 3)
  writeIfdEntry(gpsIfdOffset + 38, 0x0004, 5, 3, lngDataOffset);
  tiff.writeUInt32LE(0, gpsIfdOffset + 50);

  // Escrever rationals DMS
  latDms.forEach(([num, den], idx) => {
    tiff.writeUInt32LE(num, latDataOffset + idx * 8);
    tiff.writeUInt32LE(den, latDataOffset + idx * 8 + 4);
  });
  lngDms.forEach(([num, den], idx) => {
    tiff.writeUInt32LE(num, lngDataOffset + idx * 8);
    tiff.writeUInt32LE(den, lngDataOffset + idx * 8 + 4);
  });

  const exifHeader = Buffer.from('Exif\0\0', 'ascii');
  const tiffSlice = tiff.subarray(0, tiffLength);
  const app1Payload = Buffer.concat([exifHeader, tiffSlice]);
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(app1Payload.length + 2, 0);

  // JPEG mínimo válido 1x1 pixel + segmento APP1 EXIF logo após SOI (FFD8)
  const minimalJpegBody = Buffer.from(
    'ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432' +
      'ffc0000b080001000101011100' +
      'ffc40014000100000000000000000000000000000009' +
      'ffc40014100100000000000000000000000000000000' +
      'ffda0008010100003f00d2cf20ffd9',
    'hex',
  );

  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), app1Len, app1Payload, minimalJpegBody]);
}

test.describe('Fase 4 — Modo Hoje, Captura GPS, Passos Automáticos e Fotos EXIF Offline', () => {
  test('simular Budapeste 2027-04-26, validar Modo Hoje, gerar Passo > 30 min e encaixar foto EXIF em modo avião', async ({
    page,
    context,
  }, testInfo) => {
    const projectName = testInfo.project.name;

    // 1. Carregar viagem demo Bálcãs 2027
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\/([^/?]+)/);
    const tripId = page.url().match(/\/trips\/([^/?]+)/)?.[1] ?? '';
    expect(tripId).not.toBe('');

    // 2. Navegar para o Modo "Hoje"
    await page.goto(`/trips/${tripId}/today`);
    await expect(page.getByTestId('today-simulate-date-input')).toBeVisible();

    // Simular data 2027-04-26 (Budapeste)
    await page.getByTestId('today-simulate-date-input').fill('2027-04-26');
    await expect(page.getByTestId('today-active-city-badge')).toContainText('Budapeste');
    await expect(page.getByTestId('today-simulated-badge')).toBeVisible();

    // Validar próxima parada (Parlamento da Hungria) e hospedagem da noite (Callas House Budapeste)
    await expect(page.getByTestId('today-next-stop-title')).toContainText('Parlamento da Hungria');
    await expect(page.getByTestId('today-lodging-name')).toContainText('Callas House Budapeste');
    await expect(page.getByTestId('today-next-stop-go-btn')).toBeVisible();
    await expect(page.getByTestId('today-lodging-go-btn')).toBeVisible();

    // Validar acesso rápido a gasto já pré-preenchido com moeda HUF e data 2027-04-26
    await page.getByTestId('today-quick-expense-btn').click();
    await expect(page.getByTestId('expense-currency-select')).toHaveValue('HUF');
    await expect(page.getByTestId('expense-amount-input')).toBeVisible();
    // Fechar modal de gasto
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('expense-amount-input')).not.toBeVisible();

    // Captura visual inicial: Modo Hoje (claro)
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase4-today-initial-${projectName}-light.png`,
      fullPage: true,
    });

    // 3. Simular trilha GPS (> 30 min parado perto do Parlamento da Hungria) e validar geração do Passo
    await page.getByTestId('simulate-track-btn').click();
    await expect(page.getByTestId('captured-steps-list')).toBeVisible();
    const parliamentStepCard = page
      .locator('[data-testid^="captured-step-"]')
      .filter({ hasText: 'Parlamento da Hungria' })
      .first();
    await expect(parliamentStepCard).toBeVisible();
    await expect(page.getByTestId('capture-steps-count')).toContainText('1 passo');

    // 4. Ativar Modo Avião (100% offline) e importar JPEG com metadados EXIF reais (timestamp + GPS)
    await context.setOffline(true);

    const exifJpeg = buildJpegWithRealExif({
      dateTimeOriginal: '2027:04:26 08:25:00',
      lat: 47.5071,
      lng: 19.0457,
    });

    await page.getByTestId('import-photos-file-input').setInputFiles({
      name: 'parlamento-budapeste.jpg',
      mimeType: 'image/jpeg',
      buffer: exifJpeg,
    });

    // Confirmar que a foto encaixou automaticamente dentro do Passo do Parlamento da Hungria
    const stepPhotosBlock = parliamentStepCard.locator('[data-testid^="step-photos-"]');
    await expect(stepPhotosBlock).toBeVisible();
    await expect(stepPhotosBlock).toContainText('parlamento-budapeste.jpg');
    await expect(stepPhotosBlock).toContainText('EXIF GPS');

    // Salvar legenda de diário na foto encaixada
    const captionInput = stepPhotosBlock.locator('[data-testid^="photo-caption-input-"]').first();
    const captionSaveBtn = stepPhotosBlock.locator('[data-testid^="photo-caption-save-"]').first();
    await captionInput.fill('Cúpula do Parlamento sob o sol da manhã no Danúbio.');
    await captionSaveBtn.click();
    await expect(captionSaveBtn).toContainText(/Salvo/i);

    // Salvar nota de diário no passo
    const stepNoteInput = parliamentStepCard.locator('[data-testid^="step-note-input-"]');
    const stepSaveBtn = parliamentStepCard.locator('[data-testid^="step-save-btn-"]');
    await stepNoteInput.fill('Visita guiada incrível com vista do rio.');
    await stepSaveBtn.click();
    await expect(stepSaveBtn).toContainText(/Salvo/i);

    // Garantir que a distância GPS + tempo a pé traduzido aparecem corretamente (sem chave crua)
    await expect(page.getByTestId('today-next-stop-distance')).toContainText(/min a pé/i);
    await expect(page.getByTestId('today-next-stop-distance')).not.toContainText('itinerary.');

    // Captura visual completa com trilha, mapa, passo e foto EXIF (tema claro)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase4-today-capture-${projectName}-light.png`,
      fullPage: true,
    });

    // 5. Alternar para tema escuro e capturar screenshot
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase4-today-capture-${projectName}-dark.png`,
      fullPage: true,
    });

    // Restaurar online ao final e conferir fotos reais no Roteiro (Budapeste 2027-04-26)
    await context.setOffline(false);
    await page.getByTestId('theme-toggle').click();
    await page.goto(`/trips/${tripId}?date=2027-04-26`);
    const parlCard = page
      .locator('[data-testid^="itinerary-item-"]')
      .filter({ hasText: 'Parlamento da Hungria' })
      .first();
    await expect(parlCard).toBeVisible();
    await expect(parlCard.locator('img')).toBeVisible();

    // Abrir detalhes do item e confirmar capa fotográfica + controles de foto
    await parlCard.click();
    await expect(page.getByTestId('detail-place-photo-section')).toBeVisible();
    await expect(page.getByTestId('detail-place-photo-section').locator('img')).toBeVisible();
    await expect(page.getByTestId('detail-upload-photo-btn')).toBeVisible();
    await expect(page.getByTestId('detail-find-photo-btn')).toBeVisible();

    await page.waitForTimeout(600);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase4-roteiro-photos-${projectName}-light.png`,
      fullPage: false,
    });

    // Fechar drawer e testar o Autoplanejador com interesses + roteiros próximos
    await page.getByTestId('item-detail-drawer').getByRole('button', { name: 'Fechar' }).click();
    await page.getByTestId('day-auto-plan-btn').click();
    await expect(page.getByTestId('auto-plan-modal-body')).toBeVisible();
    await expect(page.getByTestId('auto-plan-preview')).toBeVisible();
    await page.getByTestId('auto-plan-interest-museums').click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/phase4-autoplan-modal-${projectName}-light.png`,
      fullPage: false,
    });
    await page.keyboard.press('Escape');
  });
});
