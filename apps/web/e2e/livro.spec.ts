import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { mockPlacePhotos, publishTestMap, SCREENSHOT_DIR } from './support';

const CAMERA_MARK = 'LOCALIZACAO-DA-CAMERA';

/** Foto grande de verdade, com um bloco de metadados da câmera que não pode chegar ao livro. */
async function cameraPhoto(page: Page, width: number, height: number, hue: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h, color]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w!;
      canvas.height = h!;
      const ctx = canvas.getContext('2d')!;
      const sky = ctx.createLinearGradient(0, 0, 0, h!);
      sky.addColorStop(0, `hsl(${color} 60% 70%)`);
      sky.addColorStop(1, `hsl(${color} 45% 30%)`);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w!, h!);
      return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!;
    },
    [width, height, hue],
  );
  const jpeg = Buffer.from(base64, 'base64');
  const payload = Buffer.from(`Exif\0\0${CAMERA_MARK}`);
  const header = Buffer.from([0xff, 0xe1, 0, payload.length + 2]);
  return Buffer.concat([jpeg.subarray(0, 2), header, payload, jpeg.subarray(2)]);
}

test.describe('Livro de Bordo', () => {
  // O mapa de ruas da internet não pode decidir o resultado dos testes
  test.beforeEach(({ page }) => page.route(/tiles\.openfreemap\.org/, (route) => route.abort()));

  test('viagem sem nada vivido explica de onde vem o livro', async ({ page }) => {
    await mockPlacePhotos(page);
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripUrl = new URL(page.url()).pathname;
    await page.goto(`${tripUrl}/overview`);
    await page.getByTestId('book-card').getByRole('link').click();
    await expect(page.getByTestId('book-empty')).toBeVisible();
  });

  test('monta em modo avião, salva e abre fora do app sem buscar nada', async ({
    page,
    context,
    browser,
  }, testInfo) => {
    const project = testInfo.project.name;
    await mockPlacePhotos(page);
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripUrl = new URL(page.url()).pathname;

    // Um dia vivido em Budapeste: passo com texto, duas fotos e um arquivo que não é foto
    await page.goto(`${tripUrl}/today`);
    await page.getByTestId('today-simulate-date-input').fill('2027-04-26');
    // A simulação usa a próxima parada: só vale depois que o dia carregou
    await expect(page.getByTestId('today-next-stop-title')).toContainText('Parlamento da Hungria');
    await page.getByTestId('simulate-track-btn').click();
    const stepCard = page.locator('[data-testid^="captured-step-"]').first();
    await expect(stepCard).toContainText('Parlamento da Hungria');
    await stepCard
      .locator('[data-testid^="step-note-input-"]')
      .fill('Vista do rio <b>linda</b>.\nVoltaríamos.');
    await stepCard.locator('[data-testid^="step-save-btn-"]').click();
    await expect(stepCard.locator('[data-testid^="step-save-btn-"]')).toContainText('Salvo');
    await page.getByTestId('import-photos-file-input').setInputFiles([
      { name: 'danubio.jpg', mimeType: 'image/jpeg', buffer: await cameraPhoto(page, 4000, 3000, 200) },
      { name: 'cupula.jpg', mimeType: 'image/jpeg', buffer: await cameraPhoto(page, 3000, 4000, 20) },
      { name: 'formato-estranho.heic', mimeType: 'image/heic', buffer: Buffer.from('não é imagem') },
    ]);
    await expect(page.locator('[data-testid^="captured-photo-"]')).toHaveCount(3);
    const caption = page.locator('[data-testid^="captured-photo-"]', { hasText: 'danubio.jpg' });
    await caption.locator('input').fill('O Danúbio pela manhã');
    await caption.getByRole('button', { name: 'Salvar' }).click();
    await expect(caption.getByRole('button', { name: 'Salvo!' })).toBeVisible();

    await context.setOffline(true);
    await page.locator('a[href$="/overview"]:visible').or(page.getByTestId('mobile-nav-more')).first().click();
    if (project.startsWith('mobile')) await page.locator('a[href$="/overview"]:visible').click();
    await page.getByTestId('book-card').getByRole('link').click();

    await page.getByTestId('book-title-input').fill('Nossa viagem à Hungria & além');
    await page.getByTestId('book-dedication-input').fill('Para a vó Lúcia.');
    await page.getByTestId('book-day-open-2027-04-26').click();
    await expect(page.locator('[data-testid^="book-photo-"]')).toHaveCount(3);
    await expect(page.locator('[data-testid^="book-photo-"]').last()).toContainText('formato-estranho');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/livro-escolhas-${project}.png`, fullPage: true });

    await page.getByTestId('book-build-btn').click();
    await expect(page.getByTestId('book-ready')).toBeVisible();
    await expect(page.getByTestId('book-unreadable')).toContainText('formato-estranho.heic');
    // Sem internet e sem mapa baixado, o livro sai do mesmo jeito e a tela explica o que faltou
    await expect(page.getByTestId('book-cities-without-map')).toContainText('Budapeste');
    const preview = page.frameLocator('[data-testid="book-preview"]');
    await expect(preview.getByRole('heading', { level: 1 })).toHaveText('Nossa viagem à Hungria & além');

    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(300);
    // Uma cidade só: mapa sem rota nem botão
    await expect(preview.getByRole('img', { name: 'Mapa da rota: Budapeste' })).toBeVisible();
    await expect(preview.locator('.replay')).toHaveCount(0);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/livro-pronto-${project}-escuro.png`, fullPage: true });

    const download = page.waitForEvent('download');
    await page.getByTestId('book-save-btn').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('livro-de-bordo-nossa-viagem-a-hungria-alem.html');
    const path = testInfo.outputPath(file.suggestedFilename());
    await file.saveAs(path);

    // Privacidade: nem reservas, nem localização da câmera
    const html = readFileSync(path, 'utf-8');
    expect(html).not.toContain('Callas House');
    const images = [...html.matchAll(/data:image\/jpeg;base64,([^"]+)/g)].map((m) =>
      Buffer.from(m[1]!, 'base64'),
    );
    expect(images).toHaveLength(3); // a capa repete uma das duas fotos
    for (const image of images) expect(image.includes(CAMERA_MARK)).toBe(false);

    // Outro navegador, sem o app, sem internet e sem JavaScript
    const reader = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
      viewport: page.viewportSize(),
    });
    const book = await reader.newPage();
    const requests: string[] = [];
    book.on('request', (r) => {
      if (!r.url().startsWith('data:')) requests.push(r.url());
    });
    await book.goto(pathToFileURL(path).href);
    await expect(book.getByRole('heading', { name: 'Parlamento da Hungria' })).toBeVisible();
    await expect(book.getByText('Vista do rio <b>linda</b>.')).toBeVisible();
    await expect(book.getByText('O Danúbio pela manhã')).toBeVisible();
    await expect(book.getByText('Para a vó Lúcia.')).toBeVisible();
    const photo = book.locator('.photos img').first();
    await expect(photo).toHaveAttribute('width', /^(1280|960)$/);
    expect((await photo.boundingBox())!.width).toBeGreaterThan(100);
    expect(requests).toHaveLength(1);
    await book.screenshot({ path: `${SCREENSHOT_DIR}/livro-arquivo-${project}.png`, fullPage: true });
    await reader.close();

    // Versão para imprimir, ainda em modo avião
    await page.getByTestId('book-build-print-btn').click();
    await expect(page.getByTestId('book-print-btn')).toBeEnabled();
    await expect(page).toHaveTitle('livro-de-bordo-nossa-viagem-a-hungria-alem');
    const printHtml = await page.getByTestId('book-preview').evaluate(async (frame) => {
      const { contentWindow, src } = frame as HTMLIFrameElement;
      contentWindow!.print = () => document.body.setAttribute('data-printed', src);
      return (await fetch(src)).text();
    });
    await page.getByTestId('book-print-btn').click();
    await expect(page.locator('body')).toHaveAttribute('data-printed', /^blob:/);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/livro-imprimir-${project}.png`, fullPage: true });

    const printPath = testInfo.outputPath('imprimir.html');
    writeFileSync(printPath, printHtml);
    const paper = await browser.newPage();
    await paper.goto(pathToFileURL(printPath).href);
    const pdf = (await paper.pdf({ preferCSSPageSize: true })).toString('latin1');
    expect(pdf.match(/\/Type \/Page\b/g)!.length).toBeGreaterThanOrEqual(4);
    expect(new Set(pdf.match(/\/MediaBox \[[^\]]+\]/g))).toEqual(
      new Set(['/MediaBox [0 0 594.95996 841.91998]']),
    );
    // A capa e as duas fotos do dia
    expect(pdf.match(/\/Subtype \/Image\b/g)).toHaveLength(3);
    await paper.emulateMedia({ media: 'print' });
    for (const row of await paper.locator('.row').all()) {
      await expect(row).toHaveCSS('break-inside', 'avoid');
    }
    await paper.close();

    // As escolhas continuam lá ao voltar
    await context.setOffline(false);
    await page.goto(`${tripUrl}/book`);
    await expect(page.getByTestId('book-dedication-input')).toHaveValue('Para a vó Lúcia.');
  });

  test('o mapa desenha a rota ao rolar e pelo botão, sem JavaScript', async ({
    page,
    browser,
  }, testInfo) => {
    await mockPlacePhotos(page);
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripUrl = new URL(page.url()).pathname;
    await page.goto(`${tripUrl}/today`);
    for (const [date, city] of [
      ['2027-04-18', 'Belgrado'],
      ['2027-04-26', 'Budapeste'],
      ['2027-05-06', 'Praga'],
    ] as const) {
      await page.getByTestId('today-simulate-date-input').fill(date);
      await expect(page.getByTestId('today-active-city-badge')).toContainText(city);
      await page.getByTestId('simulate-track-btn').click();
      await expect(page.locator('[data-testid^="captured-step-"]').first()).toBeVisible();
    }

    await page.goto(`${tripUrl}/book`);
    await page.getByTestId('book-build-btn').click();
    await expect(page.getByTestId('book-ready')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByTestId('book-save-btn').click();
    const path = testInfo.outputPath('livro.html');
    await (await download).saveAs(path);

    const reader = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
      viewport: page.viewportSize(),
    });
    const book = await reader.newPage();
    await book.goto(pathToFileURL(path).href);
    const map = book.getByRole('img', { name: 'Mapa da rota: Belgrado, Budapeste, Praga' });
    const lastLeg = map.locator('.leg').last();
    const drawn = () =>
      lastLeg.evaluate((leg) => 1 - Number.parseFloat(getComputedStyle(leg).strokeDashoffset));

    await expect(map.locator('.leg')).toHaveCount(2);
    await expect.poll(drawn).toBe(0);
    await book.locator('.contents').scrollIntoViewIfNeeded();
    await book.locator('#c1').scrollIntoViewIfNeeded();
    await expect.poll(drawn).toBe(1);

    for (let press = 0; press < 2; press += 1) {
      await book.locator('.replay:visible').click();
      expect(await drawn()).toBeLessThan(0.5);
      await expect.poll(drawn).toBe(1);
    }
    await map.screenshot({ path: `${SCREENSHOT_DIR}/livro-mapa-${testInfo.project.name}.png` });

    // Impresso, o mapa sai com a rota inteira
    await book.evaluate(() => window.scrollTo(0, 0));
    await book.emulateMedia({ media: 'print' });
    expect(await drawn()).toBe(1);
    await reader.close();
  });

  test('o mapa de ruas usa o mapa baixado, sem internet, e a trilha só entra se pedida', async ({
    page,
    context,
  }, testInfo) => {
    await mockPlacePhotos(page);
    await publishTestMap(page);
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripUrl = new URL(page.url()).pathname;
    await page.goto(`${tripUrl}/offline-maps`);
    await page.getByTestId('download-city-Budapeste').click();
    await expect(page.getByTestId('offline-ready-Budapeste')).toBeVisible();

    await page.goto(`${tripUrl}/today`);
    await page.getByTestId('today-simulate-date-input').fill('2027-04-26');
    const nextStop = page.getByTestId('today-next-stop-title');
    await expect(nextStop).toContainText('Parlamento da Hungria');
    await page.getByTestId('simulate-track-btn').click();
    await expect(page.locator('[data-testid^="captured-step-"]').first()).toBeVisible();
    await page.getByTestId('today-next-stop-done-btn').click();
    await expect(nextStop).not.toContainText('Parlamento da Hungria');
    const second = await nextStop.innerText();
    await page.getByTestId('today-next-stop-done-btn').click();
    await expect(nextStop.filter({ hasText: second })).toHaveCount(0);

    await page.goto(`${tripUrl}/book`);
    await expect(page.getByTestId('book-city-maps')).toBeChecked();
    await expect(page.getByTestId('book-show-trail')).not.toBeChecked();
    await context.setOffline(true);
    await page.getByTestId('book-build-btn').click();
    await expect(page.getByTestId('book-ready')).toBeVisible();
    await expect(page.getByTestId('book-cities-without-map')).toHaveCount(0);

    const preview = page.frameLocator('[data-testid="book-preview"]');
    const streets = preview.locator('.city-map');
    await expect(streets.getByRole('img', { name: /Mapa de ruas de Budapeste/ })).toHaveAttribute(
      'width',
      '600',
    );
    await expect(streets).toContainText('OpenStreetMap');
    await expect(streets.locator('.trail')).toHaveCount(0);
    const pinCount = await streets.locator('.place').count();
    expect(pinCount).toBeGreaterThanOrEqual(2);
    await expect(preview.locator('.pin').first()).toHaveText('1');
    // Ruas de verdade, e não um fundo liso
    const colors = await streets.locator('img').evaluate(async (node) => {
      const image = node as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const pen = canvas.getContext('2d')!;
      pen.drawImage(image, 0, 0);
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      const seen = new Set<number>();
      for (let i = 0; i < data.length; i += 4) {
        seen.add(((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4));
      }
      return { width: canvas.width, count: seen.size };
    });
    expect(colors.width).toBe(1200);
    expect(colors.count).toBeGreaterThan(20);

    await page.getByTestId('book-show-trail').check();
    await page.getByTestId('book-build-btn').click();
    await expect(streets.locator('.trail')).toHaveCount(1);
    await streets.locator('img').evaluate((image) => (image as HTMLImageElement).decode());
    await page.waitForTimeout(500);
    await streets.screenshot({ path: `${SCREENSHOT_DIR}/livro-ruas-${testInfo.project.name}.png` });

    await page.getByTestId('book-city-maps').uncheck();
    await expect(page.getByTestId('book-show-trail')).toHaveCount(0);
    await page.getByTestId('book-build-btn').click();
    await expect(page.getByTestId('book-ready')).toBeVisible();
    await expect(streets).toHaveCount(0);
  });

  test('quando a viagem acaba, o livro ganha destaque', async ({ page }, testInfo) => {
    await mockPlacePhotos(page);
    await page.clock.setFixedTime(new Date('2027-05-20T12:00:00'));
    await page.goto('/');
    await page.getByTestId('home-load-demo-btn').click();
    await expect(page).toHaveURL(/\/trips\//);
    const tripUrl = new URL(page.url()).pathname;
    for (const screen of ['today', 'overview']) {
      await page.goto(`${tripUrl}/${screen}`);
      const card = page.getByTestId('book-card');
      await expect(card).toHaveCount(1);
      await expect(card).toHaveAttribute('data-highlighted', 'true');
      await expect(card).toBeInViewport();
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/livro-convite-${screen}-${testInfo.project.name}.png`,
      });
    }
    await page.getByTestId('book-card').getByRole('link').click();
    await expect(page).toHaveURL(/\/book$/);
  });
});
