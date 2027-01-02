/**
 * O que cada pessoa pode ver. É aqui que o segredo é protegido: cada resposta é montada campo a
 * campo, e o que não está escrito aqui não sai do servidor. Antes da revelação, o passageiro
 * nunca recebe destino, gastos, reservas, anotações, dia da revelação nem o texto dos palpites.
 */
import * as R from './regras.mjs';

export const activeRound = (state) => state.rounds.at(-1);
export const memberOf = (state, id) => state.members.find((m) => m.id === id);
export const partnerOf = (state, id) => state.members.find((m) => m.id !== id);
export const isHost = (state, memberId) => activeRound(state).hostId === memberId;
const hostOf = (state, round) => memberOf(state, round.hostId);
const passengerOf = (state, round) => partnerOf(state, round.hostId);

export const datesKey = (round) => `dates:${round.id}:${round.datesVersion}`;
export const revealKey = (round) => `reveal:${round.id}`;
const handoverKey = (round) => `handover:${round.id}`;
const cardUsedKey = (card) => `cardUsed:${card.id}`;
const hasSeen = (state, memberId, key) => state.seen[memberId].includes(key);

const moment = (date, time) => `${date} ${time}`;
const nowText = (now) => moment(now.date, now.time);
const isDue = (now, date, time) => nowText(now) >= moment(date, time);

/** O relógio do casal: `{ ms, date, time }`. */
export const clockOf = (state, ms) => ({ ms, ...R.localNow(ms, state.settings.timeZone) });

const depositsOf = (state, round) => state.deposits.filter((d) => d.roundId === round.id);
const savedIn = (state, round) =>
  round.carryOver + depositsOf(state, round).reduce((sum, d) => sum + d.amount, 0);
const goalOf = (state, round) =>
  R.suggestedGoal(state.members.map((m) => m.monthly), state.settings.tripsPerYear, round.carryOver);
/** Os lançados à mão e os da viagem do Bordo ligada à surpresa. */
const expensesOf = (round) => [...round.expenses, ...(round.itinerary?.expenses ?? [])];
const totalOf = (expenses) => expenses.reduce((sum, e) => sum + e.amount, 0);

function header(state, round, now) {
  return {
    number: round.number,
    home: { code: state.settings.homeCode, city: state.settings.homeCity },
    host: hostOf(state, round).name,
    passenger: passengerOf(state, round).name,
    phase: R.phaseOf(round, now.date),
    today: now.date,
  };
}

const missionOf = (round) => R.MISSION_STEPS.map((key) => ({ key, done: Boolean(round.mission[key]) }));

// ---------- Passageiro ----------

export function isTelegramReady(round, telegram, now) {
  return (
    R.isClueWindow(round, now.date) &&
    R.isClueDateAllowed(telegram.opensOn, round.startDate) &&
    isDue(now, telegram.opensOn, telegram.opensAt)
  );
}

const telegramContent = (t) => ({
  text: t.text, min: t.min, max: t.max, time: t.time, link: t.link, photoId: t.photoId,
});

/** Nada antes dos 15 dias; depois, lacrados e sem conteúdo até a pessoa abrir na hora certa. */
function passengerTelegrams(round, now) {
  if (!R.isClueWindow(round, now.date)) return [];
  return round.telegrams
    .filter((t) => t.openedAt || R.isClueDateAllowed(t.opensOn, round.startDate))
    .map((t) => ({
      id: t.id,
      kind: t.kind,
      opensOn: t.opensOn,
      opensAt: t.opensAt,
      daysToOpen: Math.max(0, R.daysBetween(now.date, t.opensOn)),
      ready: isTelegramReady(round, t, now),
      opened: Boolean(t.openedAt),
      content: t.openedAt ? telegramContent(t) : null,
    }));
}

const isPackingReleased = (round, now) =>
  Boolean(round.packing.releaseOn) &&
  R.isClueWindow(round, now.date) &&
  R.isClueDateAllowed(round.packing.releaseOn, round.startDate) &&
  now.date >= round.packing.releaseOn;

