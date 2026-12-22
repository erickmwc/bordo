import Decimal from 'decimal.js';
import {
  COUNTRY_DEFAULT_CURRENCY,
  FIXED_EUR_PEGS,
  resolveReferenceRate,
  type ReferenceRatesTable,
} from '@bordo/core';
import { db } from '@/db/database';

const FX_LATEST_META_KEY = 'fx_rates:latest';
const FX_MANUAL_META_KEY = 'fx_manual_rates';
const FRANKFURTER_URL = 'https://api.frankfurter.app/latest?base=EUR';

/**
 * Tabela reserva embutida (1 EUR = X moeda) usada apenas quando o aparelho
 * ainda nunca conseguiu baixar a referência do Frankfurter (primeiro uso offline).
 */
export const FALLBACK_EUR_RATES: Record<string, string> = {
  BRL: '6.10',
  USD: '1.08',
  GBP: '0.85',
  CHF: '0.94',
  HUF: '400.00',
  PLN: '4.29',
  CZK: '25.00',
  SEK: '11.40',
  NOK: '11.65',
  DKK: '7.46',
  RON: '4.97',
  TRY: '36.50',
  CAD: '1.49',
  AUD: '1.66',
  JPY: '164.00',
};

/**
 * Taxas manuais iniciais para moedas fora do BCE (como o Dinar Sérvio - RSD),
 * sempre editáveis ou removíveis pelo usuário no modal de Cotações.
 */
export const DEFAULT_MANUAL_EUR_RATES: Record<string, string> = {
  RSD: '117.20',
};

export interface CachedFrankfurterPayload {
  base: 'EUR';
  date: string;
  fetchedOn: string;
  rates: Record<string, string>;
}

export interface FxRatesSnapshot {
  source: 'frankfurter' | 'fallback';
  date: string;
  fetchedOn: string | null;
  ecbRates: Record<string, string>;
  manualRates: Record<string, string>;
  table: ReferenceRatesTable;
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildCombinedTable(
  ecbRates: Record<string, string>,
  manualRates: Record<string, string>,
): ReferenceRatesTable {
  return {
    base: 'EUR',
    rates: {
      ...FALLBACK_EUR_RATES,
      ...ecbRates,
      ...manualRates,
    },
  };
}

export async function loadManualRates(): Promise<Record<string, string>> {
  const row = await db.sync_meta.get(FX_MANUAL_META_KEY);
  if (!row) {
    return { ...DEFAULT_MANUAL_EUR_RATES };
  }
  try {
    const parsed = JSON.parse(row.value) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : { ...DEFAULT_MANUAL_EUR_RATES };
  } catch {
    return { ...DEFAULT_MANUAL_EUR_RATES };
  }
}

export async function saveManualRate(
  currency: string,
  ratePerEur: string,
): Promise<Record<string, string>> {
  const code = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    throw new Error('Código de moeda inválido (use 3 letras, ex.: RSD)');
  }
  const normalized = ratePerEur.trim().replace(',', '.');
  const dec = new Decimal(normalized);
  if (!dec.isFinite() || dec.lte(0)) {
    throw new Error('A cotação deve ser maior que zero');
  }

  const current = await loadManualRates();
  const next = { ...current, [code]: dec.toFixed() };
  await db.sync_meta.put({
    key: FX_MANUAL_META_KEY,
    value: JSON.stringify(next),
  });
  return next;
}

export async function deleteManualRate(currency: string): Promise<Record<string, string>> {
  const code = currency.trim().toUpperCase();
  const current = await loadManualRates();
  const next = { ...current };
  delete next[code];
  await db.sync_meta.put({
    key: FX_MANUAL_META_KEY,
    value: JSON.stringify(next),
  });
  return next;
}

/**
 * Lê o estado atual de cotações diretamente do Dexie (100% offline, instantâneo).
 */
