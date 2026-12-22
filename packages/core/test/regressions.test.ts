import { describe, expect, it } from 'vitest';
import {
  autoPlanItinerary,
  calculateExpenseSplits,
  checkOpeningForDate,
  compareOrderKeys,
  consumeCurrencyLotsWeightedAverage,
  createSyncMetadata,
  detectStepsFromTrackPoints,
  formatAmountForInput,
  getLocalDateFromIso,
  getLocalTimeFromIso,
  orderKeyBetween,
  parseAmountInput,
  parseRateInput,
  restoreCurrencyLots,
  settleBalances,
  toLocalDateString,
  toLocalIsoString,
  validateExpenseSplits,
  type CurrencyLot,
  type PlannerStopInput,
} from '../src/index.js';

describe('Valores digitados', () => {
  it.each([
    ['15.000', '15000'],
    ['15,000', '15000'],
    ['1.234,56', '1234.56'],
    ['1,234.56', '1234.56'],
    ['1.234.567', '1234567'],
    ['12 500', '12500'],
    ['12,50', '12.5'],
    ['12.5', '12.5'],
    ['0,125', '0.125'],
    ['100', '100'],
  ])('entende %s como %s', (raw, expected) => {
    expect(parseAmountInput(raw)).toBe(expected);
  });

  it.each(['', 'abc', '1.23.4', '12,3,4', '1.23,456.7', '-5', ','])('recusa %s', (raw) => {
    expect(parseAmountInput(raw)).toBeNull();
  });

  it('taxas aceitam três casas decimais', () => {
    expect(parseRateInput('117,200')).toBe('117.2');
    expect(parseRateInput('5.380')).toBe('5.38');
    expect(parseRateInput('3,5%')).toBe('3.5');
  });

  it('valor gravado volta ao campo e é relido igual', () => {
    for (const stored of ['15000', '12.345', '0.5', '1234.56', '7.1']) {
      expect(Number(parseAmountInput(formatAmountForInput(stored)))).toBe(Number(stored));
    }
  });
});

describe('Hora local', () => {
  it('guarda o fuso e devolve o dia e a hora do lugar da viagem', () => {
    const instant = new Date('2027-04-19T22:20:00.000Z');
    const iso = toLocalIsoString(instant, 120);
    expect(iso).toBe('2027-04-20T00:20:00.000+02:00');
    expect(new Date(iso).getTime()).toBe(instant.getTime());
    expect(getLocalDateFromIso(iso)).toBe('2027-04-20');
    expect(getLocalTimeFromIso(iso)).toBe('00:20');
    expect(toLocalIsoString(instant, -210)).toBe('2027-04-19T18:50:00.000-03:30');
  });

  it('"hoje" segue o relógio do aparelho, não o UTC', () => {
    expect(toLocalDateString(new Date(2027, 3, 20, 23, 30))).toBe('2027-04-20');
    expect(toLocalDateString(new Date(2027, 3, 20, 0, 30))).toBe('2027-04-20');
  });

  it('passo logo após a meia-noite fica no dia certo', () => {
    const start = Date.parse('2027-04-20T00:20:00+02:00');
    const points = [0, 25, 50].map((min) => ({
      recordedAt: toLocalIsoString(new Date(start + min * 60_000), 120),
      lat: 47.5,
      lng: 19.04,
      accuracyMeters: 10,
    }));
    const [step] = detectStepsFromTrackPoints(points);
    expect(step?.date).toBe('2027-04-20');
    expect(step?.title).toContain('00:20');
  });
});

