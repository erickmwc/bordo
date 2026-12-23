import type { DayNote, Destination, ItineraryItem, Trip } from '@bordo/core';
import { describe, expect, it } from 'vitest';
import { normalizeExifDate } from '@/features/capture/exifImport';
import { buildTripUpdateOperations, validateCityDates } from '@/features/trips/tripDraft';
import { destinationData, itemData, tripData } from './factories';

const trip = tripData() as Trip;
const city = { id: 'd1', ...destinationData() } as Destination;
const items = [
  { id: 'primeiro', ...itemData({ date: '2027-04-17' }) },
  { id: 'ultimo', ...itemData({ date: '2027-04-24' }) },
  { id: 'ideia', ...itemData({ date: null, orderKey: 'a5' }) },
] as ItineraryItem[];
const dayNotes = [{ id: 'nota', date: '2027-04-18' }] as DayNote[];

function plan(startDate: string, endDate: string, shiftDays: number) {
  const operations = buildTripUpdateOperations({
    trip,
    destinations: [city],
    items,
    dayNotes,
    draft: { title: 'X', startDate, endDate, baseCurrency: 'BRL', cities: [] },
    shiftDays,
  });
  const changesOf = (id: string) =>
    operations.find((op) => op.kind === 'update' && op.id === id) as
      | { changes: Record<string, unknown> }
      | undefined;
  return { operations, changesOf };
}

describe('buildTripUpdateOperations', () => {
  it('mudar o início move paradas e notas junto', () => {
    const { changesOf } = plan('2027-04-20', '2027-04-27', 3);
    expect(changesOf('primeiro')?.changes).toEqual({ date: '2027-04-20' });
    expect(changesOf('ultimo')?.changes).toEqual({ date: '2027-04-27' });
    expect(changesOf('nota')?.changes).toEqual({ date: '2027-04-21' });
    expect(changesOf('ideia')).toBeUndefined();
  });

  it('encurtar a viagem manda a parada que sobra para o fim das ideias', () => {
    const { changesOf } = plan('2027-04-17', '2027-04-22', 0);
    expect(changesOf('primeiro')).toBeUndefined();
    expect(changesOf('ultimo')?.changes['date']).toBeNull();
    expect(String(changesOf('ultimo')?.changes['orderKey']) > 'a5').toBe(true);
  });

  it('cidade tirada da lista é apagada', () => {
    expect(plan('2027-04-17', '2027-04-24', 0).operations).toContainEqual({
      kind: 'delete',
      table: 'destinations',
      id: 'd1',
    });
  });
});

describe('validateCityDates', () => {
  it('aponta datas trocadas ou fora da viagem', () => {
    const check = (arrivalDate: string, departureDate: string) =>
      validateCityDates({ ...city, arrivalDate, departureDate }, '2027-04-17', '2027-04-24');
    expect(check('2027-04-17', '2027-04-20')).toBeNull();
    expect(check('2027-04-20', '2027-04-18')).toBe('cityEndBeforeStart');
    expect(check('2027-04-20', '2027-04-30')).toBe('cityOutsideTrip');
    expect(check('', '2027-04-20')).toBe('cityDatesMissing');
  });
});

describe('normalizeExifDate', () => {
  it('mantém a hora do relógio da câmera, com ou sem fuso', () => {
    expect(normalizeExifDate('2027:04:18 23:40:00', '+02:00')).toBe(
      '2027-04-18T23:40:00.000+02:00',
    );
    expect(normalizeExifDate('2027:04:18 23:40:00', undefined)).toMatch(/^2027-04-18T23:40:00/);
  });
});
