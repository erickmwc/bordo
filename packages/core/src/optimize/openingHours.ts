export type OpeningStatus = 'open' | 'closed' | 'unknown';

export interface OpeningCheckResult {
  status: OpeningStatus;
  /** Horário de fechamento quando identificado no texto (ex.: "aberto até 18h") */
  closingTimeLabel: string | null;
  /** Mensagem curta em português para exibir ao viajante */
  note: string;
}

const WEEKDAY_NAMES_PT = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const UNKNOWN: OpeningCheckResult = {
  status: 'unknown',
  closingTimeLabel: null,
  note: 'Confirme o horário',
};

const DAY =
  '(?:dom(?:ingos?)?|seg(?:undas?)?|ter(?:cas?)?|qua(?:rtas?)?|qui(?:ntas?)?|sex(?:tas?)?|sab(?:ados?)?|fi(?:m|ns) de semana|dias uteis)';
const RANGE_SEP = '\\s*(?:-|\\ba\\b|\\bate\\b)\\s*';
const DAY_ITEM = `\\b${DAY}\\b(?:${RANGE_SEP}\\b${DAY}\\b)?`;
const LIST_SEP = '\\s*(?:,|/|\\be\\b|,\\s*e\\b)\\s*(?:(?:as|aos|nas|nos)\\s+)?';
const DAY_LIST = `${DAY_ITEM}(?:${LIST_SEP}${DAY_ITEM})*`;

const MONTH =
  '(?:jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)';
const MONTH_FULL =
  '(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';
const MONTH_PREFIXES = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const EVERY_DAY_START =
  /^(?:abert[oa]\s+)?(?:diariamente|todos os dias|diario|24\s?h(?:oras)?)\b(?!\s*(?:na|no|em|fora|durante a)\b)/;
const DAILY_IN_SEASON = new RegExp(
  `^(?:abert[oa]\\s+)?(?:diariamente|todos os dias|diario),?\\s+(?:de\\s+)?${MONTH}\\b`,
);

function normalize(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/-feiras?\b/g, '')
    // "desde 8 de junho de 2026", "visto em dezembro de 2026" datam a informação, não a temporada
    .replace(new RegExp(`(?:\\b(?:desde|visto em)\\s+)?(?:\\d{1,2} de )?\\b${MONTH} de 20\\d\\d`, 'g'), ' ');
}

export function getWeekdayFromDate(dateStr: string): number {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)).getUTCDay();
}

/** Todos os valores de `start` até `end`, dando a volta no ciclo (sex-seg, out-mar). */
function cyclicRange(start: number, end: number, size: number): number[] {
  const out = [start];
  for (let cur = start; cur !== end; ) {
    cur = (cur + 1) % size;
    out.push(cur);
  }
  return out;
}

function dayIndexes(token: string): number[] {
  if (token.startsWith('fi')) return [6, 0];
  if (token.startsWith('dias')) return [1, 2, 3, 4, 5];
  return [['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'].indexOf(token.slice(0, 3))];
}

function expandDayList(list: string): Set<number> {
  const days = new Set<number>();
  for (const [item] of list.matchAll(new RegExp(DAY_ITEM, 'g'))) {
    const tokens = [...item.matchAll(new RegExp(`\\b${DAY}\\b`, 'g'))].map((m) => m[0]);
    const first = dayIndexes(tokens[0]!);
    const last = tokens[1] ? dayIndexes(tokens[1]) : null;
    const expanded = last ? cyclicRange(first[0]!, last[last.length - 1]!, 7) : first;
    for (const d of expanded) days.add(d);
  }
  return days;
}

/** Meses (0-11) a que um trecho se aplica, ou `null` quando vale o ano todo. */
function extractMonths(segment: string): Set<number> | null {
  if (/^(?:no\s+)?inverno\b/.test(segment)) return new Set(cyclicRange(10, 2, 12));
  if (/^(?:no\s+)?verao\b/.test(segment)) return new Set(cyclicRange(5, 7, 12));

  // "Diariamente: 9h-15h no inverno, até 19h de maio a setembro" abre o ano todo
  if (EVERY_DAY_START.test(segment) && !DAILY_IN_SEASON.test(segment)) return null;

  const months = new Set<number>();
  const indexOf = (token: string) => MONTH_PREFIXES.indexOf(token.slice(0, 3));

  const rangeRe = new RegExp(`\\b(${MONTH})\\b${RANGE_SEP}(?:meados de\\s+)?\\b(${MONTH})\\b`, 'g');
  let rest = segment.replace(rangeRe, (_match, start: string, end: string) => {
    for (const m of cyclicRange(indexOf(start), indexOf(end), 12)) months.add(m);
    return ' ';
  });
  // Abreviações soltas ("mar", "set", "out") só contam como mês quando enumeradas: "abr e out"
  rest = rest.replace(
    new RegExp(`\\b${MONTH}\\b(?:\\s*(?:,|/|\\be\\b)\\s*\\b${MONTH}\\b)+`, 'g'),
    (list) => {
      for (const [m] of list.matchAll(new RegExp(`\\b${MONTH}\\b`, 'g'))) months.add(indexOf(m));
      return ' ';
    },
  );
  for (const [m] of rest.matchAll(new RegExp(`\\b${MONTH_FULL}\\b`, 'g'))) months.add(indexOf(m));

  return months.size > 0 ? months : null;
}