describe('Carteira de dinheiro vivo', () => {
  const lot = (id: string, remaining: string, purchased = '300'): CurrencyLot => ({
    ...createSyncMetadata('u', [], '2027-01-01T00:00:00Z', id),
    userId: 'u',
    tripId: 't',
    currency: 'EUR',
    amountPurchased: purchased,
    amountRemaining: remaining,
    totalPaid: '1900',
    paidCurrency: 'BRL',
    effectiveRate: '6.3',
    purchasedAt: '2027-01-01',
    notes: '',
  });

  it('devolve exatamente o que o gasto tirou de cada lote', () => {
    const lots = [lot('a', '300'), lot('b', '155')];
    const spent = consumeCurrencyLotsWeightedAverage(lots, '50', 'EUR', 'BRL');
    const back = restoreCurrencyLots(spent.updatedLots, {
      originalCurrency: 'EUR',
      paidBy: 'u',
      conversion: spent.conversion,
      lotConsumptions: spent.consumptions,
    });
    expect(back.map((l) => Number(l.amountRemaining))).toEqual([300, 155]);
  });

  it('devolve também gastos antigos, que não guardavam os lotes', () => {
    const spent = consumeCurrencyLotsWeightedAverage([lot('a', '300')], '50', 'EUR', 'BRL');
    const back = restoreCurrencyLots(spent.updatedLots, {
      originalCurrency: 'EUR',
      paidBy: 'u',
      conversion: spent.conversion,
    });
    expect(back[0]!.amountRemaining).toBe('300');
  });

  it('não mexe na carteira por um gasto no cartão', () => {
    const lots = [lot('a', '200')];
    const back = restoreCurrencyLots(lots, {
      originalCurrency: 'EUR',
      paidBy: 'u',
      conversion: {
        billingCurrency: 'BRL',
        rateUsed: '6.3',
        rateSource: 'reference_estimate',
        feesPercent: '0',
        feesFixed: '0',
        amountCharged: '315',
        status: 'estimated',
        referenceRate: null,
      },
    });
    expect(back[0]!.amountRemaining).toBe('200');
  });
});

describe('Divisão de gastos', () => {
  const exact = (memberId: string, value: string) => ({ memberId, mode: 'exact' as const, value });

  it('acusa soma diferente do total', () => {
    expect(validateExpenseSplits('100', [exact('A', '30'), exact('B', '30')]).valid).toBe(false);
    expect(validateExpenseSplits('100', [exact('A', '66.67'), exact('B', '33.33')]).valid).toBe(true);
    expect(
      validateExpenseSplits('100', [{ memberId: 'A', mode: 'percent', value: '90' }]).valid,
    ).toBe(false);
  });

  it('valor exato acompanha o total em outra cotação e o acerto fecha', () => {
    const splits = [exact('A', '50'), exact('B', '50')];
    expect(calculateExpenseSplits('110', splits)).toEqual({ A: '55', B: '55' });
    const { netBalances } = settleBalances([{ paidBy: 'A', baseAmount: '110', splits }]);
    expect(Number(netBalances['A']) + Number(netBalances['B'])).toBe(0);
  });
});

