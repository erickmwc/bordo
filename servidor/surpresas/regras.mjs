/**
 * Regras da viagem surpresa, em funções puras: sem banco, sem rede e sem relógio próprio.
 * Datas são texto `AAAA-MM-DD` no fuso do casal; dinheiro é número inteiro na menor unidade
 * da moeda (centavos).
 */

/** Nenhuma pista antes de 15 dias da partida. */
export const CLUE_WINDOW_DAYS = 15;
export const MONTHS_PER_CARD = 3;
export const MAX_TRIP_PHOTOS = 6;

export const MISSION_STEPS = ['destination', 'transport', 'lodging', 'itinerary'];
export const TELEGRAM_KINDS = ['weather', 'clothes', 'time', 'free'];
export const EXPENSE_CATEGORIES = ['transport', 'lodging', 'activities', 'food', 'other'];
export const REPORT_GRADES = ['surprise', 'food', 'pace', 'value'];
export const ANTI_SPOILER_STEPS = ['emails', 'card', 'notifications', 'history', 'checkin', 'passes'];
export const PACKING_CONDITIONS = [
  'coolNights', 'cold', 'heat', 'beach', 'rain', 'walking',
  'hike', 'dressy', 'passport', 'idCard', 'adapter', 'carryOn',
];
/** Cartas que já vêm no baralho; o texto de cada uma está no app. */
export const PRESET_CARDS = ['dinner', 'sleepIn', 'skip', 'dessert', 'music', 'offline'];

export function isTimeZone(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Dia e hora no relógio de parede daquele fuso. */
export function localNow(ms, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      ...{ timeZone, hourCycle: 'h23' },
      ...{ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' },
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function addDays(date, days) {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export const monthOf = (date) => date.slice(0, 7);

export function previousMonth(month) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 2, 1, 12)).toISOString().slice(0, 7);
}

/** Uma viagem por ano = ciclo de 12 meses; quatro por ano = 3 meses. */
export const monthsPerRound = (tripsPerYear) => Math.round(12 / tripsPerYear);

/** Meta sugerida: o combinado por mês dos dois, vezes os meses do ciclo, mais a sobra anterior. */
export function suggestedGoal(monthlyAmounts, tripsPerYear, carryOver) {
  const monthly = monthlyAmounts.reduce((sum, v) => sum + v, 0);
  return monthly * monthsPerRound(tripsPerYear) + carryOver;
}

export const isOnTime = (date, deadlineDay) => Number(date.slice(8, 10)) <= deadlineDay;

/** Meses com depósito no prazo. Dois depósitos no mesmo mês contam um mês só. */
export function monthsOnTime(dates, deadlineDay) {
  return new Set(dates.filter((d) => isOnTime(d, deadlineDay)).map(monthOf));
}

/** Meses seguidos no prazo. O mês atual ainda sem depósito só quebra a sequência depois do prazo. */
export function streakOf(dates, deadlineDay, today) {
  const months = monthsOnTime(dates, deadlineDay);
  let month = monthOf(today);
  if (!months.has(month)) {
    if (!isOnTime(today, deadlineDay)) return 0;
    month = previousMonth(month);
  }
  let count = 0;
  while (months.has(month)) {
    count += 1;
    month = previousMonth(month);
  }
  return count;
}

export function monthStatus(dates, deadlineDay, today) {
  const thisMonth = dates.filter((d) => monthOf(d) === monthOf(today));
  if (thisMonth.some((d) => isOnTime(d, deadlineDay))) return 'onTime';
  if (thisMonth.length > 0) return 'paidLate';
  return isOnTime(today, deadlineDay) ? 'pending' : 'late';
}

/** `saving` → `finalStretch` (15 dias antes da ida) → `trip` (revelada) → `return` → `closed`. */
export function phaseOf(round, today) {
  if (round.closedAt) return 'closed';
  if (round.revealedAt) return round.endDate && today > round.endDate ? 'return' : 'trip';
  return isClueWindow(round, today) ? 'finalStretch' : 'saving';
}

export const isClueWindow = (round, today) =>
  Boolean(round.startDate) && daysBetween(today, round.startDate) <= CLUE_WINDOW_DAYS;

/** Uma pista pode abrir nesse dia? */
export const isClueDateAllowed = (date, startDate) =>
  Boolean(startDate) && daysBetween(date, startDate) <= CLUE_WINDOW_DAYS;

export const clueWindowStart = (startDate) => addDays(startDate, -CLUE_WINDOW_DAYS);

/** Quanto do caminho o avião do bilhete já andou: 0 quando as datas saíram, 1 no dia da ida. */
export function routeProgress(datesSetOn, startDate, today) {
  if (!datesSetOn || !startDate) return 0;
  const total = daysBetween(datesSetOn, startDate);
  return total <= 0 ? 1 : Math.min(1, Math.max(0, daysBetween(datesSetOn, today) / total));
}

/** Passaporte vencido ou com menos de um ano de validade. */
export const isPassportExpiring = (expiry, today) => Boolean(expiry) && daysBetween(today, expiry) < 365;

const normalize = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** As 3 letras do bilhete: as que a pessoa escreveu ou as primeiras do nome. */
export function destinationCode(destination, code) {
  return code || normalize(destination).replace(/[^A-Z]/g, '').slice(0, 3) || '???';
}

/** Vale o nome inteiro, uma palavra grande do nome ou o código de 3 letras. */
export function isGuessRight(guess, destination, code) {
  const target = normalize(destination);
  if (!target) return false;
  const padded = ` ${normalize(guess)} `;
  if (padded.includes(` ${target} `)) return true;
  if (code && padded.includes(` ${code} `)) return true;
  return target.split(' ').some((word) => word.length >= 5 && padded.includes(` ${word} `));
}

/** Carimbo da viagem: varia de uma para outra, mas é sempre o mesmo para a mesma viagem. */
export function stampDesign(destination, number) {
  const random = (salt) => {
    let h = 2166136261;
    for (const c of `${destination}#${number}#${salt}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  const pick = (list, salt) => list[Math.floor(random(salt) * list.length)];
  return {
    shape: pick(['round', 'oval', 'rectangle', 'octagon'], 1),
    color: pick(['terracotta', 'seagreen', 'blue', 'plum', 'amber'], 2),
    tilt: Math.round((random(3) * 2 - 1) * 14),
  };
}
