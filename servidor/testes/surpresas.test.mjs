import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { openStore } from '../surpresas/banco.mjs';
import { createLimiter } from '../surpresas/limites.mjs';
import { createService } from '../surpresas/index.mjs';
import * as R from '../surpresas/regras.mjs';

const DAY = 86_400_000;
const TIME_ZONE = 'America/Recife';
const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')}`;
const unlimited = { take: () => true, clean() {} };
const servers = [];
after(() => {
  for (const { server, store } of servers) {
    server.close();
    server.closeAllConnections();
    store.close();
  }
});

async function start(options = {}) {
  const service = createService({
    dir: mkdtempSync(path.join(tmpdir(), 'surpresas-')),
    testClock: true,
    limiter: unlimited,
    ...options,
  });
  servers.push(service);
  await new Promise((resolve) => service.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${service.server.address().port}/api/surpresas`;

  async function call(method, route, { body, token, folder, headers } = {}) {
    const res = await fetch(base + route, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(folder && { 'X-Bordo-Pasta': folder }),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, data: res.status === 204 ? null : await res.json() };
  }
  const as = (token) => ({
    folder: null,
    async unlock(pin) {
      const res = await call('POST', '/dossie/abrir', { token, body: { pin } });
      if (res.status === 200) this.folder = res.data.dossierToken;
      return res;
    },
    send(method, route, body) {
      return call(method, route, { token, folder: this.folder, body });
    },
    async ok(method, route, body) {
      const res = await this.send(method, route, body);
      assert.equal(res.status, 200, `${method} ${route}: ${JSON.stringify(res.data)}`);
      return res.data;
    },
    async refused(code, method, route, body) {
      const res = await this.send(method, route, body);
      assert.equal(res.data.erro, code, `${method} ${route} → ${res.status} ${JSON.stringify(res.data)}`);
    },
  });
  const advance = (ms) => call('POST', '/teste/relogio', { body: { ms } });
  return { ...service, call, as, advance };
}

const NEW_SPACE = {
  ...{ homeCity: 'Recife', homeCode: 'rec', tripsPerYear: 1, deadlineDay: 28 },
  ...{ currency: 'BRL', timeZone: TIME_ZONE },
  ...{ myName: 'Ana', partnerName: 'Beto', myMonthly: 20000, partnerMonthly: 15000 },
  ...{ pin: '1234', iAmHost: true },
};

/** Casal pronto: Ana organiza (PIN 1234, pasta aberta) e Beto é surpreendido (PIN 4321). */
async function startCouple() {
  const service = await start();
  const created = await service.call('POST', '/espacos', { body: NEW_SPACE });
  assert.equal(created.status, 200);
  const joined = await service.call('POST', '/convites/aceitar', {
    body: { invite: created.data.invite, pin: '4321' },
  });
  const host = service.as(created.data.token);
  const guest = service.as(joined.data.token);
  await host.unlock('1234');
  const today = (await guest.ok('GET', '/estado')).view.today;
  return { ...service, host, guest, today };
}

const SECRETS = {
  destination: 'Budapeste Secreta',
  code: 'BUD',
  notes: 'anotacao-secreta',
  expense: 'hotel-secreto',
  hint: 'dica-secreta-do-dia',
  telegram: 'pista-secreta',
  place: 'parlamento-secreto',
};

/** Manda o roteiro como o aparelho do anfitrião faz: dizendo de qual viagem é. */
async function sendItinerary(host, body) {
  const { roundId } = await host.ok('GET', '/estado');
  await host.refused('outraViagem', 'PUT', '/roteiro', { ...body, roundId: 'outra' });
  return host.ok('PUT', '/roteiro', { ...body, roundId });
}

function itineraryFor(startDate, mode, startMs) {
  const part = (date, offset) => ({
    date,
    releaseAt: date ? startMs + offset * DAY : null,
    hintAt: date ? startMs + offset * DAY - DAY / 2 : null,
    rows: { places: [{ id: `p${offset}`, name: `${SECRETS.place}-${offset}` }] },
  });
  return {
    ...{ mode, tripId: 'viagem-1', title: 'titulo-secreto', digest: 'x' },
    parts: [part(null, 9), part(startDate, 0), part(R.addDays(startDate, 1), 1)],
    expenses: [{ description: SECRETS.expense, amount: 5000, category: 'lodging' }],
  };
}

test('o passageiro não recebe nada do segredo antes da revelação', async () => {
  const { host, guest, today, advance } = await startCouple();
  const startDate = R.addDays(today, 30);
  const { destination, code, notes } = SECRETS;
  await host.ok('PUT', '/dossie', {
    ...{ destination, code, notes, departureTime: '05:40' },
    ...{ startDate, endDate: R.addDays(startDate, 2) },
  });
  await host.ok('POST', '/dossie/gastos', { description: SECRETS.expense, amount: 999, category: 'food' });
  await host.ok('PUT', '/dossie/avisos', { date: startDate, text: SECRETS.hint });
  await sendItinerary(host, itineraryFor(startDate, 'daily', Date.now() + 30 * DAY));
  await host.ok('POST', '/dossie/telegramas', {
    ...{ kind: 'free', text: SECRETS.telegram, photo: PHOTO },
    ...{ opensOn: R.addDays(startDate, -3), opensAt: '08:00' },
  });
  await host.ok('POST', '/dossie/revelar', { mode: 'schedule', date: startDate, time: '05:00' });
  await guest.ok('POST', '/palpites', { text: 'palpite-lacrado' });
  const photoId = (await host.ok('GET', '/dossie')).telegrams[0].content.photoId;

  const routes = ['/estado', '/caixinha', '/cartas', '/passaporte', '/ajustes'];
  const forbidden = [...Object.values(SECRETS), 'titulo-secreto', 'viagem-1', photoId, 'palpite-lacrado', 'revealOn'];
  const check = async (when) => {
    for (const route of routes) {
      const body = JSON.stringify(await guest.ok('GET', route));
      for (const secret of forbidden) assert.ok(!body.includes(secret), `${when}: ${route} mostra ${secret}`);
    }
    for (const [method, route] of [
      ...[['GET', '/dossie'], ['GET', '/dossie/espelho'], ['PUT', '/dossie'], ['POST', '/dossie/revelar']],
      ...[['PUT', '/roteiro'], ['POST', '/dossie/abrir'], ['POST', '/dossie/encerrar']],
    ]) {
      const res = await guest.send(method, route, method === 'GET' ? undefined : { pin: '4321' });
      assert.equal(res.status, 403, `${when}: ${method} ${route}`);
    }
    assert.equal((await guest.send('GET', '/roteiro')).data.erro, 'aindaLacrado');
    assert.equal((await guest.send('GET', `/fotos/${photoId}`)).status, 404);
  };

  await check('longe da viagem');
  const far = (await guest.ok('GET', '/estado')).view;
  assert.equal(far.boarding, null);
  assert.deepEqual(far.telegrams, [], 'antes dos 15 dias nem a existência do telegrama aparece');

  await advance(16 * DAY);
  await check('na reta final');
  const near = (await guest.ok('GET', '/estado')).view;
  assert.equal(near.phase, 'finalStretch');
  assert.equal(near.boarding, '05:40');
  assert.equal(near.telegrams.length, 1);
  assert.equal(near.telegrams[0].content, null);
  await guest.refused('aindaLacrado', 'POST', `/telegramas/${near.telegrams[0].id}/abrir`);

  // Nem o anfitrião lê o palpite, e "ver como o passageiro" é a tela dele, sem nada a mais
  assert.ok(!JSON.stringify(await host.ok('GET', '/dossie')).includes('palpite-lacrado'));
  assert.deepEqual(await host.ok('GET', '/dossie/espelho'), near);
});

test('telegrama abre só na hora, e a foto só depois de aberto', async () => {
  const { host, guest, today, advance } = await startCouple();
  const startDate = R.addDays(today, 20);
  const dates = { destination: 'Lisboa', startDate, endDate: R.addDays(startDate, 3) };
  const telegram = { kind: 'weather', text: 'frio', min: 12, max: 3, photo: PHOTO, opensAt: '00:00' };
  await host.refused('semDatas', 'POST', '/dossie/telegramas', { ...telegram, opensOn: startDate });
  await host.ok('PUT', '/dossie', dates);
  await host.refused('pistaCedo', 'POST', '/dossie/telegramas', { ...telegram, opensOn: R.addDays(startDate, -16) });
  await host.refused('pistaTarde', 'POST', '/dossie/telegramas', { ...telegram, opensOn: R.addDays(startDate, 1) });
  await host.refused('semHoraDeSaida', 'POST', '/dossie/telegramas', { ...telegram, kind: 'time', opensOn: startDate });
  await host.refused('fotoInvalida', 'POST', '/dossie/telegramas', { ...telegram, photo: 'data:image/jpeg;base64,AAAA', opensOn: startDate });
  await host.refused('linkInvalido', 'POST', '/dossie/telegramas', { ...telegram, link: 'javascript:alert(1)', opensOn: startDate });
  await host.ok('POST', '/dossie/telegramas', { ...telegram, opensOn: R.addDays(startDate, -10) });

  await advance(10 * DAY + 60_000);
  const state = await guest.ok('GET', '/estado');
  assert.ok(state.notices.some((n) => n.kind === 'telegrams' && n.count === 1));
  const { id } = state.view.telegrams[0];
  await guest.ok('POST', `/telegramas/${id}/abrir`);
  const { content } = (await guest.ok('GET', '/estado')).view.telegrams[0];
  assert.equal(content.min, 3, 'mínima e máxima trocadas são postas na ordem');
  assert.equal(content.max, 12);
  assert.equal((await guest.ok('GET', `/fotos/${content.photoId}`)).photo, PHOTO);
});

test('roteiro dia a dia: cada dia só sai do servidor quando chega', async () => {
  const { host, guest, today, advance } = await startCouple();
  const dates = { destination: 'Lisboa', startDate: today, endDate: R.addDays(today, 1) };
  await host.refused('semDestino', 'POST', '/dossie/revelar', { mode: 'now' });
  await host.ok('PUT', '/dossie', dates);
  const body = itineraryFor(today, 'daily', Date.now() - 1000);
  // A parte sem data é a base da viagem: sai já na revelação
  body.parts[0].releaseAt = null;
  await sendItinerary(host, body);
  await host.ok('PUT', '/dossie/avisos', { date: R.addDays(today, 1), text: 'Leve casaco' });
  await host.ok('POST', '/dossie/revelar', { mode: 'now' });

  const names = async () =>
    (await guest.ok('GET', '/roteiro')).parts.flatMap((p) => p.rows.places.map((x) => x.id));
  assert.deepEqual(await names(), ['p9', 'p0']);
  const { reveal } = (await guest.ok('GET', '/estado')).view;
  assert.equal(reveal.destination, 'Lisboa');
  assert.deepEqual(reveal.days[1], { date: R.addDays(today, 1), released: false, hint: '' });
  await advance(DAY / 2 + 60_000);
  assert.equal((await guest.ok('GET', '/estado')).view.reveal.days[1].hint, 'Leve casaco');
  await advance(DAY / 2);
  assert.deepEqual(await names(), ['p9', 'p0', 'p1']);

  await sendItinerary(host, itineraryFor(today, 'all', Date.now() + 90 * DAY));
  assert.equal((await names()).length, 3, 'tudo de uma vez ignora as datas de liberação');
});

test('a revelação marcada acontece sozinha, e os palpites abrem', async () => {
  const { host, guest, today, advance } = await startCouple();
  await host.ok('PUT', '/dossie', { destination: 'São Miguel', code: 'PDL', startDate: R.addDays(today, 2), endDate: R.addDays(today, 5) });
  await guest.ok('POST', '/palpites', { text: 'acho que é sao miguel!' });
  await guest.ok('POST', '/palpites', { text: 'Paris' });
  await host.refused('horaPassou', 'POST', '/dossie/revelar', { mode: 'schedule', date: R.addDays(today, -1), time: '10:00' });
  await host.ok('POST', '/dossie/revelar', { mode: 'schedule', date: R.addDays(today, 1), time: '00:00' });
  await host.refused('semDestino', 'PUT', '/dossie', { destination: '', startDate: today, endDate: today });
  assert.equal((await guest.ok('GET', '/estado')).revealed, false);
  await advance(DAY);
  const { view, revealed } = await guest.ok('GET', '/estado');
  assert.equal(revealed, true);
  assert.equal(view.reveal.code, 'PDL');
  assert.deepEqual(view.reveal.guesses.map((g) => g.right), [true, false]);
  await guest.refused('jaRevelada', 'POST', '/palpites', { text: 'tarde demais' });
  await host.refused('jaRevelada', 'POST', '/dossie/revelar', { mode: 'cancel' });
});

test('a volta: contas, boletim, fotos e passagem de bastão', async () => {
  const { host, guest, today, advance } = await startCouple();
  await guest.ok('POST', '/depositos', { memberId: 'b', amount: 30000, date: today });
  await host.ok('PUT', '/dossie', { destination: 'Lisboa', startDate: today, endDate: today });
  await sendItinerary(host, itineraryFor(today, 'all', Date.now()));
  await host.ok('POST', '/dossie/gastos', { description: 'Táxi', amount: 2500, category: 'transport' });
  await host.ok('POST', '/dossie/revelar', { mode: 'now' });
  await guest.refused('soNaVolta', 'PUT', '/boletim', { surprise: 5, food: 5, pace: 5, value: 5 });
  await host.refused('soNaVolta', 'POST', '/dossie/encerrar');
  await advance(2 * DAY);
  await host.unlock('1234');

  const { homecoming } = (await guest.ok('GET', '/estado')).view;
  assert.equal(homecoming.receipt.total, 7500, 'soma o lançado à mão com os gastos da viagem do Bordo');
  assert.equal(homecoming.receipt.leftover, 22500);
  await guest.refused('numeroInvalido', 'PUT', '/boletim', { surprise: 6, food: 5, pace: 5, value: 5 });
  await guest.ok('PUT', '/boletim', { surprise: 5, food: 4, pace: 3, value: 2, comment: 'Amei' });
  await guest.ok('POST', '/fotos', { photo: PHOTO });
  const photoId = (await host.ok('GET', '/dossie')).homecoming.photos[0].id;
  await host.refused('naoEncontrado', 'DELETE', `/fotos/${photoId}`);
  await host.ok('POST', '/dossie/encerrar');

  const before = await guest.ok('GET', '/estado');
  assert.equal(before.view.role, 'host', 'os papéis trocam');
  assert.equal(before.handover.myTurn, true);
  assert.equal(before.handover.carryOver, 22500);
  await guest.ok('POST', '/visto', { key: before.handover.key });
  assert.equal((await guest.ok('GET', '/estado')).handover, null);
  assert.equal((await guest.ok('GET', '/caixinha')).saved, 22500);
  const [page] = (await host.ok('GET', '/passaporte')).pages;
  assert.equal(page.destination, 'Lisboa');
  assert.equal(page.report.comment, 'Amei');
  assert.equal((await host.ok('GET', `/fotos/${photoId}`)).photo, PHOTO);
  await host.refused('soAnfitriao', 'GET', '/dossie');
});

test('a mala aparece no dia marcado e guarda o que foi posto nela', async () => {
  const { host, guest, today } = await startCouple();
  const startDate = R.addDays(today, 10);
  await host.ok('PUT', '/dossie', { destination: 'Lisboa', startDate, endDate: startDate });
  const packing = { conditions: ['rain', 'inventada'], extras: ['Jogo de cartas'], releaseOn: R.addDays(today, 2) };
  await host.ok('PUT', '/dossie/mala', packing);
  assert.equal((await guest.ok('GET', '/estado')).view.packing, null);
  await guest.refused('aindaLacrado', 'PUT', '/mala/marcados', { checked: ['rain.umbrella'] });
  await host.ok('PUT', '/dossie/mala', { ...packing, releaseNow: true });
  await guest.ok('PUT', '/mala/marcados', { checked: ['rain.umbrella', 'rain.umbrella'] });
  assert.deepEqual((await guest.ok('GET', '/estado')).view.packing, {
    ...{ conditions: ['rain'], extras: ['Jogo de cartas'], checked: ['rain.umbrella'] },
  });
});

test('caixinha: três meses em dia dão uma carta, usada só na viagem', async () => {
  const { guest, host, today } = await startCouple();
  const month = (n) => {
    let m = R.monthOf(today);
    for (let i = 0; i < n; i += 1) m = R.previousMonth(m);
    return `${m}-01`;
  };
  await guest.refused('dataFutura', 'POST', '/depositos', { memberId: 'b', amount: 100, date: R.addDays(today, 1) });
  for (const date of [month(2), month(1), month(1)]) {
    assert.equal((await guest.ok('POST', '/depositos', { memberId: 'b', amount: 15000, date })).newCards, 0);
  }
  const savings = await guest.ok('POST', '/depositos', { memberId: 'b', amount: 15000, date: month(0) });
  assert.equal(savings.newCards, 1);
  assert.equal(savings.members[1].streak, 3);
  assert.equal(savings.goal, 35000 * 12);
  const [card] = (await guest.ok('GET', '/cartas')).mine;
  assert.ok(card.fresh);
  await guest.refused('cartaSoNaViagem', 'POST', `/cartas/${card.id}/usar`);
  await host.ok('PUT', '/dossie', { destination: 'Lisboa', startDate: today, endDate: today });
  await host.ok('POST', '/dossie/revelar', { mode: 'now' });
  await host.refused('naoEncontrado', 'POST', `/cartas/${card.id}/usar`);
  await guest.ok('POST', `/cartas/${card.id}/usar`);
  assert.ok((await host.ok('GET', '/estado')).notices.some((n) => n.kind === 'cardUsed' && n.name === 'Beto'));
});

test('PIN: cinco erros travam a entrada, e a trava vale para o convite', async () => {
  const { host, guest, call } = await startCouple();
  for (const left of [4, 3, 2, 1]) {
    const res = await host.send('POST', '/dossie/abrir', { pin: '0000' });
    assert.deepEqual(res.data, { erro: 'pinErrado', left });
  }
  assert.deepEqual((await host.send('POST', '/dossie/abrir', { pin: '0000' })).data, { erro: 'pinTravado', minutes: 15 });
  await host.refused('pinTravado', 'POST', '/dossie/abrir', { pin: '1234' });

  // O passageiro consegue pedir um convite no nome do anfitrião, mas não entra sem o PIN dele
  const { invite } = await guest.ok('POST', '/convites', { forPartner: true });
  const seen = await call('POST', '/convites/ver', { body: { invite } });
  assert.deepEqual(seen.data, { name: 'Ana', partnerName: 'Beto', hasPin: true });
  const tried = await call('POST', '/convites/aceitar', { body: { invite, pin: '1234' } });
  assert.equal(tried.data.erro, 'pinTravado');
});

test('convite vale uma vez; sair e apagar encerram o acesso', async () => {
  const { host, guest, call } = await startCouple();
  const { invite } = await guest.ok('POST', '/convites', {});
  const second = await call('POST', '/convites/aceitar', { body: { invite, pin: '4321' } });
  assert.equal(second.status, 200);
  assert.equal((await call('POST', '/convites/aceitar', { body: { invite, pin: '4321' } })).data.erro, 'conviteInvalido');
  await guest.ok('POST', '/sair');
  await guest.refused('entreDeNovo', 'GET', '/estado');
  assert.equal((await call('GET', '/estado', { token: second.data.token })).status, 200, 'o outro aparelho continua');
  await host.refused('pinErrado', 'POST', '/apagar', { pin: '9999' });
  await host.ok('POST', '/apagar', { pin: '1234' });
  await host.refused('entreDeNovo', 'GET', '/estado');
  assert.equal((await call('GET', '/estado', { token: second.data.token })).status, 401);
});

test('casais diferentes não se enxergam', async () => {
  const { call, as, host } = await startCouple();
  const other = as((await call('POST', '/espacos', { body: { ...NEW_SPACE, myName: 'Caio' } })).data.token);
  await host.ok('PUT', '/dossie', { destination: 'Lisboa', startDate: '2030-01-10', endDate: '2030-01-12' });
  await other.refused('pastaTrancada', 'GET', '/dossie');
  other.folder = host.folder;
  await other.refused('pastaTrancada', 'GET', '/dossie');
});

test('pedidos tortos recebem um não, e nunca derrubam o serviço', async () => {
  const { call } = await start();
  for (const [body, code] of [
    [{ ...NEW_SPACE, pin: '12' }, 'pinInvalido'],
    [{ ...NEW_SPACE, partnerName: 'ana' }, 'nomesIguais'],
    [{ ...NEW_SPACE, homeCode: 'R' }, 'codigoInvalido'],
    [{ ...NEW_SPACE, timeZone: 'Marte/Base' }, 'fusoInvalido'],
    [{ ...NEW_SPACE, myMonthly: '200' }, 'valorInvalido'],
    [{ ...NEW_SPACE, tripsPerYear: 9 }, 'numeroInvalido'],
  ]) {
    assert.equal((await call('POST', '/espacos', { body })).data.erro, code);
  }
  assert.equal((await call('GET', '/nada')).status, 404);
  assert.equal((await call('GET', '/espacos')).status, 405);
  assert.equal((await call('GET', '/estado', { token: 'x'.repeat(43) })).data.erro, 'entreDeNovo');
  const preflight = await call('OPTIONS', '/estado');
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  const normal = await call('GET', '/estado');
  assert.equal(normal.headers.get('cache-control'), 'no-store');
});

test('freio: poucos casais novos por dia no mesmo endereço', async () => {
  let time = 0;
  const limiter = createLimiter({ now: () => time });
  const { call } = await start({ limiter });
  const create = () => call('POST', '/espacos', { body: NEW_SPACE, headers: { 'CF-Connecting-IP': '1.2.3.4' } });
  for (let i = 0; i < 5; i += 1) assert.equal((await create()).status, 200);
  assert.equal((await create()).data.erro, 'muitosPedidos');
  time += DAY;
  assert.equal((await create()).status, 200);
});

test('o relógio de teste não existe no serviço de verdade', async () => {
  const { call } = await start({ testClock: false });
  assert.equal((await call('POST', '/teste/relogio', { body: { ms: DAY } })).status, 404);
});

test('banco estragado: volta para a última cópia', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'surpresas-'));
  const store = openStore(dir);
  store.createSpace('x', { ok: true }, 1);
  store.backUp();
  store.close();
  writeFileSync(path.join(dir, 'surpresas.db'), 'isto não é um banco de dados'.repeat(200));
  const again = openStore(dir);
  assert.deepEqual(again.readSpace('x'), { ok: true });
  again.close();
});

test('regras: datas, sequência e palpites', () => {
  assert.equal(R.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(R.previousMonth('2027-01'), '2026-12');
  assert.equal(R.streakOf(['2027-01-05', '2026-12-05', '2026-10-05'], 10, '2027-01-20'), 2);
  assert.equal(R.streakOf(['2026-12-05'], 10, '2027-01-08'), 1, 'o prazo deste mês ainda não passou');
  assert.equal(R.streakOf(['2026-12-05'], 10, '2027-01-11'), 0);
  assert.equal(R.isGuessRight('praga', 'Praga', ''), true);
  assert.equal(R.isGuessRight('uma praia', 'Praga', ''), false);
  assert.equal(R.isGuessRight('BUD?', 'Budapeste', 'BUD'), true);
  assert.equal(R.destinationCode('Ávila', ''), 'AVI');
  assert.deepEqual(R.localNow(Date.UTC(2027, 0, 1, 2, 5), TIME_ZONE), { date: '2026-12-31', time: '23:05' });
});