export function passengerPacking(round, now) {
  if (!isPackingReleased(round, now)) return null;
  const { conditions, extras, checked } = round.packing;
  return { conditions, extras, checked };
}

const openGuesses = (round) =>
  round.guesses.map((g) => ({
    text: g.text,
    right: R.isGuessRight(g.text, round.destination, round.code),
  }));

/** Partes do roteiro que já podem ir para o aparelho do passageiro. */
export function releasedParts(round, now) {
  if (!round.revealedAt || !round.itinerary) return [];
  if (round.itinerary.mode === 'all') return round.itinerary.parts;
  return round.itinerary.parts.filter((p) => !p.releaseAt || p.releaseAt <= now.ms);
}

/** Roteiro dia a dia: o dia que não chegou aparece só com a data, e com o aviso da véspera. */
function passengerDays(round, now) {
  if (!round.itinerary || round.itinerary.mode === 'all') return null;
  const released = new Set(releasedParts(round, now).map((p) => p.id));
  return round.itinerary.parts
    .filter((p) => p.date)
    .map((p) => ({
      date: p.date,
      released: released.has(p.id),
      hint: p.hintAt <= now.ms ? (round.hints[p.date] ?? '') : '',
    }));
}

export function passengerView(state, now) {
  const round = activeRound(state);
  const passenger = passengerOf(state, round);
  const hasDates = Boolean(round.startDate && round.endDate);
  const phase = R.phaseOf(round, now.date);
  const revealed = Boolean(round.revealedAt);
  return {
    role: 'passenger',
    ...header(state, round, now),
    dates: hasDates ? { start: round.startDate, end: round.endDate } : null,
    daysToGo: hasDates ? R.daysBetween(now.date, round.startDate) : null,
    progress: R.routeProgress(round.datesSetOn, round.startDate, now.date),
    datesStamp: hasDates
      ? {
          key: datesKey(round),
          fresh: !hasSeen(state, passenger.id, datesKey(round)),
          changed: round.datesVersion > 1,
        }
      : null,
    boarding: ['finalStretch', 'trip'].includes(phase) ? round.departureTime : null,
    telegrams: passengerTelegrams(round, now),
    packing: passengerPacking(round, now),
    mission: missionOf(round),
    sealedGuesses: round.guesses.length,
    vetoes: round.vetoes,
    wishes: round.wishes,
    reveal: revealed
      ? {
          destination: round.destination,
          code: R.destinationCode(round.destination, round.code),
          key: revealKey(round),
          seen: hasSeen(state, passenger.id, revealKey(round)),
          guesses: openGuesses(round),
          hasItinerary: Boolean(round.itinerary),
          days: passengerDays(round, now),
        }
      : null,
    homecoming: phase === 'return' ? homecomingOf(state, round) : null,
  };
}

// ---------- Anfitrião ----------

/** Sem o PIN, a tela do anfitrião não traz nada que estrague a surpresa se outra pessoa a abrir. */
export const lockedDossier = (state, now) => ({ role: 'host', ...header(state, activeRound(state), now) });

