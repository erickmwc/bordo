import Decimal from 'decimal.js';
import { APP_CONFIG } from '../config.js';
import { convertDistance } from '../geo/index.js';
import type { DistanceUnit } from '../schemas/entities.js';

/**
 * Formata um valor monetário (armazenado como string decimal) usando Intl.NumberFormat,
 * arredondando apenas na exibição.
 */
export function formatMoney(
  amount: string | Decimal,
  currency: string,
  locale = APP_CONFIG.defaultLocale,
): string {
  const dec = amount instanceof Decimal ? amount : new Decimal(amount);
  const numeric = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numeric);
  } catch {
    return `${currency.toUpperCase()} ${new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numeric)}`;
  }
}

export function formatDistance(
  km: number,
  unit: DistanceUnit = 'km',
  locale = APP_CONFIG.defaultLocale,
): string {
  const val = convertDistance(km, unit);
  if (unit === 'km' && val < 1) {
    const meters = Math.round(val * 1000);
    return `${new Intl.NumberFormat(locale).format(meters)} m`;
  }
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: val < 10 ? 1 : 0,
    maximumFractionDigits: 1,
  }).format(val);
  return `${formatted} ${unit}`;
}

export function formatBytes(bytes: number, locale = APP_CONFIG.defaultLocale): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(kb)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(mb)} MB`;
  }
  const gb = mb / 1024;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(gb)} GB`;
}

export function formatShortDate(
  dateStr: string,
  locale = APP_CONFIG.defaultLocale,
): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function formatWeekdayShort(
  dateStr: string,
  locale = APP_CONFIG.defaultLocale,
): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: 'UTC',
  })
    .format(date)
    .replace(/\.$/, '');
}
