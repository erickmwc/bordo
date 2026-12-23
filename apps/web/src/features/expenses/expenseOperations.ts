import Decimal from 'decimal.js';
import { restoreCurrencyLots, type CurrencyLot, type Expense } from '@bordo/core';
import type { Operation } from '@/db/mutations';

/** Operações que levam os lotes da carteira do saldo gravado (`current`) ao novo saldo (`next`). */
export function buildLotBalanceOperations(
  current: readonly CurrencyLot[],
  next: readonly CurrencyLot[],
): Operation[] {
  const currentById = new Map(current.map((lot) => [lot.id, lot]));
  return next
    .filter((lot) => currentById.get(lot.id)?.amountRemaining !== lot.amountRemaining)
    .map((lot) => ({
      kind: 'update',
      table: 'currency_lots',
      id: lot.id,
      changes: { amountRemaining: lot.amountRemaining },
    }));
}

/** Apagar um gasto em dinheiro vivo devolve o dinheiro à carteira na mesma ação. */
export function buildDeleteExpenseOperations(
  expense: Expense,
  lots: readonly CurrencyLot[],
): Operation[] {
  return [
    { kind: 'delete', table: 'expenses', id: expense.id },
    ...buildLotBalanceOperations(lots, restoreCurrencyLots(lots, expense)),
  ];
}

/** Divide em partes iguais com 2 casas; a última fica com a sobra para a soma fechar no total. */
export function splitEvenly(total: string, count: number): string[] {
  if (count <= 0) return [];
  const each = new Decimal(total).div(count).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  return Array.from({ length: count }, (_, i) =>
    (i === count - 1 ? new Decimal(total).minus(each.mul(count - 1)) : each).toFixed(),
  );
}

/** Ajusta valores exatos antigos (gravados na moeda da viagem) para somarem o valor do gasto. */
export function rescaleToTotal(values: readonly string[], total: string): string[] {
  const sum = values.reduce((acc, v) => acc.plus(v), new Decimal(0));
  if (sum.lte(0) || sum.minus(total).abs().lte('0.01')) return [...values];
  const scaled = values.map((v) => new Decimal(v).div(sum).mul(total).toDecimalPlaces(2));
  const diff = scaled.reduce((acc, v) => acc.minus(v), new Decimal(total));
  const largest = scaled.reduce((best, v, i) => (v.gt(scaled[best]!) ? i : best), 0);
  return scaled.map((v, i) => (i === largest ? v.plus(diff) : v).toFixed());
}
