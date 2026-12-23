import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  RefreshCw,
  Sun,
  Thermometer,
  TriangleAlert,
  Wind,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  formatShortDate,
  formatWeekdayShort,
  getWeatherAlert,
  isWetDay,
  type DailyForecast,
  type WeatherKind,
} from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { TripDayWeather, TripWeather } from './useTripWeather';

const ICONS: Record<WeatherKind, typeof Sun> = {
  clear: Sun,
  partly_cloudy: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};

export function WeatherIcon({ kind, className }: { kind: WeatherKind; className?: string }) {
  const Icon = ICONS[kind];
  return (
    <Icon
      aria-hidden
      className={cn(
        'shrink-0',
        kind === 'clear' || kind === 'partly_cloudy' ? 'text-amber' : 'text-seagreen',
        className,
      )}
    />
  );
}

function rainLabel(day: DailyForecast): string | null {
  return day.rainChance === null ? null : `${Math.round(day.rainChance)}%`;
}

/** Linha do tempo de um dia: previsão, ou a média do mês quando a data ainda está longe. */
export function DayWeatherLine({
  weather,
  onOpenPlanB,
}: {
  weather: TripDayWeather | undefined;
  onOpenPlanB?: () => void;
}) {
  const { t } = useTranslation();
  if (!weather) return null;
  const { forecast, typical, change } = weather;

  if (!forecast) {
    if (!typical) return null;
    return (
      <p
        className="flex items-center gap-1.5 text-xs text-ink-muted"
        data-testid="day-weather-typical"
      >
        <Thermometer className="h-3.5 w-3.5 shrink-0" />
        {t('weather.typical', {
          month: t(`discover.guide.months.${Number(weather.date.slice(5, 7))}`).toLowerCase(),
          min: typical.min,
          max: typical.max,
        })}
      </p>
    );
  }

  const alert = getWeatherAlert(forecast);
  const chance = rainLabel(forecast);
  return (
    <div className="space-y-1.5" data-testid="day-weather-forecast">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink">
        <WeatherIcon kind={forecast.kind} className="h-4 w-4" />
        <span className="font-medium">{t(`weather.kinds.${forecast.kind}`)}</span>
        <span className="tabular-nums">
          {forecast.minC}° / {forecast.maxC}°
        </span>
        {chance && (
          <span className="inline-flex items-center gap-0.5 tabular-nums text-ink-muted">
            <Droplets className="h-3 w-3" />
            {t('weather.rainChance', { chance })}
          </span>
        )}
      </p>
      {alert && (
        <div
          data-testid="day-weather-alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/40 bg-amber-soft/60 px-3 py-2 text-xs text-ink"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
            {alert === 'wind' ? (
              <Wind className="h-4 w-4 shrink-0 text-amber" />
            ) : (
              <TriangleAlert className="h-4 w-4 shrink-0 text-amber" />
            )}
            {t(change === 'worsened' ? 'weather.changedToWet' : `weather.alerts.${alert}`)}
          </span>
          {isWetDay(forecast) && onOpenPlanB && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onOpenPlanB}
              data-testid="day-weather-plan-b-btn"
              className="h-8 text-xs"
            >
              {t('weather.seePlanB')}
            </Button>
          )}
        </div>
      )}
      {!alert && change === 'improved' && (
        <p className="text-xs font-medium text-seagreen">{t('weather.changedToDry')}</p>
      )}
    </div>
  );
}

/** Acompanhamento do tempo da viagem inteira, dia a dia. */
export function TripWeatherCard({ tripId, weather }: { tripId: string; weather: TripWeather }) {
  const { t } = useTranslation();
  const shown = weather.upcoming.filter((day) => day.forecast || day.typical);
  const wetDays = weather.upcoming.filter((day) => day.forecast && isWetDay(day.forecast));
  const hasForecast = weather.upcoming.some((day) => day.forecast);

  const status = hasForecast
    ? wetDays.length > 0
      ? t('weather.wetDays', { count: wetDays.length })
      : t('weather.allDry')
    : weather.inRange
      ? t(weather.failed ? 'weather.failed' : 'weather.waiting')
      : t('weather.notYet', { date: formatShortDate(weather.availableFrom) });

  // Viagem encerrada: não há mais o que acompanhar
  if (weather.upcoming.length === 0) return null;
  return (
    <Card data-testid="trip-weather-card">
      <CardContent className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-serif text-lg font-bold text-ink">
              <CloudSun className="h-5 w-5 text-amber" />
              {t('weather.title')}
            </h3>
            <p className="mt-0.5 text-sm text-ink-muted">{status}</p>
          </div>
          {weather.inRange && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={weather.refreshing}
              onClick={() => void weather.refresh()}
              data-testid="weather-refresh-btn"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', weather.refreshing && 'animate-spin')} />
              {t('weather.refresh')}
            </Button>
          )}
        </div>

        {shown.length > 0 && (
          <ol className="thin-scrollbar flex gap-2 overflow-x-auto pb-1">
            {shown.map(({ date, destination, forecast, typical, change }) => (
              <li key={date} className="shrink-0">
                <Link
                  to={`/trips/${tripId}?date=${date}`}
                  data-testid={`weather-day-${date}`}
                  className={cn(
                    'flex h-full w-24 flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center hover:border-line-strong',
                    forecast && getWeatherAlert(forecast)
                      ? 'border-amber/50 bg-amber-soft/50'
                      : 'border-line bg-surface',
                  )}
                >
                  <span className="text-[11px] font-semibold text-ink">
                    {formatWeekdayShort(date)}, {formatShortDate(date)}
                  </span>
                  <span className="w-full truncate text-[10px] text-ink-muted">
                    {destination?.name}
                  </span>
                  {forecast ? (
                    <>
                      <WeatherIcon kind={forecast.kind} className="h-6 w-6" />
                      <span className="tabular-nums text-xs font-semibold text-ink">
                        {forecast.minC}° / {forecast.maxC}°
                      </span>
                      <span className="tabular-nums text-[10px] text-ink-muted">
                        {rainLabel(forecast) ?? t(`weather.kinds.${forecast.kind}`)}
                      </span>
                      {change && (
                        <span
                          className={cn(
                            'text-[10px] font-semibold',
                            change === 'improved' ? 'text-seagreen' : 'text-danger',
                          )}
                        >
                          {t(`weather.change.${change}`)}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <Thermometer className="h-6 w-6 text-ink-muted/60" />
                      <span className="tabular-nums text-xs text-ink-muted">
                        {typical!.min}° / {typical!.max}°
                      </span>
                      <span className="text-[10px] text-ink-muted">
                        {t('weather.monthAverage')}
                      </span>
                    </>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        )}

        <p className="text-[11px] text-ink-muted">
          {weather.updatedAt !== null &&
            `${t('weather.updatedAt', {
              when: new Intl.DateTimeFormat('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              }).format(weather.updatedAt),
            })} · `}
          <a
            href="https://open-meteo.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            {t('weather.source')}
          </a>
        </p>
      </CardContent>
    </Card>
  );
}
