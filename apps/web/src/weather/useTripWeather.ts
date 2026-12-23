import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  findDestinationForDate,
  FORECAST_DAYS,
  getTripDates,
  type DailyForecast,
  type Destination,
  type Trip,
} from '@bordo/core';
import { db } from '@/db/database';
import { getLocalCountryPack } from '@/features/discover/catalog';
import { shiftDate } from '@/features/trips/tripDraft';
import { useToday } from '@/lib/useToday';
import { forecastKey, readForecast, refreshForecast } from './openMeteo';

export interface TripDayWeather {
  date: string;
  destination: Destination | null;
  /** Previsão de verdade, quando a data está ao alcance e já foi consultada */
  forecast: DailyForecast | null;
  /** A previsão deste dia mudou desde a consulta anterior */
  change: 'worsened' | 'improved' | null;
  /** Média do mês no guia offline do país, para datas ainda distantes */
  typical: { min: number; max: number } | null;
}

export interface TripWeather {
  /** Todos os dias da viagem */
  days: TripDayWeather[];
  /** De hoje em diante */
  upcoming: TripDayWeather[];
  byDate: Map<string, TripDayWeather>;
  /** Consulta mais antiga entre as cidades mostradas (ms), ou null se nunca consultou */
  updatedAt: number | null;
  /** Primeiro dia em que a previsão real do início da viagem fica disponível */
  availableFrom: string;
  /** Algum dia restante da viagem já está ao alcance da previsão */
  inRange: boolean;
  refreshing: boolean;
  /** A última tentativa pedida pela pessoa falhou */
  failed: boolean;
  refresh: () => Promise<void>;
}

const EMPTY: Destination[] = [];

export function useTripWeather(
  trip: Trip | undefined | null,
  destinations: Destination[] | undefined,
): TripWeather {
  const today = useToday();
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const cities = destinations ?? EMPTY;
  const horizon = shiftDate(today, FORECAST_DAYS - 1);

  const dates = useMemo(
    () => (trip ? getTripDates(trip.startDate, trip.endDate) : []),
    [trip],
  );
  const sortedCities = useMemo(
    () => [...cities].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)),
    [cities],
  );
  // Só consulta cidades com algum dia dentro do alcance: a viagem de 2027 não gasta internet hoje
  const reachable = useMemo(() => {
    const byKey = new Map<string, Destination>();
    for (const date of dates) {
      if (date < today || date > horizon) continue;
      const city = findDestinationForDate(date, sortedCities);
      if (city) byKey.set(forecastKey(city), city);
    }
    return [...byKey.values()];
  }, [dates, today, horizon, sortedCities]);

  useEffect(() => {
    if (reachable.length === 0) return;
    const run = () => {
      if (document.visibilityState !== 'visible') return;
      for (const city of reachable) void refreshForecast(city);
    };
    run();
    const timer = setInterval(run, 15 * 60 * 1000);
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', run);
    };
  }, [reachable]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const results = await Promise.all(
        reachable.map((city) => refreshForecast(city, { force: true })),
      );
      setFailed(results.includes(false));
    } finally {
      setRefreshing(false);
    }
  }, [reachable]);

  const stored = useLiveQuery(async () => {
    const rows = await db.sync_meta.bulkGet(reachable.map(forecastKey));
    return new Map(rows.flatMap((row) => (row ? [[row.key, readForecast(row.value)] as const] : [])));
  }, [reachable]);

  const countryCodes = useMemo(
    () => [...new Set(sortedCities.map((c) => c.countryCode.toUpperCase()))].sort().join(','),
    [sortedCities],
  );
  const typicalByMonth = useLiveQuery(async () => {
    const result = new Map<string, { min: number; max: number }>();
    for (const code of countryCodes.split(',').filter(Boolean)) {
      const pack = await getLocalCountryPack(code);
      for (const month of pack?.overview?.monthlyCalendar ?? []) {
        result.set(`${code}:${month.month}`, month.avgTempC);
      }
    }
    return result;
  }, [countryCodes]);

  const days = useMemo<TripDayWeather[]>(
    () =>
      dates.map((date) => {
        const destination = findDestinationForDate(date, sortedCities);
        const city = destination ? stored?.get(forecastKey(destination)) : null;
        const forecast =
          date >= today ? (city?.days.find((day) => day.date === date) ?? null) : null;
        return {
          date,
          destination,
          forecast,
          change: !forecast
            ? null
            : city?.worsened.includes(date)
              ? 'worsened'
              : city?.improved.includes(date)
                ? 'improved'
                : null,
          typical: destination
            ? (typicalByMonth?.get(
                `${destination.countryCode.toUpperCase()}:${Number(date.slice(5, 7))}`,
              ) ?? null)
            : null,
        };
      }),
    [dates, sortedCities, stored, today, typicalByMonth],
  );
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const fetchTimes = [...(stored?.values() ?? [])].flatMap((c) => (c ? [c.fetchedAt] : []));

  return {
    days,
    upcoming: days.filter((day) => day.date >= today),
    byDate,
    updatedAt: fetchTimes.length > 0 ? Math.min(...fetchTimes) : null,
    availableFrom: trip ? shiftDate(trip.startDate, -(FORECAST_DAYS - 1)) : '',
    inRange: reachable.length > 0,
    refreshing,
    failed,
    refresh,
  };
}
