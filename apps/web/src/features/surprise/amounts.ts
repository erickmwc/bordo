import { formatMoney, parseAmountInput } from '@bordo/core';
import Decimal from 'decimal.js';

/** O serviço guarda dinheiro em centavos; o resto do Bordo, em texto decimal. */
export const toCents = (amount: string) =>
  new Decimal(amount).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

export const formatCents = (cents: number, currency: string) =>
  formatMoney(new Decimal(cents).div(100), currency);

export const centsToInput = (cents: number) =>
  cents === 0 ? '' : new Decimal(cents).div(100).toFixed(2).replace('.', ',');

/** `null` quando não dá para entender o que foi digitado; campo vazio vale `empty`. */
export function parseCents(raw: string, empty: number | null = null): number | null {
  if (raw.trim() === '') return empty;
  const parsed = parseAmountInput(raw);
  return parsed === null ? null : toCents(parsed);
}
