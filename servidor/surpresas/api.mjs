/**
 * Os pedidos do app. Cada rota diz quem pode usá-la e devolve só o que `visoes.mjs` monta.
 * Erros saem como código (`{ erro: 'pinErrado' }`): os textos ficam no app.
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { newId } from './banco.mjs';
import * as R from './regras.mjs';
import * as V from './visoes.mjs';

const DAY = 86_400_000;
const LOGIN_MS = 400 * DAY;
/** A pasta do anfitrião fecha sozinha depois de 20 minutos parada. */
const DOSSIER_MS = 20 * 60_000;
const INVITE_MS = 14 * DAY;
const TRIES_BEFORE_LOCK = 5;
const MAX_AMOUNT = 100_000_000_00;
const MAX_PHOTO_BYTES = 2.5 * 1024 * 1024;
const MAX_FILES_BYTES = 60 * 1024 * 1024;
const MAX_ITINERARY_BYTES = 3 * 1024 * 1024;
const LIMITS = { telegrams: 40, guesses: 30, deposits: 1000, expenses: 300, deck: 60, extras: 20 };
/** O servidor é de casa: melhor recusar um casal novo do que encher o disco. */
const MAX_SPACES = 2000;
const ITINERARY_TABLES = new Set([
  'trips', 'destinations', 'day_notes', 'places', 'itinerary_items',
  'reservations', 'checklists', 'checklist_items',
]);

