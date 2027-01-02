import appConfigJson from './app.config.json' with { type: 'json' };

/**
 * Configuração central da aplicação.
 * O nome "Bordo" é provisório e fica centralizado em app.config.json para ser alterado em um único lugar.
 */
export const APP_CONFIG = {
  ...appConfigJson,
  defaultDistanceUnit: appConfigJson.defaultDistanceUnit as 'km' | 'mi',
  defaultFirstDayOfWeek: appConfigJson.defaultFirstDayOfWeek as 0 | 1 | 2 | 3 | 4 | 5 | 6,
} as const;

/**
 * Moedas com paridade legal fixa em relação ao Euro (1 EUR = X moeda).
 * Ex.: Marco Conversível da Bósnia (BAM) fixado em 1,95583 por EUR.
 */
export const FIXED_EUR_PEGS: Record<string, string> = {
  BAM: '1.95583',
  BGN: '1.95583',
  CVE: '110.265',
};

/**
 * Mapeamento de país (ISO-3166-1 alpha-2) para moeda de casa sugerida.
 * O usuário pode escolher qualquer código ISO-4217 depois.
 */
export const COUNTRY_DEFAULT_CURRENCY: Record<string, string> = {
  BR: 'BRL',
  PT: 'EUR',
  ES: 'EUR',
  AT: 'EUR',
  SI: 'EUR',
  BG: 'EUR',
  US: 'USD',
  GB: 'GBP',
  CH: 'CHF',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RS: 'RSD',
  ME: 'EUR',
  CV: 'CVE',
  MT: 'EUR',
  MK: 'MKD',
  BA: 'BAM',
  AR: 'ARS',
  UY: 'UYU',
  CL: 'CLP',
  CA: 'CAD',
  AU: 'AUD',
  JP: 'JPY',
};

export interface CountryPaymentHint {
  feePercentLabelKey: string;
  feeFixedLabelKey: string;
}

/**
 * Sugestões de rótulos de tarifas por país (sem valores fixos no código).
 */
export const COUNTRY_PAYMENT_HINTS: Record<string, CountryPaymentHint> = {
  BR: {
    feePercentLabelKey: 'payment.hints.br.feePercentLabel',
    feeFixedLabelKey: 'payment.hints.generic.feeFixedLabel',
  },
};

/**
 * Paleta semântica das 10 cores dos dias (índice 0..9),
 * sincronizada com os tokens CSS --day-0 .. --day-9.
 */
export const DAY_COLOR_TOKENS = [
  '#D9643A', // 0 - Terracota
  '#2A9D8F', // 1 - Verde-mar
  '#3B6EA5', // 2 - Azul-marinho suave
  '#C4841D', // 3 - Ocre quente
  '#8C4A6B', // 4 - Ameixa editorial
  '#5A7D4C', // 5 - Oliva botânico
  '#B85042', // 6 - Argila
  '#2E7D8B', // 7 - Petróleo claro
  '#7A5C91', // 8 - Lavanda profunda
  '#A6633C', // 9 - Cobre envelhecido
] as const;

export function getDayColorHex(dayIndex: number, colorSeed = 0): string {
  const idx = ((dayIndex + colorSeed) % DAY_COLOR_TOKENS.length + DAY_COLOR_TOKENS.length) % DAY_COLOR_TOKENS.length;
  return DAY_COLOR_TOKENS[idx] ?? DAY_COLOR_TOKENS[0];
}