export async function loadFxRatesSnapshot(): Promise<FxRatesSnapshot> {
  const [latestRow, manualRates] = await Promise.all([
    db.sync_meta.get(FX_LATEST_META_KEY),
    loadManualRates(),
  ]);

  if (latestRow) {
    try {
      const parsed = JSON.parse(latestRow.value) as CachedFrankfurterPayload;
      if (parsed && parsed.rates && typeof parsed.rates === 'object') {
        return {
          source: 'frankfurter',
          date: parsed.date || parsed.fetchedOn,
          fetchedOn: parsed.fetchedOn,
          ecbRates: parsed.rates,
          manualRates,
          table: buildCombinedTable(parsed.rates, manualRates),
        };
      }
    } catch {
      // Cache corrompido — segue para reserva
    }
  }

  return {
    source: 'fallback',
    date: getTodayIsoDate(),
    fetchedOn: null,
    ecbRates: { ...FALLBACK_EUR_RATES },
    manualRates,
    table: buildCombinedTable(FALLBACK_EUR_RATES, manualRates),
  };
}

/**
 * Atualiza as cotações do Frankfurter no máximo 1 vez por dia (ou imediatamente quando `force = true`),
 * persistindo no Dexie por data (`fx_rates:YYYY-MM-DD`) e em `fx_rates:latest`.
 */
export async function syncDailyFrankfurterRates(force = false): Promise<FxRatesSnapshot> {
  const today = getTodayIsoDate();
  const current = await loadFxRatesSnapshot();

  if (!force && current.source === 'frankfurter' && current.fetchedOn === today) {
    return current;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return current;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(FRANKFURTER_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return current;
    }

    const json = (await res.json()) as {
      base?: string;
      date?: string;
      rates?: Record<string, number | string>;
    };

    if (!json.rates || typeof json.rates !== 'object') {
      return current;
    }

    const stringRates: Record<string, string> = {};
    for (const [k, v] of Object.entries(json.rates)) {
      const num = new Decimal(v);
      if (num.isFinite() && num.gt(0)) {
        stringRates[k.toUpperCase()] = num.toFixed();
      }
    }

    const payload: CachedFrankfurterPayload = {
      base: 'EUR',
      date: json.date || today,
      fetchedOn: today,
      rates: stringRates,
    };

    const serialized = JSON.stringify(payload);
    await db.sync_meta.bulkPut([
      { key: FX_LATEST_META_KEY, value: serialized },
      { key: `fx_rates:${today}`, value: serialized },
    ]);

    const manualRates = await loadManualRates();
    return {
      source: 'frankfurter',
      date: payload.date,
      fetchedOn: payload.fetchedOn,
      ecbRates: payload.rates,
      manualRates,
      table: buildCombinedTable(payload.rates, manualRates),
    };
  } catch {
    return current;
  }
}

export function getReferenceRateString(
  fromCurrency: string,
  toCurrency: string,
  table: ReferenceRatesTable,
): string | null {
  const rate = resolveReferenceRate(fromCurrency, toCurrency, table);
  return rate ? rate.toFixed() : null;
}

export function convertAmountWithTable(
  amount: string | Decimal,
  fromCurrency: string,
  toCurrency: string,
  table: ReferenceRatesTable,
): Decimal | null {
  const rate = resolveReferenceRate(fromCurrency, toCurrency, table);
  if (!rate) return null;
  const dec = amount instanceof Decimal ? amount : new Decimal(amount);
  return dec.mul(rate);
}

export function suggestCurrencyForCountry(
  countryCode: string | null | undefined,
  fallback = 'EUR',
): string {
  if (!countryCode) return fallback;
  return COUNTRY_DEFAULT_CURRENCY[countryCode.toUpperCase()] ?? fallback;
}

export function getAllKnownCurrencyCodes(snapshot: FxRatesSnapshot): string[] {
  const set = new Set<string>([
    'EUR',
    'BRL',
    'USD',
    'HUF',
    'PLN',
    'CZK',
    'RSD',
    'BAM',
    'GBP',
    'CHF',
    ...Object.keys(FIXED_EUR_PEGS),
    ...Object.keys(snapshot.table.rates),
  ]);
  return Array.from(set).sort();
}
