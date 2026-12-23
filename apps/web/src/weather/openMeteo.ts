import {
  diffForecast,
  FORECAST_DAYS,
  getTodayLocalDate,
  parseOpenMeteoDaily,
  type DailyForecast,
} from '@bordo/core';
import { db } from '@/db/database';

/**
 * Previsão do Open-Meteo: gratuita, sem cadastro e sem chave. A última resposta fica no aparelho,
 * então a tela continua mostrando a previsão (com a hora da consulta) em modo avião.
 */
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_PREFIX = 'weather_v1:';
const REFRESH_AFTER_MS = 3 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 10 * 60 * 1000;

export interface CityForecast {
  /** Instante da consulta (ms desde 1970) */
  fetchedAt: number;
  days: DailyForecast[];
  /** Dias que passaram a ter chuva, ou deixaram de ter, em relação à consulta anterior */
  worsened: string[];
  improved: string[];
}

/** Duas casas (~1 km) bastam para o tempo e não revelam o endereço exato a terceiros. */
export function forecastKey(coords: { lat: number; lng: number }): string {
  return `${CACHE_PREFIX}${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}`;
}

export function readForecast(value: string | undefined): CityForecast | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as CityForecast;
    return Array.isArray(parsed.days) ? parsed : null;
  } catch {
    return null;
  }
}

const lastFailure = new Map<string, number>();
const inFlight = new Map<string, Promise<boolean>>();

/** Atualiza a previsão de uma cidade se a guardada estiver velha. Devolve `false` se falhou. */
export function refreshForecast(
  coords: { lat: number; lng: number },
  options?: { force?: boolean },
): Promise<boolean> {
  const key = forecastKey(coords);
  const running = inFlight.get(key);
  if (running) return running;
  const task = fetchForecast(key, coords, options?.force ?? false).finally(() =>
    inFlight.delete(key),
  );
  inFlight.set(key, task);
  return task;
}

async function fetchForecast(
  key: string,
  coords: { lat: number; lng: number },
  force: boolean,
): Promise<boolean> {
  const cached = readForecast((await db.sync_meta.get(key))?.value);
  const now = Date.now();
  if (!force) {
    if (cached && now - cached.fetchedAt < REFRESH_AFTER_MS) return true;
    if (now - (lastFailure.get(key) ?? 0) < RETRY_AFTER_MS) return false;
  }
  if (!navigator.onLine) return false;

  const query = new URLSearchParams({
    latitude: coords.lat.toFixed(2),
    longitude: coords.lng.toFixed(2),
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: String(FORECAST_DAYS),
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${FORECAST_URL}?${query}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const days = parseOpenMeteoDaily(await res.json());
    if (days.length === 0) throw new Error('resposta vazia');

    const today = getTodayLocalDate();
    const changes = diffForecast(cached?.days ?? [], days);
    const stillAhead = (dates: string[]) => dates.filter((date) => date >= today);
    const payload: CityForecast = {
      fetchedAt: now,
      days,
      // Um dia sem mudança mantém o aviso anterior; o contrário dele o apaga
      worsened: stillAhead([
        ...changes.worsened,
        ...(cached?.worsened ?? []).filter(
          (d) => !changes.improved.includes(d) && !changes.worsened.includes(d),
        ),
      ]),
      improved: stillAhead([
        ...changes.improved,
        ...(cached?.improved ?? []).filter(
          (d) => !changes.worsened.includes(d) && !changes.improved.includes(d),
        ),
      ]),
    };
    await db.sync_meta.put({ key, value: JSON.stringify(payload) });
    lastFailure.delete(key);
    return true;
  } catch {
    lastFailure.set(key, now);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