describe('Autoplanejador e compromissos com horário', () => {
  const stop = (id: string, extra: Partial<PlannerStopInput> = {}): PlannerStopInput => ({
    id,
    title: id,
    type: 'visit',
    category: 'museum',
    date: '2027-04-20',
    startTime: null,
    durationMinutes: 75,
    coordinates: { lat: 47.5, lng: 19.04 },
    ...extra,
  });
  const dinner = stop('jantar', { type: 'meal', category: 'restaurant', startTime: '19:00' });

  it('coloca as visitas antes do jantar das 19h, em um dia ou em vários', () => {
    const stops = [dinner, stop('museu'), stop('parlamento'), stop('castelo')];
    for (const days of [
      [{ date: '2027-04-20' }],
      [{ date: '2027-04-20' }, { date: '2027-04-21' }],
    ]) {
      const plan = autoPlanItinerary({ days, stops, pace: 'balanced', interests: [] });
      const day = plan.days[0]!;
      expect(day.stops[day.stops.length - 1]!.id).toBe('jantar');
      for (const d of plan.days) {
        const starts = d.stops.map((s) => s.suggestedStartTime);
        expect(starts).toEqual([...starts].sort());
      }
      expect(plan.overflowIds).toEqual([]);
    }
  });

  it('devolve ao Banco de Ideias o que só caberia de madrugada', () => {
    const stops = Array.from({ length: 10 }, (_, i) => stop(`v${i}`, { durationMinutes: 120 }));
    const plan = autoPlanItinerary({
      days: [{ date: '2027-04-20' }],
      stops,
      pace: 'balanced',
      interests: [],
    });
    expect(plan.overflowIds.length).toBeGreaterThan(0);
    expect(plan.days[0]!.stops.length + plan.overflowIds.length).toBe(10);
    expect(plan.days[0]!.stops.at(-1)!.suggestedEndTime <= '19:00').toBe(true);
  });

  it('avisa quando dois horários marcados se sobrepõem', () => {
    const plan = autoPlanItinerary({
      days: [{ date: '2027-04-20' }],
      stops: [stop('b', { startTime: '10:30' }), stop('a', { startTime: '10:00' })],
      pace: 'balanced',
      interests: [],
    });
    expect(plan.days[0]!.stops.map((s) => [s.id, s.conflictsWithPrevious])).toEqual([
      ['a', false],
      ['b', true],
    ]);
  });
});

describe('Horário de funcionamento', () => {
  // dom 18 → sáb 24 de abril de 2027
  const WEEK = ['18', '19', '20', '21', '22', '23', '24'].map((d) => `2027-04-${d}`);
  const read = (pattern: string) =>
    WEEK.map(
      (date) => ({ open: 'O', closed: '-', unknown: '?' })[checkOpeningForDate(pattern, date).status],
    ).join('');

  it.each([
    ['Fechado às segundas, aberto ter-dom 10h-18h', 'O-OOOOO'],
    ['Terça-feira a domingo, 10h-18h', 'O-OOOOO'],
    ['Ter–Dom 10h–18h', 'O-OOOOO'],
    ['Diariamente exceto segunda, 9h-17h', 'O-OOOOO'],
    ['Fechado segunda e terça', 'O--OOOO'],
    ['Ter-qua 10h-16h, qui até 18h, sex até 20h, sáb-dom 10h-17h; fechado às segundas', 'O-OOOOO'],
    ['Segunda a quinta das 12h às 23h; sexta e sábado até 4h; domingo a partir das 12h', 'OOOOOOO'],
    ['Abr-out diário 10h-18h; nov-mar só sex-dom 10h-16h', 'OOOOOOO'],
    ['Mai-set ter-dom; abr e out fins de semana', 'O-----O'],
    ['Seg-sex 9h-15h; sáb 9h-13h; fechada aos domingos', '-OOOOOO'],
    ['Dias úteis 8h–16h; fim de semana 10h–14h', 'OOOOOOO'],
    ['Aberto 24h', 'OOOOOOO'],
    ['Aberta 24h desde 8 de junho de 2026', 'OOOOOOO'],
    ['Praça aberta 24h; museu ter-dom', 'O?OOOOO'],
    ['Grátis às quartas; confira', '???????'],
    ['Junho a outubro', '-------'],
  ])('%s', (pattern, expected) => {
    expect(read(pattern)).toBe(expected);
  });

  it('informa o fechamento do dia consultado', () => {
    const pattern = 'Ter-qua 10h-16h, qui até 18h, sex até 20h';
    expect(checkOpeningForDate(pattern, WEEK[2]!).closingTimeLabel).toBe('aberto até 16h');
    expect(checkOpeningForDate(pattern, WEEK[4]!).closingTimeLabel).toBe('aberto até 18h');
  });
});

it('item arrastado para o topo do dia continua em primeiro na ordenação', () => {
  const top = orderKeyBetween(null, 'a0');
  expect(['a0', 'a1', top].sort(compareOrderKeys)).toEqual([top, 'a0', 'a1']);
});
