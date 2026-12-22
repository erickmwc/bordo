import Decimal from 'decimal.js';

const GROUPED_BY_THOUSANDS = /^\d{1,3}(?:[.,]\d{3})+$/;

function normalizeDecimal(text: string): string | null {
  if (!/^\d+(?:\.\d+)?$|^\.\d+$/.test(text)) return null;
  return new Decimal(text).toFixed();
}

function stripNoise(raw: string): string {
  // Espaços (inclusive os "não quebráveis" de valores copiados) e apóstrofo suíço separam milhar
  return raw.replace(/[\s\u00a0\u202f'’]/g, '');
}

/** `1.234,56` e `1,234.56`: o último separador é o decimal; o outro só pode separar milhares. */
function parseMixedSeparators(text: string): string | null {
  const decimalSep = text.lastIndexOf(',') > text.lastIndexOf('.') ? ',' : '.';
  const cut = text.lastIndexOf(decimalSep);
  const integerPart = text.slice(0, cut);
  if (integerPart.includes(decimalSep) || !GROUPED_BY_THOUSANDS.test(integerPart)) return null;
  return normalizeDecimal(`${integerPart.replace(/[.,]/g, '')}.${text.slice(cut + 1)}`);
}

/**
 * Interpreta um VALOR em dinheiro digitado pelo viajante e devolve a string decimal canônica
 * (`null` quando não dá para entender).
 *
 * `15.000` e `15,000` são quinze mil: três dígitos depois do separador indicam milhar,
 * porque nenhuma moeda da viagem usa milésimos. `0,125` continua sendo decimal.
 */
export function parseAmountInput(raw: string): string | null {
  const text = stripNoise(raw);
  if (!/^[\d.,]+$/.test(text)) return null;
  if (text.includes(',') && text.includes('.')) return parseMixedSeparators(text);
  if (GROUPED_BY_THOUSANDS.test(text) && !text.startsWith('0')) {
    return normalizeDecimal(text.replace(/[.,]/g, ''));
  }
  return normalizeDecimal(text.replace(',', '.'));
}

/**
 * Interpreta uma TAXA, tarifa ou percentual (`117,200`, `5.38`). Aqui três casas são comuns,
 * então um separador sozinho é sempre decimal.
 */
export function parseRateInput(raw: string): string | null {
  const text = stripNoise(raw).replace(/%$/, '');
  if (!/^[\d.,]+$/.test(text)) return null;
  if (text.includes(',') && text.includes('.')) return parseMixedSeparators(text);
  return normalizeDecimal(text.replace(',', '.'));
}

/**
 * Prepara um valor gravado para voltar ao campo de edição sem ambiguidade: vírgula decimal e
 * nunca exatamente três casas (que `parseAmountInput` leria como milhar).
 */
export function formatAmountForInput(stored: string | null | undefined): string {
  if (!stored) return '';
  const text = new Decimal(stored).toFixed();
  const decimals = text.split('.')[1]?.length ?? 0;
  return (decimals === 3 ? `${text}0` : text).replace('.', ',');
}
