import { describe, expect, it } from 'vitest';
import {
  diffForecast,
  getWeatherAlert,
  parseOpenMeteoDaily,
  weatherKindFromCode,
  type DailyForecast,
} from '../src/index.js';

const day = (over: Partial<DailyForecast> = {}): DailyForecast => ({
  date: '2027-04-20',
  kind: 'clear',
  minC: 8,
  maxC: 18,
  rainChance: 0,
  rainMm: 0,
  windKmh: 10,
  ...over,
});

describe('Previsão do tempo', () => {
  it.each([
    [0, 'clear'],
    [2, 'partly_cloudy'],
    [3, 'cloudy'],
    [48, 'fog'],
    [55, 'drizzle'],
    [63, 'rain'],
    [75, 'snow'],
    [81, 'rain'],
    [86, 'snow'],
    [95, 'storm'],
  ])('código %i = %s', (code, kind) => {
    expect(weatherKindFromCode(code)).toBe(kind);
  });

  it('lê a resposta do Open-Meteo e ignora dias sem dado', () => {
    const parsed = parseOpenMeteoDaily({
      daily: {
        time: ['2027-04-20', '2027-04-21'],
        weather_code: [61, null],
        temperature_2m_max: [15.6, null],
        temperature_2m_min: [7.4, null],
        precipitation_probability_max: [80, null],
        precipitation_sum: [6.2, null],
        wind_speed_10m_max: [22.7, null],
      },
    });
    expect(parsed).toEqual([
      {
        date: '2027-04-20',
        kind: 'rain',
        minC: 7,
        maxC: 16,
        rainChance: 80,
        rainMm: 6.2,
        windKmh: 23,
      },
    ]);
    expect(parseOpenMeteoDaily({ error: true })).toEqual([]);
    expect(parseOpenMeteoDaily(null)).toEqual([]);
  });

  it('avisa só do que atrapalha o passeio', () => {
    expect(getWeatherAlert(day())).toBeNull();
    expect(getWeatherAlert(day({ kind: 'rain', rainChance: 20 }))).toBeNull();
    expect(getWeatherAlert(day({ kind: 'rain', rainChance: 75 }))).toBe('rain');
    expect(getWeatherAlert(day({ kind: 'storm', rainChance: 30 }))).toBe('storm');
    expect(getWeatherAlert(day({ kind: 'snow', rainChance: null }))).toBe('snow');
    expect(getWeatherAlert(day({ maxC: 36 }))).toBe('heat');
  });

  it('percebe quando a previsão muda', () => {
    const wet = { kind: 'rain' as const, rainChance: 80 };
    expect(
      diffForecast(
        [day({ date: 'a' }), day({ date: 'b', ...wet })],
        [day({ date: 'a', ...wet }), day({ date: 'b' }), day({ date: 'c', ...wet })],
      ),
    ).toEqual({ worsened: ['a'], improved: ['b'] });
  });
});
