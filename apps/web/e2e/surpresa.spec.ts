import { expect, test, type Browser, type Page } from '@playwright/test';
import { SCREENSHOT_DIR } from './support';

/**
 * Viagem surpresa do convite ao passaporte, com dois aparelhos ao mesmo tempo: quem planeja no
 * computador e quem será surpreendido no celular. O relógio do serviço é de mentira e vale para
 * todos, então cada roteiro roda uma vez só, e não uma por tamanho de tela.
 */
const SERVICE = 'http://127.0.0.1:8095/api/surpresas';
const HOUR = 3_600_000;
/** O que o passageiro não pode receber antes da revelação, nem escondido na página */
const SECRETS = /\bporto\b|livraria/i;
const PHOTO = 'public/pwa-192.png';
const PIN = '4821';
const PARTNER_PIN = '7319';

const moveClock = (body: object) =>
  fetch(`${SERVICE}/teste/relogio`, { method: 'POST', body: JSON.stringify(body) });
const dayFromToday = (days: number) => {
  const date = new Date(Date.now() + days * 24 * HOUR);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(date);
};

async function openDevice(
  browser: Browser,
  viewport: { width: number; height: number },
  colorScheme: 'light' | 'dark' = 'light',
) {
  const context = await browser.newContext({
    ...{ viewport, colorScheme, timezoneId: 'America/Recife', locale: 'pt-BR' },
  });
  await context.addInitScript(
    (theme) => localStorage.setItem('bordo_theme_preference', theme),
    colorScheme,
  );
  const page = await context.newPage();
  const received: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/surpresas/')) {
      void response.text().then(
        (text) => received.push(text),
        () => {},
      );
    }
  });
  return { page, received };
}
const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: `${SCREENSHOT_DIR}/surpresa-${name}.png`, fullPage });

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop-1440', 'cada roteiro já usa os dois tamanhos');
  return moveClock({ reset: true });
});
test.afterAll(() => moveClock({ reset: true }));