export class ApiError extends Error {
  constructor(status, code, details = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
const fail = (status, code, details) => {
  throw new ApiError(status, code, details);
};

// ---------- Leitura do que chega ----------

function text(value, max, { required = false } = {}) {
  const clean = typeof value === 'string' ? value.trim().slice(0, max) : '';
  if (required && !clean) fail(400, 'textoFaltando');
  return clean;
}
function integer(value, min, max, code = 'numeroInvalido') {
  if (!Number.isInteger(value) || value < min || value > max) fail(400, code);
  return value;
}
const amount = (value, min = 0) => integer(value, min, MAX_AMOUNT, 'valorInvalido');
function optionalDate(value) {
  if (value === null || value === undefined || value === '') return null;
  return R.isDate(value) ? value : fail(400, 'dataInvalida');
}
const requiredDate = (value) => optionalDate(value) ?? fail(400, 'dataInvalida');
const requiredTime = (value) => (R.isTime(value) ? value : fail(400, 'horaInvalida'));
const oneOf = (value, list) => (list.includes(value) ? value : fail(400, 'opcaoInvalida'));
const codeOf3 = (value, { required = false } = {}) => {
  const code = text(value, 3).toUpperCase();
  if (!code && !required) return '';
  return /^[A-Z]{3}$/.test(code) ? code : fail(400, 'codigoInvalido');
};
const pinOf = (value) =>
  typeof value === 'string' && /^\d{4}$/.test(value) ? value : fail(400, 'pinInvalido');

// ---------- PIN ----------

export function hashPin(pin) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(pin, salt, 32).toString('hex')}`;
}

function pinMatches(pin, stored) {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(scryptSync(pin, salt, 32), hash);
}

/** A cada 5 erros seguidos a entrada trava por 15 min, 30 min, 1 h… até um dia. */
function checkPin(ctx, member, value) {
  if (member.lockedUntil > ctx.realNow) {
    fail(429, 'pinTravado', { minutes: Math.ceil((member.lockedUntil - ctx.realNow) / 60_000) });
  }
  if (typeof value === 'string' && /^\d{4}$/.test(value) && pinMatches(value, member.pinHash)) {
    member.attempts = 0;
    member.lockedUntil = 0;
    return;
  }
  member.attempts += 1;
  const left = TRIES_BEFORE_LOCK - (member.attempts % TRIES_BEFORE_LOCK);
  if (left === TRIES_BEFORE_LOCK) {
    const minutes = Math.min(24 * 60, 15 * 2 ** (member.attempts / TRIES_BEFORE_LOCK - 1));
    member.lockedUntil = ctx.realNow + minutes * 60_000;
    ctx.keepOnError = true;
    fail(429, 'pinTravado', { minutes });
  }
  // O erro também precisa ficar gravado, senão a trava nunca chegaria
  ctx.keepOnError = true;
  fail(401, 'pinErrado', { left });
}

// ---------- Estado inicial ----------

const newMember = (id, name, monthly) => ({
  ...{ id, name, monthly },
  ...{ pinHash: null, attempts: 0, lockedUntil: 0, passportExpiry: null },
});

const newRound = (number, hostId, startedOn, carryOver) => ({
  id: newId(),
  ...{ number, hostId, startedOn, carryOver },
  ...{ destination: '', code: '', startDate: null, endDate: null, departureTime: null, notes: '' },
  ...{ datesVersion: 0, datesSetOn: null, mission: {}, antiSpoiler: {}, visa: null },
  ...{ vetoes: ['', '', ''], wishes: ['', '', ''], guesses: [], telegrams: [], expenses: [] },
  packing: { conditions: [], extras: [], releaseOn: null, checked: [] },
  ...{ revealOn: null, revealTime: null, revealedAt: null, itinerary: null, hints: {} },
  ...{ report: null, photos: [], stamp: null, leftover: 0, closedAt: null },
});

function readSettings(body) {
  return {
    homeCity: text(body.homeCity, 40, { required: true }),
    homeCode: codeOf3(body.homeCode, { required: true }),
    tripsPerYear: integer(body.tripsPerYear, 1, 4),
    deadlineDay: integer(body.deadlineDay, 1, 28),
  };
}

// ---------- Ajudantes das rotas ----------

function giveEarnedCards(state, memberId) {
  const dates = state.deposits.filter((d) => d.memberId === memberId).map((d) => d.date);
  const earned = Math.floor(
    R.monthsOnTime(dates, state.settings.deadlineDay).size / R.MONTHS_PER_CARD,
  );
  const given = state.cardsGiven[memberId];
  for (let i = given; i < earned && state.deck.length > 0; i += 1) {
    const card = state.deck[Math.floor(Math.random() * state.deck.length)];
    state.cards.push({ id: newId(), memberId, preset: card.preset, text: card.text, usedAt: null });
  }
  // Apagar um depósito não tira carta já ganha
  state.cardsGiven[memberId] = Math.max(given, earned);
  return Math.max(0, earned - given);
}

function savePhoto(ctx, dataUrl) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(typeof dataUrl === 'string' ? dataUrl : '');
  if (!match) fail(400, 'fotoInvalida');
  const data = Buffer.from(match[1], 'base64');
  if (data.length > MAX_PHOTO_BYTES || data[0] !== 0xff || data[1] !== 0xd8) fail(400, 'fotoInvalida');
  if (ctx.store.filesSize(ctx.spaceId) + data.length > MAX_FILES_BYTES) fail(409, 'semEspaco');
  return ctx.store.saveFile(ctx.spaceId, data);
}

/** O roteiro vem pronto do Bordo do anfitrião; aqui só se confere a forma, para depois devolver igual. */
function readItinerary(body, now) {
  if (JSON.stringify(body).length > MAX_ITINERARY_BYTES) fail(413, 'roteiroGrande');
  const parts = Array.isArray(body.parts) ? body.parts : fail(400, 'roteiroInvalido');
  if (parts.length === 0 || parts.length > 400) fail(400, 'roteiroInvalido');
  const instant = (value) =>
    value === null || (Number.isSafeInteger(value) && value > 0) ? value : fail(400, 'roteiroInvalido');
  return {
    mode: oneOf(body.mode, ['all', 'daily']),
    tripId: text(body.tripId, 80, { required: true }),
    title: text(body.title, 200),
    digest: text(body.digest, 80),
    sentAt: now.ms,
    parts: parts.map((part, i) => {
      if (!part || typeof part.rows !== 'object' || part.rows === null) fail(400, 'roteiroInvalido');
      for (const [table, rows] of Object.entries(part.rows)) {
        const valid = Array.isArray(rows) && rows.every((r) => r && typeof r.id === 'string');
        if (!ITINERARY_TABLES.has(table) || !valid) fail(400, 'roteiroInvalido');
      }
      return {
        id: String(i),
        date: optionalDate(part.date),
        releaseAt: instant(part.releaseAt ?? null),
        hintAt: instant(part.hintAt ?? null),
        rows: part.rows,
      };
    }),
    expenses: (Array.isArray(body.expenses) ? body.expenses : [])
      .slice(0, LIMITS.expenses)
      .map((e) => ({
        description: text(e?.description, 120, { required: true }),
        amount: amount(e?.amount),
        category: oneOf(e?.category, R.EXPENSE_CATEGORIES),
      })),
  };
}

const withinLimit = (list, limit) => list.length < limit || fail(409, 'limite');
const findIn = (list, id) => list.find((x) => x.id === id) ?? fail(404, 'naoEncontrado');
const requireReturn = (ctx) =>
  R.phaseOf(ctx.round, ctx.now.date) === 'return' || fail(409, 'soNaVolta');
function requireReadyToReveal({ destination, startDate }) {
  if (!destination) fail(409, 'semDestino');
  if (!startDate) fail(409, 'semDatas');
}
const requireHidden = (ctx) => !ctx.round.revealedAt || fail(409, 'jaRevelada');
const requireClueDate = (ctx, date) => {
  if (!ctx.round.startDate) fail(409, 'semDatas');
  if (!R.isClueDateAllowed(date, ctx.round.startDate)) {
    fail(409, 'pistaCedo', { from: R.clueWindowStart(ctx.round.startDate) });
  }
  return date;
};

function dropItinerary({ round, store, spaceId }) {
  if (round.itinerary) store.deleteFile(spaceId, round.itinerary.fileId);
  round.itinerary = null;
}

const dossierOf = (ctx) => V.dossier(ctx.state, ctx.now);

// ---------- Rotas ----------
// guard: 'public' · 'member' · 'passenger' · 'host' · 'dossier' (anfitrião com a pasta aberta)

const routes = [
  ['POST', '/espacos', 'public', (ctx) => {
    const { body, store } = ctx;
    ctx.limitCreation();
    if (store.countSpaces() >= MAX_SPACES) fail(503, 'lotado');
    const settings = readSettings(body);
    settings.currency = /^[A-Z]{3}$/.test(body.currency) ? body.currency : fail(400, 'moedaInvalida');
    settings.timeZone = R.isTimeZone(body.timeZone) ? body.timeZone : fail(400, 'fusoInvalido');
    const me = newMember('a', text(body.myName, 30, { required: true }), amount(body.myMonthly));
    const partner = newMember('b', text(body.partnerName, 30, { required: true }), amount(body.partnerMonthly));
    if (me.name.toLowerCase() === partner.name.toLowerCase()) fail(400, 'nomesIguais');
    me.pinHash = hashPin(pinOf(body.pin));
    const today = R.localNow(ctx.ms, settings.timeZone).date;
    const state = {
      version: 1,
      settings,
      members: [me, partner],
      deposits: [],
      deck: R.PRESET_CARDS.map((preset) => ({ id: `p-${preset}`, preset, text: null })),
      cards: [],
      cardsGiven: { a: 0, b: 0 },
      seen: { a: [], b: [] },
      rounds: [newRound(1, body.iAmHost ? 'a' : 'b', today, 0)],
    };
    const id = newId();
    store.createSpace(id, state, ctx.ms);
    return {
      token: store.createToken('login', id, 'a', ctx.realNow + LOGIN_MS, ctx.realNow),
      invite: store.createToken('invite', id, 'b', ctx.realNow + INVITE_MS, ctx.realNow),
    };
  }],

  // O convite serve para entrar pela primeira vez e para entrar em outro aparelho
  ['POST', '/convites/ver', 'public', (ctx) => {
    const { state, member } = ctx.openInvite();
    return {
      name: member.name,
      partnerName: V.partnerOf(state, member.id).name,
      hasPin: Boolean(member.pinHash),
    };
  }],
  ['POST', '/convites/aceitar', 'public', (ctx) => {
    const { state, member, invite } = ctx.openInvite();
    ctx.saveAs(invite.spaceId, state);
    if (member.pinHash) checkPin(ctx, member, ctx.body.pin);
    else member.pinHash = hashPin(pinOf(ctx.body.pin));
    ctx.store.deleteToken(invite.hash);
    return {
      token: ctx.store.createToken('login', invite.spaceId, member.id, ctx.realNow + LOGIN_MS, ctx.realNow),
    };
  }],
  ['POST', '/convites', 'member', (ctx) => {
    const target = ctx.body.forPartner ? V.partnerOf(ctx.state, ctx.me.id) : ctx.me;
    ctx.store.deleteTokensOf(ctx.spaceId, target.id, 'invite');
    return {
      invite: ctx.store.createToken('invite', ctx.spaceId, target.id, ctx.realNow + INVITE_MS, ctx.realNow),
      name: target.name,
    };
  }],

  ['GET', '/estado', 'member', (ctx) => ({
    me: { id: ctx.me.id, name: ctx.me.name },
    partner: {
      name: V.partnerOf(ctx.state, ctx.me.id).name,
      joined: Boolean(V.partnerOf(ctx.state, ctx.me.id).pinHash),
    },
    currency: ctx.state.settings.currency,
    timeZone: ctx.state.settings.timeZone,
    view: V.isHost(ctx.state, ctx.me.id)
      ? V.lockedDossier(ctx.state, ctx.now)
      : V.passengerView(ctx.state, ctx.now),
    roundId: ctx.round.id,
    revealed: Boolean(ctx.round.revealedAt),
    notices: V.noticesFor(ctx.state, ctx.me.id, ctx.now),
    handover: V.handoverFor(ctx.state, ctx.me.id),
  })],
  ['POST', '/sair', 'member', (ctx) => {
    ctx.store.deleteToken(ctx.login.hash);
    ctx.store.deleteTokensOf(ctx.spaceId, ctx.me.id, 'dossier');
    return {};
  }],
  ['POST', '/visto', 'member', (ctx) => {
    const key = text(ctx.body.key, 80, { required: true });
    const seen = ctx.state.seen[ctx.me.id];
    if (!/^(dates|reveal|handover|cardUsed|card):[\w-]+(:\d+)?$/.test(key)) fail(400, 'opcaoInvalida');
    if (!seen.includes(key)) seen.push(key);
    if (seen.length > 500) seen.splice(0, seen.length - 500);
    return {};
  }],
  ['GET', '/fotos/:id', 'member', (ctx) => {
    if (!V.canSeeFile(ctx.state, ctx.params.id, { dossierOpen: ctx.isDossierOpen() })) {
      fail(404, 'naoEncontrado');
    }
    const data = ctx.store.readFile(ctx.spaceId, ctx.params.id) ?? fail(404, 'naoEncontrado');
    return { photo: `data:image/jpeg;base64,${Buffer.from(data).toString('base64')}` };
  }],

  // ---------- Passageiro ----------
  ['PUT', '/vetos', 'passenger', (ctx) => {
    requireHidden(ctx);
    const three = (list) => [0, 1, 2].map((i) => text(list?.[i], 80));
    ctx.round.vetoes = three(ctx.body.vetoes);
    ctx.round.wishes = three(ctx.body.wishes);
    return {};
  }],
  // Entra lacrado: nenhuma rota devolve o texto antes da revelação, nem para o anfitrião
  ['POST', '/palpites', 'passenger', (ctx) => {
    requireHidden(ctx);
    withinLimit(ctx.round.guesses, LIMITS.guesses);
    ctx.round.guesses.push({ id: newId(), text: text(ctx.body.text, 120, { required: true }), at: ctx.ms });
    return { sealed: ctx.round.guesses.length };
  }],
  // O conteúdo só sai do servidor quando a pessoa abre, na hora certa
  ['POST', '/telegramas/:id/abrir', 'passenger', (ctx) => {
    const telegram = findIn(ctx.round.telegrams, ctx.params.id);
    if (!telegram.openedAt && !V.isTelegramReady(ctx.round, telegram, ctx.now)) fail(409, 'aindaLacrado');
    telegram.openedAt ??= ctx.ms;
    return {};
  }],
  ['PUT', '/mala/marcados', 'passenger', (ctx) => {
    if (!V.passengerPacking(ctx.round, ctx.now)) fail(409, 'aindaLacrado');
    const keys = Array.isArray(ctx.body.checked) ? ctx.body.checked : [];
    ctx.round.packing.checked = [...new Set(keys.map((k) => text(k, 80)).filter(Boolean))].slice(0, 120);
    return {};
  }],
  ['GET', '/roteiro', 'passenger', (ctx) => {
    if (!ctx.round.revealedAt) fail(409, 'aindaLacrado');
    const released = V.releasedParts(ctx.round, ctx.now);
    if (released.length === 0) return { parts: [] };
    const data = ctx.store.readFile(ctx.spaceId, ctx.round.itinerary.fileId);
    const rows = JSON.parse(Buffer.from(data).toString('utf8'));
    return { parts: released.map((p) => ({ id: p.id, rows: rows[p.id] })) };
  }],
  ['PUT', '/boletim', 'passenger', (ctx) => {
    requireReturn(ctx);
    ctx.round.report = {
      ...Object.fromEntries(R.REPORT_GRADES.map((key) => [key, integer(ctx.body[key], 1, 5)])),
      comment: text(ctx.body.comment, 1000),
    };
    return {};
  }],

  // ---------- Pasta do anfitrião ----------
  ['POST', '/dossie/abrir', 'host', (ctx) => {
    checkPin(ctx, ctx.me, ctx.body.pin);
    ctx.store.deleteTokensOf(ctx.spaceId, ctx.me.id, 'dossier');
    return {
      dossierToken: ctx.store.createToken('dossier', ctx.spaceId, ctx.me.id, ctx.realNow + DOSSIER_MS, ctx.realNow),
    };
  }],
  ['POST', '/dossie/trancar', 'member', (ctx) => {
    ctx.store.deleteTokensOf(ctx.spaceId, ctx.me.id, 'dossier');
    return {};
  }],
  ['GET', '/dossie', 'dossier', dossierOf],
  ['GET', '/dossie/espelho', 'dossier', (ctx) => V.passengerView(ctx.state, ctx.now)],
  ['PUT', '/dossie', 'dossier', (ctx) => {
    const { round, body } = ctx;
    requireNotReturned(ctx);
    const startDate = optionalDate(body.startDate);
    const endDate = optionalDate(body.endDate);
    if (Boolean(startDate) !== Boolean(endDate)) fail(400, 'datasPelaMetade');
    if (startDate && endDate < startDate) fail(400, 'voltaAntesDaIda');
    const destination = text(body.destination, 80);
    // Com a revelação feita ou marcada, destino e datas não podem mais ficar em branco
    if (round.revealedAt || round.revealOn) requireReadyToReveal({ destination, startDate });
    const datesChanged = startDate !== round.startDate || endDate !== round.endDate;
    Object.assign(round, {
      ...{ destination, startDate, endDate },
      code: codeOf3(body.code),
      departureTime: body.departureTime ? requiredTime(body.departureTime) : null,
      notes: text(body.notes, 4000),
    });
    if (datesChanged) {
      round.datesSetOn = startDate ? ctx.now.date : null;
      if (startDate) round.datesVersion += 1;
    }
    return dossierOf(ctx);
  }],
  ['PUT', '/dossie/missao', 'dossier', (ctx) => {
    ctx.round.mission[oneOf(ctx.body.key, R.MISSION_STEPS)] = ctx.body.done ? ctx.ms : null;
    return dossierOf(ctx);
  }],
  ['PUT', '/dossie/sem-spoiler', 'dossier', (ctx) => {
    if (ctx.body.key) ctx.round.antiSpoiler[oneOf(ctx.body.key, R.ANTI_SPOILER_STEPS)] = Boolean(ctx.body.done);
    if ('visa' in ctx.body) ctx.round.visa = ctx.body.visa === null ? null : oneOf(ctx.body.visa, ['yes', 'no']);
    return dossierOf(ctx);
  }],
  ['POST', '/dossie/gastos', 'dossier', (ctx) => {
    withinLimit(ctx.round.expenses, LIMITS.expenses);
    ctx.round.expenses.push({
      id: newId(),
      description: text(ctx.body.description, 120, { required: true }),
      amount: amount(ctx.body.amount, 1),
      category: oneOf(ctx.body.category, R.EXPENSE_CATEGORIES),
    });
    return dossierOf(ctx);
  }],
  ['DELETE', '/dossie/gastos/:id', 'dossier', (ctx) => {
    ctx.round.expenses = ctx.round.expenses.filter((e) => e.id !== ctx.params.id);
    return dossierOf(ctx);
  }],
  ['POST', '/dossie/telegramas', 'dossier', (ctx) => {
    const { round, body } = ctx;
    withinLimit(round.telegrams, LIMITS.telegrams);
    const kind = oneOf(body.kind, R.TELEGRAM_KINDS);
    const opensOn = requireClueDate(ctx, requiredDate(body.opensOn));
    if (opensOn > round.startDate) fail(409, 'pistaTarde');
    const telegram = {
      ...{ id: newId(), kind, opensOn, opensAt: requiredTime(body.opensAt) },
      text: text(body.text, 600),
      ...{ min: null, max: null, time: null, photoId: null, openedAt: null },
      link: text(body.link, 300),
    };
    if (telegram.link && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(telegram.link)) fail(400, 'linkInvalido');
    if (kind === 'weather') {
      const range = [integer(body.min, -50, 55), integer(body.max, -50, 55)].sort((a, b) => a - b);
      [telegram.min, telegram.max] = range;
    }
    if (kind === 'time') telegram.time = round.departureTime ?? fail(409, 'semHoraDeSaida');
    if (!['weather', 'time'].includes(kind) && !telegram.text && !telegram.link && !body.photo) {
      fail(400, 'textoFaltando');
    }
    if (body.photo) telegram.photoId = savePhoto(ctx, body.photo);
    round.telegrams.push(telegram);
    round.telegrams.sort((a, b) => `${a.opensOn}${a.opensAt}`.localeCompare(`${b.opensOn}${b.opensAt}`));
    return dossierOf(ctx);
  }],
  ['DELETE', '/dossie/telegramas/:id', 'dossier', (ctx) => {
    const telegram = findIn(ctx.round.telegrams, ctx.params.id);
    if (telegram.photoId) ctx.store.deleteFile(ctx.spaceId, telegram.photoId);
    ctx.round.telegrams = ctx.round.telegrams.filter((t) => t !== telegram);
    return dossierOf(ctx);
  }],
  ['PUT', '/dossie/mala', 'dossier', (ctx) => {
    const { body, round } = ctx;
    const releaseOn = body.releaseNow ? ctx.now.date : optionalDate(body.releaseOn);
    if (releaseOn) requireClueDate(ctx, releaseOn);
    const list = (value) => (Array.isArray(value) ? value : []);
    round.packing = {
      ...round.packing,
      conditions: R.PACKING_CONDITIONS.filter((c) => list(body.conditions).includes(c)),
      extras: list(body.extras).map((e) => text(e, 60)).filter(Boolean).slice(0, LIMITS.extras),
      releaseOn,
    };
    return dossierOf(ctx);
  }],
  ['PUT', '/dossie/avisos', 'dossier', (ctx) => {
    const hint = text(ctx.body.text, 300);
    const date = requiredDate(ctx.body.date);
    if (hint) ctx.round.hints[date] = hint;
    else delete ctx.round.hints[date];
    if (Object.keys(ctx.round.hints).length > 400) fail(409, 'limite');
    return dossierOf(ctx);
  }],
  ['POST', '/dossie/revelar', 'dossier', (ctx) => {
    const { round, body } = ctx;
    requireHidden(ctx);
    const mode = oneOf(body.mode, ['now', 'schedule', 'cancel']);
    if (mode === 'cancel') {
      Object.assign(round, { revealOn: null, revealTime: null });
      return dossierOf(ctx);
    }
    requireReadyToReveal(round);
    if (mode === 'now') {
      Object.assign(round, { revealedAt: ctx.ms, revealOn: null, revealTime: null });
      return dossierOf(ctx);
    }
    const date = requiredDate(body.date);
    const time = requiredTime(body.time);
    if (`${date} ${time}` <= `${ctx.now.date} ${ctx.now.time}`) fail(409, 'horaPassou');
    Object.assign(round, { revealOn: date, revealTime: time });
    return dossierOf(ctx);
  }],
  ['DELETE', '/dossie/roteiro', 'dossier', (ctx) => {
    requireHidden(ctx);
    dropItinerary(ctx);
    return dossierOf(ctx);
  }],
  // Só grava: o aparelho do anfitrião manda o roteiro atualizado mesmo com a pasta trancada
  ['PUT', '/roteiro', 'host', (ctx) => {
    // Um aparelho desatualizado não pode pôr o roteiro da viagem passada na próxima
    if (ctx.body.roundId !== ctx.round.id) fail(409, 'outraViagem');
    const { parts, ...itinerary } = readItinerary(ctx.body, ctx.now);
    dropItinerary(ctx);
    // As linhas ficam num arquivo à parte: só são lidas quando o passageiro as busca
    const rows = Object.fromEntries(parts.map((p) => [p.id, p.rows]));
    ctx.round.itinerary = {
      ...itinerary,
      fileId: ctx.store.saveFile(ctx.spaceId, Buffer.from(JSON.stringify(rows))),
      parts: parts.map(({ id, date, releaseAt, hintAt }) => ({ id, date, releaseAt, hintAt })),
    };
    return {};
  }],
  // Passagem de bastão: a sobra abre a próxima caixinha e os papéis trocam
  ['POST', '/dossie/encerrar', 'dossier', (ctx) => {
    requireReturn(ctx);
    const { round, state } = ctx;
    round.leftover = V.leftoverOf(state, round);
    round.stamp = R.stampDesign(round.destination, round.number);
    round.closedAt = ctx.ms;
    // O roteiro já está no Bordo dos dois: aqui ficam só as contas e as lembranças
    round.expenses = [...round.expenses, ...(round.itinerary?.expenses ?? [])];
    dropItinerary(ctx);
    const nextHost = V.partnerOf(state, round.hostId).id;
    state.rounds.push(newRound(round.number + 1, nextHost, ctx.now.date, round.leftover));
    ctx.store.deleteTokensOf(ctx.spaceId, ctx.me.id, 'dossier');
    return {};
  }],

  // ---------- Iguais para os dois ----------
  ['POST', '/fotos', 'member', (ctx) => {
    requireReturn(ctx);
    withinLimit(ctx.round.photos, R.MAX_TRIP_PHOTOS);
    ctx.round.photos.push({ id: savePhoto(ctx, ctx.body.photo), memberId: ctx.me.id });
    return {};
  }],
  ['DELETE', '/fotos/:id', 'member', (ctx) => {
    requireReturn(ctx);
    const photo = findIn(ctx.round.photos.filter((p) => p.memberId === ctx.me.id), ctx.params.id);
    ctx.store.deleteFile(ctx.spaceId, photo.id);
    ctx.round.photos = ctx.round.photos.filter((p) => p !== photo);
    return {};
  }],
  ['GET', '/caixinha', 'member', (ctx) => V.savingsView(ctx.state, ctx.now)],
  ['POST', '/depositos', 'member', (ctx) => {
    withinLimit(ctx.state.deposits, LIMITS.deposits);
    const member = findIn(ctx.state.members, ctx.body.memberId);
    const date = requiredDate(ctx.body.date);
    if (date > ctx.now.date) fail(400, 'dataFutura');
    ctx.state.deposits.push({
      ...{ id: newId(), roundId: ctx.round.id, memberId: member.id, date },
      amount: amount(ctx.body.amount, 1),
    });
    const newCards = giveEarnedCards(ctx.state, member.id);
    return { ...V.savingsView(ctx.state, ctx.now), newCards };
  }],
  ['DELETE', '/depositos/:id', 'member', (ctx) => {
    const deposit = findIn(ctx.state.deposits.filter((d) => d.roundId === ctx.round.id), ctx.params.id);
    ctx.state.deposits = ctx.state.deposits.filter((d) => d !== deposit);
    return V.savingsView(ctx.state, ctx.now);
  }],
  ['GET', '/cartas', 'member', (ctx) => V.cardsView(ctx.state, ctx.me.id)],
  ['POST', '/cartas/:id/usar', 'member', (ctx) => {
    if (!ctx.round.revealedAt) fail(409, 'cartaSoNaViagem');
    const card = findIn(ctx.state.cards.filter((c) => c.memberId === ctx.me.id), ctx.params.id);
    if (card.usedAt) fail(409, 'cartaUsada');
    card.usedAt = ctx.ms;
    return V.cardsView(ctx.state, ctx.me.id);
  }],
  ['POST', '/baralho', 'member', (ctx) => {
    withinLimit(ctx.state.deck, LIMITS.deck);
    ctx.state.deck.push({ id: newId(), preset: null, text: text(ctx.body.text, 60, { required: true }) });
    return V.cardsView(ctx.state, ctx.me.id);
  }],
  ['DELETE', '/baralho/:id', 'member', (ctx) => {
    const card = findIn(ctx.state.deck, ctx.params.id);
    if (card.preset) fail(409, 'cartaFixa');
    ctx.state.deck = ctx.state.deck.filter((c) => c !== card);
    return V.cardsView(ctx.state, ctx.me.id);
  }],
  ['GET', '/passaporte', 'member', (ctx) => V.passportView(ctx.state)],
  ['GET', '/ajustes', 'member', (ctx) => ({
    ...ctx.state.settings,
    members: ctx.state.members.map((m) => ({ id: m.id, name: m.name, monthly: m.monthly })),
    passportExpiry: ctx.me.passportExpiry,
  })],
  ['PUT', '/ajustes', 'member', (ctx) => {
    Object.assign(ctx.state.settings, readSettings(ctx.body));
    for (const m of ctx.state.members) m.monthly = amount(ctx.body.monthly?.[m.id]);
    ctx.me.passportExpiry = optionalDate(ctx.body.passportExpiry);
    return {};
  }],
  ['POST', '/pin', 'member', (ctx) => {
    checkPin(ctx, ctx.me, ctx.body.current);
    ctx.me.pinHash = hashPin(pinOf(ctx.body.next));
    return {};
  }],
  ['POST', '/apagar', 'member', (ctx) => {
    checkPin(ctx, ctx.me, ctx.body.pin);
    ctx.store.deleteSpace(ctx.spaceId);
    ctx.deleted = true;
    return {};
  }],
].map(([method, path, guard, run]) => ({
  ...{ method, guard, run },
  pattern: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[\\w-]{1,40})')}$`),
}));

