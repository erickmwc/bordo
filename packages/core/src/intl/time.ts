/**
 * Datas e horas "de parede" (o que o relógio do viajante mostrava).
 *
 * Instantes captados na viagem (GPS, fotos) são gravados em ISO-8601 COM o deslocamento do
 * fuso local (ex.: `2027-04-20T14:00:00.000+02:00`). Assim o dia e a hora continuam corretos
 * mesmo quando o roteiro é relido no Brasil, em outro fuso.
 */
function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0');
}

/** Dia (YYYY-MM-DD) no relógio do aparelho. Nunca usar `toISOString().slice(0, 10)` para "hoje". */
export function toLocalDateString(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getTodayLocalDate(now: Date = new Date()): string {
  return toLocalDateString(now);
}

/** ISO-8601 com o deslocamento explícito do fuso (padrão: o fuso do aparelho naquele instante). */
export function toLocalIsoString(date: Date, offsetMinutes = -date.getTimezoneOffset()): string {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  return `${shifted.toISOString().slice(0, 23)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** `Z` = instante UTC antigo, sem informação de fuso: só resta usar o relógio do aparelho. */
function isUtcInstant(iso: string): boolean {
  return /T.*Z$/i.test(iso);
}

/** Dia de parede de um instante ISO. */
export function getLocalDateFromIso(iso: string): string {
  if (!isUtcInstant(iso)) {
    const match = iso.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match?.[1]) return match[1];
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? '' : toLocalDateString(parsed);
}

/** Hora de parede (HH:mm) de um instante ISO. */
export function getLocalTimeFromIso(iso: string): string {
  if (!isUtcInstant(iso)) {
    const match = iso.match(/T(\d{2}:\d{2})/);
    if (match?.[1]) return match[1];
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime())
    ? ''
    : `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/** Ordena instantes que podem ter fusos diferentes (comparar o texto daria a ordem errada). */
export function compareInstants(a: string, b: string): number {
  return new Date(a).getTime() - new Date(b).getTime();
}