function extractClosingTime(text: string): string | null {
  const range = text.match(
    /\b\d{1,2}(?:[:h]\d{2}|h)?\s*(?:-|\bas\b|\ba\b|\bate\b)\s*(?:as\s+)?(\d{1,2})(?:[:h](\d{2})|h)(?!\d)/,
  );
  const until = text.match(/\bate\s+(?:as\s+)?(\d{1,2})(?:[:h](\d{2})|h)(?!\d)/);
  const match = range ?? until;
  if (!match) return null;
  const minutes = match[2] && match[2] !== '00' ? match[2] : '';
  return `aberto até ${match[1]}h${minutes}`;
}

interface SegmentReading {
  /** Dias citados como fechados */
  closed: Set<number>;
  /** Dias citados como abertos → trecho de texto com o horário daqueles dias */
  open: Map<number, string>;
  /** A enumeração de dias é conclusiva (dias não citados estão fechados)? */
  listsDays: boolean;
  everyDay: boolean;
  /** "Diariamente 8h-20h": vale para o lugar inteiro, não só para um jardim ou para a alta temporada */
  everyDayUnqualified: boolean;
  closedWithoutDays: boolean;
  text: string;
}

const CLOSED_WORD = '\\b(?:fechad[oa]s?|fecha[m]?|encerra[m]?|exceto|menos)\\b';

function readSegment(segment: string): SegmentReading {
  const closed = new Set<number>();

  // "fechado às segundas e terças" — uma faixa seguida de horário já é outra frase:
  // "fechado às segundas, ter-dom 10h-18h"
  const closedRe = new RegExp(
    `${CLOSED_WORD}\\s+(?:(?:as?|aos?|em|na|no|nas|nos|todas?|todos?|so)\\s+)*(${DAY_ITEM}(?:${LIST_SEP}${DAY_ITEM}(?!\\s*(?:das\\s+)?\\d))*)`,
    'g',
  );
  let hadClosedDays = false;
  const withoutClosed = segment.replace(closedRe, (_match, list: string) => {
    hadClosedDays = true;
    for (const d of expandDayList(list)) closed.add(d);
    return ' | ';
  });

  const open = new Map<number, string>();
  const groups = [...withoutClosed.matchAll(new RegExp(DAY_LIST, 'g'))].filter((m) => {
    // "grátis às quartas", "missa dom 11h" não dizem quando o lugar abre
    const before = withoutClosed.slice(Math.max(0, m.index - 28), m.index);
    const after = withoutClosed.slice(m.index + m[0].length);
    // "fins de semana no inverno/no resto": regra de outra época do ano
    if (/^\s*(?:no inverno|no resto|de verao|fora d[ae])/.test(after)) return false;
    return !/\b(?:gratis|gratuit[oa]s?|missas?|entrada livre|gratuidade|primeir[oa]|ultim[oa])\b[^,;.|]*$/.test(
      before,
    );
  });
  let listsDays = false;
  let previousEnd = 0;
  groups.forEach((group, idx) => {
    const end = group.index + group[0].length;
    const hoursText = withoutClosed.slice(end, groups[idx + 1]?.index ?? withoutClosed.length);
    const days = expandDayList(group[0]);
    for (const d of days) open.set(d, `${open.get(d) ?? ''} ${hoursText}`);
    const startsClause = /^[\s,|:]*(?:(?:aberto|aberta|abre|so|somente|apenas|de|aos|as)\s*)*$/.test(
      withoutClosed.slice(previousEnd, group.index),
    );
    // "bares até de madrugada nos fins de semana" não diz que o resto da semana fecha
    const isAside = /\b(?:nos?|aos?)\s+$/.test(withoutClosed.slice(0, group.index));
    if ((days.size > 1 && !isAside) || startsClause || /^\s*(?:das\s+|:\s*)?\d/.test(hoursText)) {
      listsDays = true;
    }
    previousEnd = end;
  });

  return {
    closed,
    open,
    listsDays,
    everyDay:
      /\btodos os dias\b|\bdiariamente\b|\bdiari[oa]s?\b|\b24\s?h(?:oras)?\b|\bacesso livre\b|\baberto o ano todo\b/.test(
        withoutClosed,
      ),
    everyDayUnqualified: EVERY_DAY_START.test(withoutClosed),
    closedWithoutDays: !hadClosedDays && new RegExp(CLOSED_WORD).test(segment),
    text: withoutClosed,
  };
}