test('uma viagem surpresa inteira, sem vazar o destino', async ({ browser }) => {
  test.setTimeout(240_000);
  const host = await openDevice(browser, { width: 1440, height: 900 });
  const guest = await openDevice(browser, { width: 390, height: 844 });
  const noLeak = async () => {
    expect(guest.received.length).toBeGreaterThan(0);
    expect(guest.received.filter((text) => SECRETS.test(text))).toEqual([]);
    expect(SECRETS.exec(await guest.page.content())).toBeNull();
  };

  await test.step('quem planeja cria a surpresa e recebe o convite', async () => {
    const { page } = host;
    await page.goto('/');
    await page.getByTestId('surprise-banner').click();
    await shot(page, '01-entrada');
    await page.getByTestId('surprise-start').click();
    await page.getByTestId('setup-my-name').fill('Ana');
    await page.getByTestId('setup-partner-name').fill('Beto');
    await page.getByTestId('setup-home-city').fill('Recife');
    await page.getByTestId('setup-home-code').fill('rec');
    await page.getByLabel(/Sua parte por mês/).fill('300');
    await page.getByLabel(/A outra parte por mês/).fill('300');
    await page.getByTestId('setup-pin').fill(PIN);
    await page.getByTestId('setup-pin-again').fill(PIN);
    await shot(page, '02-criar');
    await page.getByTestId('setup-create').click();
    await expect(page.getByTestId('invite-link')).toHaveValue(/\/surpresa\/convite#/);
  });

  await test.step('o convidado entra pelo link', async () => {
    const link = await host.page.getByTestId('invite-link').inputValue();
    await host.page.keyboard.press('Escape');
    const { page } = guest;
    await page.goto(link);
    await page.getByTestId('join-pin').fill(PARTNER_PIN);
    await page.getByTestId('join-pin-again').fill(PARTNER_PIN);
    await shot(page, '03-convite-celular');
    await page.getByTestId('join-enter').click();
    await expect(page.getByText('Cartão em espera')).toBeVisible();
  });

  await test.step('a pasta recusa o PIN errado e abre com o certo', async () => {
    const { page } = host;
    await page.getByTestId('surprise-pin').fill('0000');
    await expect(page.getByText(/PIN errado/)).toBeVisible();
    await page.getByTestId('surprise-pin').fill(PIN);
    await expect(page.getByTestId('dossier')).toBeVisible();
  });

  await test.step('destino, datas e roteiro montado no Bordo', async () => {
    const { page } = host;
    await page.getByTestId('dossier-destination').fill('Porto');
    await page.getByTestId('dossier-start').fill(dayFromToday(10));
    await page.getByTestId('dossier-end').fill(dayFromToday(13));
    await page.getByTestId('dossier-departure').fill('07:30');
    await page.getByTestId('dossier-save').click();
    await page.getByTestId('linked-create').click();
    await expect(page).toHaveURL(/\/trips\//);
    await page.getByTestId('add-item-btn').first().click();
    await page.getByTestId('add-tab-free').click();
    await page.getByTestId('free-item-title-input').fill('Livraria Lello');
    await page.getByTestId('free-item-submit').click();
    await expect(page.getByText('Livraria Lello').first()).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('linked-trip')).toContainText('Porto');
    await shot(page, '04-pasta');
  });

  await test.step('a viagem lacrada não entrega o nome na tela inicial nem pelo endereço', async () => {
    const { page } = host;
    const tripUrl = await page.getByTestId('linked-open').getAttribute('href');
    await page.getByTestId('dossier-lock').click();
    await page.goto('/');
    await expect(page.getByText('Lacrada')).toBeVisible();
    await expect(page.locator('main')).not.toContainText('Porto');
    await shot(page, '05-inicio-lacrada');
    await page.goto(tripUrl!);
    await expect(page.getByTestId('surprise-unlock')).toBeVisible();
    await expect(page.locator('main')).not.toContainText('Porto');
    await page.getByTestId('surprise-pin').fill(PIN);
    await expect(page.getByText('Livraria Lello').first()).toBeVisible();
  });

  await test.step('pistas, mala, preparação e conferência do que o outro vê', async () => {
    const { page } = host;
    await page.goto('/surpresa');
    await page.getByTestId('surprise-pin').fill(PIN);
    await page.getByTestId('dossier-tab-clues').click();
    await page.getByTestId('telegram-new').click();
    await page.getByTestId('telegram-kind').selectOption('clothes');
    await page.getByTestId('telegram-text').fill('Sapato para ladeira');
    await page.getByTestId('telegram-date').fill(dayFromToday(1));
    await page.getByTestId('telegram-time').fill('00:01');
    await page.getByTestId('telegram-save').click();
    await expect(page.getByTestId('dossier-telegram')).toContainText('Agendado');
    await page.getByRole('button', { name: 'Chance de chuva' }).click();
    await page.getByTestId('packing-release').click();
    await expect(page.getByTestId('packing-editor')).toContainText('itens separados');
    await shot(page, '06-pistas');
    await page.getByTestId('dossier-tab-prepare').click();
    await page.getByTestId('mission-destination').click();
    await expect(page.getByTestId('mission-destination')).toBeChecked();
    await shot(page, '07-preparacao');
    await page.getByTestId('dossier-tab-money').click();
    await shot(page, '08-contas');
    await page.getByTestId('dossier-mirror').click();
    await expect(page.getByTestId('dossier-mirror-view')).toContainText('Confidencial');
    await expect(page.getByTestId('dossier-mirror-view')).not.toContainText('Porto');
    await shot(page, '09-espelho', false);
    await page.keyboard.press('Escape');
  });

  await test.step('o passageiro vê datas e mala, dá palpite e nada mais', async () => {
    const { page } = guest;
    await page.reload();
    await expect(page.getByTestId('surprise-countdown')).toContainText('10');
    await expect(page.getByTestId('surprise-packing')).toContainText('Guarda-chuva');
    await page.getByTestId('surprise-new-guess').click();
    await page.getByTestId('surprise-guess-input').fill('Lisboa');
    await page.getByTestId('surprise-seal-guess').click();
    await expect(page.getByTestId('sealed-guesses')).toContainText('1');
    await page.getByTestId('surprise-edit-wishes').click();
    await page.getByPlaceholder('Acampar').fill('Frio demais');
    await page.getByTestId('surprise-save-wishes').click();
    await expect(page.getByText('Frio demais')).toBeVisible();
    await expect(page.getByText('Sapato para ladeira')).toHaveCount(0);
    await shot(page, '10-bilhete-celular');
    await noLeak();
  });

  await test.step('o telegrama abre só no dia', async () => {
    await moveClock({ ms: 24 * HOUR + 60_000 });
    const { page } = guest;
    await page.reload();
    await expect(page.getByTestId('telegram-ready')).toBeVisible();
    await shot(page, '11-telegrama-celular');
    await page.getByRole('button', { name: 'Abrir sem rasgar' }).click();
    await expect(page.getByText('Sapato para ladeira')).toBeVisible();
    await noLeak();
  });

  await test.step('caixinha, cartas e ajustes', async () => {
    const { page } = guest;
    await page.getByTestId('surprise-tab-caixinha').click();
    await page.getByTestId('savings-add').click();
    await page.getByTestId('deposit-save').click();
    await expect(page.getByTestId('savings-total')).toContainText('300,00');
    await page.waitForTimeout(900);
    await shot(page, '12-caixinha-celular');
    await page.getByTestId('surprise-tab-cartas').click();
    await expect(page.getByText('Dormir até mais tarde')).toBeVisible();
    await shot(page, '13-cartas-celular');
    await page.getByTestId('surprise-tab-ajustes').click();
    await expect(page.getByText('Combinados')).toBeVisible();
    await shot(page, '14-ajustes-celular');
    await noLeak();
  });

  await test.step('a revelação: lacre, painel e roteiro no Bordo do passageiro', async () => {
    await host.page.getByTestId('dossier-tab-reveal').click();
    await shot(host.page, '15-revelar');
    await host.page.getByTestId('reveal-now').click();
    await host.page.getByTestId('confirm-accept-btn').click();
    await expect(host.page.getByText('Destino revelado')).toBeVisible();

    const { page } = guest;
    await page.getByTestId('surprise-tab-inicio').click();
    await page.reload();
    await expect(page.getByTestId('reveal')).toBeVisible();
    await expect(page.getByTestId('reveal')).not.toContainText('Porto');
    await shot(page, '16-lacre-celular', false);
    await page.getByTestId('reveal-seal').click();
    await expect(page.getByTestId('reveal-skip-scratch')).toBeVisible();
    await shot(page, '17-raspar-celular', false);
    await page.getByTestId('reveal-skip-scratch').click();
    await expect(page.getByTestId('reveal-destination')).toHaveAttribute('aria-label', 'Porto');
    await shot(page, '18-painel-celular', false);
    await page.getByRole('button', { name: 'Abrir o seu palpite' }).click();
    await expect(page.getByTestId('reveal').getByText('Não foi')).toBeVisible();
    await page.getByTestId('reveal-done').click();
    await expect(page.getByTestId('reveal')).toHaveCount(0);
    await shot(page, '19-revelada-celular');
    await page.getByTestId('surprise-open-trip').click();
    await expect(page).toHaveURL(/\/trips\//);
    await expect(page.getByText('Livraria Lello').first()).toBeVisible();
  });

  await test.step('na volta: boletim, contas, carimbo e a vez do outro', async () => {
    await moveClock({ ms: 14 * 24 * HOUR });
    const { page } = guest;
    await page.goto('/surpresa');
    for (const grade of ['surprise', 'food', 'pace', 'value']) {
      await page.getByTestId(`grade-${grade}-5`).click();
    }
    await page.getByTestId('surprise-send-report').click();
    await expect(page.getByText('Corrigir boletim')).toBeVisible();
    await page.getByTestId('surprise-photo-input').setInputFiles(PHOTO);
    await expect(page.getByTestId('surprise-photos').getByRole('img')).toBeVisible();
    await page.waitForTimeout(2500);
    await shot(page, '20-volta-celular');

    await host.page.goto('/surpresa');
    await host.page.getByTestId('surprise-pin').fill(PIN);
    await expect(host.page.getByTestId('surprise-receipt')).toContainText('300,00');
    await host.page.waitForTimeout(2500);
    await shot(host.page, '21-volta');
    await host.page.getByTestId('handover-btn').click();
    await host.page.getByTestId('confirm-accept-btn').click();
    await expect(host.page.getByTestId('handover')).toContainText('Beto');
    await shot(host.page, '22-bastao', false);
    await host.page.keyboard.press('Escape');
    await host.page.getByTestId('surprise-tab-passaporte').click();
    await expect(host.page.getByTestId('passport-page')).toContainText('Porto');
    await shot(host.page, '23-passaporte');

    // Agora a pasta é do outro
    await page.reload();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('surprise-unlock')).toBeVisible();
  });
});

test('um dia por vez, sem internet e no tema escuro', async ({ browser }) => {
  const host = await openDevice(browser, { width: 390, height: 844 }, 'dark');
  const guest = await openDevice(browser, { width: 390, height: 844 }, 'dark');
  const { page } = host;
  const call = async (
    method: string,
    route: string,
    body?: object,
    token?: string,
    dossier?: string,
  ) => {
    const response = await fetch(`${SERVICE}${route}`, {
      method,
      body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${token}`, 'X-Bordo-Pasta': dossier ?? '' },
    });
    expect(response.ok, `${method} ${route}: ${response.status}`).toBe(true);
    return (await response.json()) as Record<string, string>;
  };

  // O primeiro roteiro já passou pelos formulários: aqui a dupla nasce pelo serviço
  const space = await call('POST', '/espacos', {
    ...{
      myName: 'Ana',
      partnerName: 'Beto',
      homeCity: 'Recife',
      homeCode: 'REC',
      pin: PIN,
      iAmHost: true,
    },
    ...{ tripsPerYear: 1, deadlineDay: 10, currency: 'BRL', timeZone: 'America/Recife' },
    ...{ myMonthly: 0, partnerMonthly: 0 },
  });
  const mine = await call('POST', '/convites', {}, space.token);
  for (const [device, invite] of [
    [page, mine.invite],
    [guest.page, space.invite],
  ] as const) {
    await device.goto(`/surpresa/convite#${invite}`);
    await device.getByTestId('join-pin').fill(device === page ? PIN : PARTNER_PIN);
    if (device !== page) await device.getByTestId('join-pin-again').fill(PARTNER_PIN);
    await device.getByTestId('join-enter').click();
    await expect(device.getByTestId('surprise-tab-inicio')).toBeVisible();
  }

  await test.step('planeja pelo celular, com um dia de cada vez', async () => {
    await page.getByTestId('surprise-pin').fill(PIN);
    await page.getByTestId('dossier-destination').fill('Porto');
    await page.getByTestId('dossier-start').fill(dayFromToday(2));
    await page.getByTestId('dossier-end').fill(dayFromToday(4));
    await page.getByTestId('dossier-save').click();
    await page.getByTestId('itinerary-daily').check();
    await page.getByTestId('linked-create').click();
    for (const [day, title] of ['Livraria Lello', 'Passeio de barco'].entries()) {
      await page.getByTestId('add-item-btn').first().click();
      await page.getByTestId('add-tab-free').click();
      await page.getByTestId('add-item-day-select').selectOption(dayFromToday(2 + day));
      await page.getByTestId('free-item-title-input').fill(title);
      await page.getByTestId('free-item-submit').click();
      await expect(page.getByTestId('free-item-submit')).toHaveCount(0);
    }
    await page.goBack();
    const hints = page.getByPlaceholder('Leve roupa de banho');
    await expect(hints).toHaveCount(3);
    await hints.nth(1).fill('Leve casaco');
    await hints.nth(1).blur();
    await shot(page, '30-pasta-escuro');
  });

  await test.step('sem internet a viagem lacrada abre com o PIN e recusa outro', async () => {
    const trip = await page.getByTestId('linked-open').getAttribute('href');
    await page.getByTestId('dossier-lock').click();
    await page.context().setOffline(true);
    await page.goto('/');
    await expect(page.getByText('Lacrada')).toBeVisible();
    await shot(page, '31-inicio-escuro');
    await page.goto(trip!);
    await page.getByTestId('surprise-pin').fill('1111');
    await expect(page.getByText(/PIN errado/)).toBeVisible();
    await page.getByTestId('surprise-pin').fill(PIN);
    await expect(page.getByText('Livraria Lello').first()).toBeVisible();
    await page.context().setOffline(false);
  });

  await test.step('revelada, a viagem chega só com o que já foi liberado', async () => {
    await page.goto('/surpresa');
    await page.getByTestId('surprise-pin').fill(PIN);
    await page.getByTestId('dossier-tab-reveal').click();
    await shot(page, '32-revelar-escuro');
    await page.getByTestId('reveal-now').click();
    await page.getByTestId('confirm-accept-btn').click();
    await expect(page.getByText('Destino revelado')).toBeVisible();

    const phone = guest.page;
    await phone.reload();
    await phone.getByTestId('reveal-seal').click();
    // Raspa com o dedo, de um lado ao outro
    const box = (await phone.getByTestId('reveal-scratch').boundingBox())!;
    await phone.mouse.move(box.x + 2, box.y + 10);
    await phone.mouse.down();
    for (let y = 10; y < box.height; y += 24) {
      await phone.mouse.move(box.x + box.width - 2, box.y + y, { steps: 12 });
      await phone.mouse.move(box.x + 2, box.y + y + 12, { steps: 12 });
    }
    await phone.mouse.up();
    await expect(phone.getByTestId('reveal-destination')).toBeVisible();
    await phone.getByTestId('reveal-done').click();
    await expect(phone.getByTestId('surprise-trip')).toContainText('Lacrado');
    await shot(phone, '33-dias-escuro');
    expect(guest.received.filter((text) => /livraria|barco/i.test(text))).toEqual([]);
  });

  await test.step('à meia-noite o primeiro dia abre, e o aviso do segundo só perto dele', async () => {
    const phone = guest.page;
    await moveClock({ ms: 48 * HOUR });
    await phone.reload();
    await phone.getByTestId('surprise-open-trip').click();
    await expect(phone.getByText('Livraria Lello').first()).toBeVisible();
    expect(guest.received.filter((text) => /barco/i.test(text))).toEqual([]);

    await phone.context().setOffline(true);
    await phone.goto('/surpresa');
    await expect(phone.getByTestId('surprise-stale')).toBeVisible();
    await expect(phone.getByTestId('surprise-trip')).toBeVisible();
    await phone.context().setOffline(false);
  });
});
