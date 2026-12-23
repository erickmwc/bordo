/**
 * Previsão do tempo. A busca na internet fica no app; aqui ficam só as regras, puras e testáveis:
 * leitura da resposta do Open-Meteo, gravidade de cada dia e o que mudou desde a última consulta.
 */

/** O Open-Meteo prevê até 16 dias, contando hoje. */
export const FORECAST_DAYS = 16;

export type WeatherKind =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'storm';

export interface DailyForecast {
  date: string;
  kind: WeatherKind;
  minC: number;
  maxC: number;
  /** 0-100, ou null quando o modelo não informa */
  rainChance: number | null;
  rainMm: number;
  windKmh: number;
}

export type WeatherAlert = 'storm' | 'snow' | 'rain' | 'heat' | 'cold' | 'wind';

/** Códigos de tempo da OMM (WMO 4677), como o Open-Meteo os devolve. */
export function weatherKindFromCode(code: number): WeatherKind {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly_cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 61 && code <= 82) return 'rain';
  return 'cloudy';
}

/** Lê o bloco `daily` do Open-Meteo. Dias sem temperatura (fim do alcance) são ignorados. */
export function parseOpenMeteoDaily(payload: unknown): DailyForecast[] {
  const daily = (payload as { daily?: Record<string, unknown> } | null)?.daily;
  if (!daily || !Array.isArray(daily['time'])) return [];
  const read = (key: string, idx: number): number | null => {
    const column = daily[key];
    const value: unknown = Array.isArray(column) ? column[idx] : null;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  };
  const result: DailyForecast[] = [];
  daily['time'].forEach((date: unknown, idx) => {
    const min = read('temperature_2m_min', idx);
    const max = read('temperature_2m_max', idx);
    const code = read('weather_code', idx);
    if (typeof date !== 'string' || min === null || max === null || code === null) return;
    result.push({
      date,
      kind: weatherKindFromCode(code),
      minC: Math.round(min),
      maxC: Math.round(max),
      rainChance: read('precipitation_probability_max', idx),
      rainMm: read('precipitation_sum', idx) ?? 0,
      windKmh: Math.round(read('wind_speed_10m_max', idx) ?? 0),
    });
  });
  return result;
}

/** O dia atrapalha passeio a céu aberto por água (chuva, neve ou temporal)? */
export function isWetDay(day: DailyForecast): boolean {
  if (day.kind === 'storm') return true;
  if (day.rainChance !== null && day.rainChance < 50) return false;
  if (day.kind === 'snow' || day.kind === 'rain') return true;
  return day.rainMm >= 2 && (day.rainChance ?? 0) >= 60;
}

/** O aviso mais importante do dia, ou null se o tempo não atrapalha. */
export function getWeatherAlert(day: DailyForecast): WeatherAlert | null {
  if (isWetDay(day)) {
    return day.kind === 'storm' ? 'storm' : day.kind === 'snow' ? 'snow' : 'rain';
  }
  if (day.windKmh >= 60) return 'wind';
  if (day.maxC >= 34) return 'heat';
  if (day.minC <= -8) return 'cold';
  return null;
}

/** Datas que passaram a ter chuva, ou deixaram de ter, entre duas consultas. */
export function diffForecast(
  before: readonly DailyForecast[],
  after: readonly DailyForecast[],
): { worsened: string[]; improved: string[] } {
  const previous = new Map(before.map((day) => [day.date, isWetDay(day)]));
  const worsened: string[] = [];
  const improved: string[] = [];
  for (const day of after) {
    const wasWet = previous.get(day.date);
    if (wasWet === undefined || wasWet === isWetDay(day)) continue;
    (wasWet ? improved : worsened).push(day.date);
  }
  return { worsened, improved };
}