/**
 * Valida se um lugar provavelmente está aberto em uma data (`YYYY-MM-DD`) a partir do texto livre
 * de funcionamento do guia ("Ter-dom 10h-18h; fechado às segundas", "Abr-out diário; nov-mar só
 * sex-dom"). Na dúvida responde `unknown`: é melhor pedir confirmação do que mandar o viajante a
 * uma porta fechada ou riscar um lugar aberto.
 */
export function checkOpeningForDate(
  openingPattern: string | null | undefined,
  dateStr: string,
): OpeningCheckResult {
  if (!openingPattern || openingPattern.trim().length < 2) return UNKNOWN;

  const weekday = getWeekdayFromDate(dateStr);
  const month = Number(dateStr.slice(5, 7)) - 1;
  const closedResult = (note: string): OpeningCheckResult => ({
    status: 'closed',
    closingTimeLabel: null,
    note,
  });

  // Parênteses do guia são ressalvas ("horário aproximado, confirme no site"), não horários
  const segments = normalize(openingPattern)
    .replace(/\([^)]*\)/g, ' ')
    .split(/[;.](?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const applicable: SegmentReading[] = [];
  let outOfSeason = false;
  for (const segment of segments) {
    const months = extractMonths(segment);
    const reading = readSegment(segment);
    if (months && !months.has(month)) {
      if (!reading.closedWithoutDays && reading.closed.size === 0) outOfSeason = true;
      continue;
    }
    if (months && reading.closedWithoutDays && reading.open.size === 0) {
      outOfSeason = true;
      continue;
    }
    applicable.push(reading);
  }

  if (applicable.some((s) => s.closed.has(weekday))) {
    const name = WEEKDAY_NAMES_PT[weekday]!;
    return closedResult(`Fechado ${weekday === 0 || weekday === 6 ? 'aos' : 'às'} ${name}s`);
  }

  const openOnDay = applicable.filter((s) => s.open.has(weekday));
  if (openOnDay.length > 0) {
    const label = openOnDay.map((s) => extractClosingTime(s.open.get(weekday)!)).find(Boolean);
    return {
      status: 'open',
      closingTimeLabel: label ?? null,
      note: label ?? 'Aberto neste dia',
    };
  }

  const everyDay =
    applicable.find((s) => s.everyDayUnqualified) ?? applicable.find((s) => s.everyDay);
  const listsOtherDays = applicable.some((s) => s.listsDays);
  if (everyDay && listsOtherDays && !everyDay.everyDayUnqualified) {
    // "Jardim diário; visitas guiadas sáb-dom": só uma parte do lugar abre neste dia
    return { ...UNKNOWN, note: 'Só parte do local abre neste dia; confirme' };
  }
  // "Fecha segunda; no fim de semana, só até 14h": o fim de semana é só uma exceção de horário
  const onlyWeekendListed = applicable.every((s) => [...s.open.keys()].every((d) => d % 6 === 0));
  const hasGeneralHours = applicable.some(
    (s) => s.open.size === 0 && (s.closed.size > 0 || extractClosingTime(s.text) !== null),
  );
  if (listsOtherDays && !everyDay && !(onlyWeekendListed && hasGeneralHours)) {
    return closedResult(`Possivelmente fechado (${WEEKDAY_NAMES_PT[weekday]})`);
  }
  if (everyDay) {
    const label = extractClosingTime(everyDay.text);
    return { status: 'open', closingTimeLabel: label, note: label ?? 'Aberto todos os dias' };
  }

  // Horário sem dias ("10h-18h") ou só com a folga ("10h-18h; fechado às segundas")
  const label = applicable.map((s) => extractClosingTime(s.text)).find(Boolean);
  if (label) return { status: 'open', closingTimeLabel: label, note: label };
  if (applicable.some((s) => s.closed.size > 0)) {
    return { status: 'open', closingTimeLabel: null, note: 'Aberto neste dia' };
  }
  if (outOfSeason && applicable.length === 0) return closedResult('Fora da temporada; confirme');
  return UNKNOWN;
}