export function dossier(state, now) {
  const round = activeRound(state);
  const phase = R.phaseOf(round, now.date);
  const saved = savedIn(state, round);
  const expenses = expensesOf(round);
  return {
    role: 'host',
    ...header(state, round, now),
    destination: round.destination,
    code: round.code,
    startDate: round.startDate,
    endDate: round.endDate,
    departureTime: round.departureTime,
    notes: round.notes,
    daysToGo: round.startDate ? R.daysBetween(now.date, round.startDate) : null,
    clueWindowStart: round.startDate ? R.clueWindowStart(round.startDate) : null,
    mission: missionOf(round),
    antiSpoiler: R.ANTI_SPOILER_STEPS.map((key) => ({ key, done: Boolean(round.antiSpoiler[key]) })),
    visa: round.visa,
    expenses: round.expenses,
    tripExpenses: round.itinerary?.expenses ?? [],
    spent: totalOf(expenses),
    saved,
    goal: goalOf(state, round),
    left: saved - totalOf(expenses),
    vetoes: round.vetoes,
    wishes: round.wishes,
    sealedGuesses: round.guesses.length,
    guesses: round.revealedAt ? openGuesses(round) : null,
    telegrams: round.telegrams.map((t) => ({
      id: t.id,
      kind: t.kind,
      opensOn: t.opensOn,
      opensAt: t.opensAt,
      content: telegramContent(t),
      status: telegramStatus(round, t, now),
    })),
    packing: { ...round.packing, released: isPackingReleased(round, now) },
    reveal: {
      done: Boolean(round.revealedAt),
      scheduled: round.revealOn ? { date: round.revealOn, time: round.revealTime } : null,
      code: R.destinationCode(round.destination, round.code),
    },
    itinerary: round.itinerary
      ? {
          mode: round.itinerary.mode,
          tripId: round.itinerary.tripId,
          title: round.itinerary.title,
          sentAt: round.itinerary.sentAt,
          digest: round.itinerary.digest,
          days: round.itinerary.parts.filter((p) => p.date).map((p) => p.date),
        }
      : null,
    hints: round.hints,
    homecoming: phase === 'return' ? homecomingOf(state, round) : null,
  };
}

function telegramStatus(round, telegram, now) {
  if (telegram.openedAt) return 'opened';
  if (!R.isClueDateAllowed(telegram.opensOn, round.startDate)) return 'outside';
  return isTelegramReady(round, telegram, now) ? 'ready' : 'scheduled';
}

// ---------- Iguais para os dois ----------

