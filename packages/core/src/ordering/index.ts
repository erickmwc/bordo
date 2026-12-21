import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';

/**
 * Gera uma chave fracionária entre `before` e `after` para ordenação sem conflitos.
 */
export function orderKeyBetween(
  before: string | null | undefined,
  after: string | null | undefined,
): string {
  return generateKeyBetween(before ?? null, after ?? null);
}

/**
 * Gera `count` chaves ordenadas entre `before` e `after`.
 */
export function orderKeysBetween(
  before: string | null | undefined,
  after: string | null | undefined,
  count: number,
): string[] {
  return generateNKeysBetween(before ?? null, after ?? null, count);
}

/**
 * Compara duas chaves fracionárias em ordem lexicográfica estrita (ASCII/codepoint).
 * Importante: nunca usar localeCompare para chaves do fractional-indexing!
 */
export function compareOrderKeys(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function sortByOrderKey<T extends { orderKey: string; id?: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const cmp = compareOrderKeys(a.orderKey, b.orderKey);
    if (cmp !== 0) return cmp;
    if (a.id && b.id) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    return 0;
  });
}