function requireNotReturned(ctx) {
  if (R.phaseOf(ctx.round, ctx.now.date) === 'return') fail(409, 'jaVoltou');
}

/** A revelação com hora marcada acontece no primeiro pedido de qualquer um dos dois depois dela. */
function applyScheduledReveal(state, now) {
  const round = V.activeRound(state);
  if (round.revealedAt || !round.revealOn) return;
  if (`${now.date} ${now.time}` < `${round.revealOn} ${round.revealTime}`) return;
  Object.assign(round, { revealedAt: now.ms, revealOn: null, revealTime: null });
}

/**
 * `request`: `{ method, path, token, dossierToken, body, address }`. `clock` só é outro nos testes;
 * sessões e travas usam sempre o relógio de verdade.
 */
export function createApi(store, { clock = Date.now, limiter }) {
  return function handle(request) {
    const match = routes
      .map((route) => ({ route, found: route.pattern.exec(request.path) }))
      .filter((m) => m.found);
    const hit = match.find((m) => m.route.method === request.method);
    if (!hit) fail(match.length > 0 ? 405 : 404, 'naoEncontrado');

    const realNow = Date.now();
    const ctx = {
      ...{ store, realNow, ms: clock(), params: hit.found.groups ?? {}, body: request.body ?? {} },
      ...{ keepOnError: false, deleted: false },
      limitCreation: () => limiter.take('creation', request.address) || fail(429, 'muitosPedidos'),
      openInvite() {
        if (!limiter.take('invite', request.address)) fail(429, 'muitosPedidos');
        const invite = store.readToken('invite', ctx.body.invite, realNow) ?? fail(404, 'conviteInvalido');
        const state = store.readSpace(invite.spaceId) ?? fail(404, 'conviteInvalido');
        return { invite, state, member: V.memberOf(state, invite.memberId) };
      },
      saveAs: (spaceId, state) => Object.assign(ctx, { spaceId, state }),
      isDossierOpen() {
        const dossier = store.readToken('dossier', request.dossierToken, realNow);
        const mine = dossier?.spaceId === ctx.spaceId && dossier?.memberId === ctx.me.id;
        if (!mine || !V.isHost(ctx.state, ctx.me.id)) return false;
        store.extendToken(dossier.hash, realNow + DOSSIER_MS);
        return true;
      },
    };

    const save = () => {
      if (ctx.state && !ctx.deleted) store.saveSpace(ctx.spaceId, ctx.state, ctx.ms);
    };

    // O erro de PIN precisa ser gravado mesmo com o pedido recusado: por isso sai da transação inteiro
    const outcome = store.transaction(() => {
      try {
        if (hit.route.guard !== 'public') authorize(ctx, request, hit.route.guard);
        const before = ctx.state && JSON.stringify(ctx.state);
        if (ctx.state) applyScheduledReveal(ctx.state, ctx.now);
        const result = hit.route.run(ctx) ?? {};
        if (!before || JSON.stringify(ctx.state) !== before) save();
        return { result };
      } catch (err) {
        if (!ctx.keepOnError) throw err;
        save();
        return { err };
      }
    });
    if (outcome.err) throw outcome.err;
    return outcome.result;
  };
}

function authorize(ctx, request, guard) {
  const { store, realNow } = ctx;
  const login = store.readToken('login', request.token, realNow) ?? fail(401, 'entreDeNovo');
  const state = store.readSpace(login.spaceId) ?? fail(401, 'entreDeNovo');
  Object.assign(ctx, { login, state, spaceId: login.spaceId, me: V.memberOf(state, login.memberId) });
  Object.assign(ctx, { round: V.activeRound(state), now: V.clockOf(state, ctx.ms) });
  // Renova no máximo uma vez por dia, para não gravar a cada pedido
  if (login.expiresAt - realNow < LOGIN_MS - DAY) store.extendToken(login.hash, realNow + LOGIN_MS);

  const host = V.isHost(state, ctx.me.id);
  if (guard === 'passenger' && host) fail(403, 'soPassageiro');
  if ((guard === 'host' || guard === 'dossier') && !host) fail(403, 'soAnfitriao');
  if (guard === 'dossier' && !ctx.isDossierOpen()) fail(401, 'pastaTrancada');
}