export function savingsView(state, now) {
  const round = activeRound(state);
  const { deadlineDay, tripsPerYear } = state.settings;
  const saved = savedIn(state, round);
  const goal = goalOf(state, round);
  return {
    number: round.number,
    today: now.date,
    deadlineDay,
    months: R.monthsPerRound(tripsPerYear),
    carryOver: round.carryOver,
    saved,
    goal,
    deposits: depositsOf(state, round)
      .map((d) => ({
        ...{ id: d.id, memberId: d.memberId, amount: d.amount, date: d.date },
        onTime: R.isOnTime(d.date, deadlineDay),
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    members: state.members.map((m) => {
      const dates = state.deposits.filter((d) => d.memberId === m.id).map((d) => d.date);
      return {
        id: m.id,
        name: m.name,
        monthly: m.monthly,
        streak: R.streakOf(dates, deadlineDay, now.date),
        toNextCard: R.MONTHS_PER_CARD - (R.monthsOnTime(dates, deadlineDay).size % R.MONTHS_PER_CARD),
        status: R.monthStatus(dates, deadlineDay, now.date),
      };
    }),
  };
}

const cardText = (card) => ({ preset: card.preset ?? null, text: card.text ?? null });

export function cardsView(state, memberId) {
  const partner = partnerOf(state, memberId);
  const cardsOf = (id) => state.cards.filter((c) => c.memberId === id);
  return {
    mine: cardsOf(memberId).map((c) => ({
      ...{ id: c.id, ...cardText(c) },
      fresh: !hasSeen(state, memberId, `card:${c.id}`),
      used: Boolean(c.usedAt),
    })),
    partner: {
      name: partner.name,
      total: cardsOf(partner.id).length,
      used: cardsOf(partner.id).filter((c) => c.usedAt).length,
    },
    deck: state.deck.map((c) => ({ id: c.id, ...cardText(c) })),
    canUse: Boolean(activeRound(state).revealedAt),
  };
}

const stampOf = (round) => ({
  ...(round.stamp ?? R.stampDesign(round.destination, round.number)),
  code: R.destinationCode(round.destination, round.code),
  destination: round.destination,
  date: round.startDate,
});

const photosOf = (round) => round.photos.map((p) => ({ id: p.id, memberId: p.memberId }));

export function leftoverOf(state, round) {
  return Math.max(0, savedIn(state, round) - totalOf(expensesOf(round)));
}

/** Na volta a viagem já não é segredo: os dois veem as contas, o boletim, as fotos e o carimbo. */
function homecomingOf(state, round) {
  const expenses = expensesOf(round);
  const saved = savedIn(state, round);
  const total = totalOf(expenses);
  return {
    receipt: {
      expenses: expenses.map((e) => ({ description: e.description, amount: e.amount })),
      total,
      saved,
      leftover: leftoverOf(state, round),
      over: Math.max(0, total - saved),
    },
    report: round.report,
    photos: photosOf(round),
    maxPhotos: R.MAX_TRIP_PHOTOS,
    stamp: stampOf(round),
  };
}

/** Uma página por viagem encerrada. A que está em andamento nunca entra. */
export function passportView(state) {
  return {
    names: state.members.map((m) => m.name),
    pages: state.rounds
      .filter((r) => r.closedAt)
      .map((r) => ({
        number: r.number,
        destination: r.destination,
        start: r.startDate,
        end: r.endDate,
        host: hostOf(state, r).name,
        passenger: passengerOf(state, r).name,
        stamp: stampOf(r),
        report: r.report,
        guesses: openGuesses(r),
        photos: photosOf(r),
        leftover: r.leftover,
      })),
  };
}

/** Foto só para quem pode ver onde ela aparece: a de um telegrama fechado é só da pasta do anfitrião. */
export function canSeeFile(state, fileId, { dossierOpen }) {
  return state.rounds.some(
    (round) =>
      round.photos.some((p) => p.id === fileId) ||
      round.telegrams.some((t) => t.photoId === fileId && (t.openedAt || dossierOpen)),
  );
}

/** Aparece uma vez para cada um no começo da viagem seguinte. */
export function handoverFor(state, memberId) {
  const round = activeRound(state);
  const previous = state.rounds.at(-2);
  if (!previous || hasSeen(state, memberId, handoverKey(round))) return null;
  return {
    key: handoverKey(round),
    from: hostOf(state, previous).name,
    to: hostOf(state, round).name,
    myTurn: round.hostId === memberId,
    number: round.number,
    carryOver: round.carryOver,
  };
}

/** Avisos do topo. `key` = some depois de dispensado. */
export function noticesFor(state, memberId, now) {
  const notices = [];
  if (!isHost(state, memberId)) {
    const view = passengerView(state, now);
    if (view.reveal && !view.reveal.seen) notices.push({ kind: 'revealed' });
    if (view.datesStamp?.fresh) {
      notices.push({ kind: view.datesStamp.changed ? 'datesChanged' : 'datesSet' });
    }
    const ready = view.telegrams.filter((t) => t.ready && !t.opened).length;
    if (ready > 0) notices.push({ kind: 'telegrams', count: ready });
    if (view.packing && view.packing.checked.length === 0) notices.push({ kind: 'packing' });
  }
  const { deadlineDay } = state.settings;
  const dates = state.deposits.filter((d) => d.memberId === memberId).map((d) => d.date);
  const status = R.monthStatus(dates, deadlineDay, now.date);
  if (memberOf(state, memberId).monthly > 0 && ['pending', 'late'].includes(status)) {
    notices.push({ kind: status === 'late' ? 'depositLate' : 'depositPending', day: deadlineDay });
  }
  if (R.isPassportExpiring(memberOf(state, memberId).passportExpiry, now.date)) {
    notices.push({ kind: 'passport' });
  }
  for (const card of state.cards) {
    if (card.memberId !== memberId && card.usedAt && !hasSeen(state, memberId, cardUsedKey(card))) {
      notices.push({
        ...{ kind: 'cardUsed', key: cardUsedKey(card) },
        ...{ name: memberOf(state, card.memberId).name, ...cardText(card) },
      });
    }
  }
  const fresh = cardsView(state, memberId).mine.filter((c) => c.fresh).length;
  if (fresh > 0) notices.push({ kind: 'cardEarned', count: fresh });
  if (!partnerOf(state, memberId).pinHash) notices.push({ kind: 'partnerMissing' });
  return notices;
}
