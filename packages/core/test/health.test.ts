import { describe, expect, it } from 'vitest';
import {
  buildBalkans2027DemoTrip,
  createSyncMetadata,
  evaluateTripHealth,
  type Reservation,
} from '../src/index.js';

describe('health — painel de saúde da viagem (todas as 8 regras)', () => {
  it('detecta a noite sem hospedagem em Praga na viagem de demonstração e limpa ao adicionar hospedagem', () => {
    const demo = buildBalkans2027DemoTrip('demo-user', 'BRL');
    const initial = evaluateTripHealth(demo);

    const missingPrague = initial.alerts.filter((a) => a.type === 'missing_lodging');
    expect(missingPrague).toHaveLength(1);
    expect(missingPrague[0]?.params.date).toBe('2027-05-07');
    expect(missingPrague[0]?.params.city).toBe('Praga');

    // Adicionar hospedagem para a noite de 07/05 -> 08/05 em Praga
    const extraLodging: Reservation = {
      ...createSyncMetadata('demo-user', ['tripId', 'type', 'provider', 'startAt', 'endAt']),
      tripId: demo.trip.id,
      type: 'lodging',
      provider: 'Hotel Extra Praga',
      confirmationCode: 'PRG-999',
      startAt: '2027-05-07T15:00:00+02:00',
      startTimeZone: 'Europe/Prague',
      endAt: '2027-05-08T10:00:00+02:00',
      endTimeZone: 'Europe/Prague',
      originName: null,
      originLat: null,
      originLng: null,
      destinationName: 'Praga',
      destinationLat: 50.08,
      destinationLng: 14.43,
      placeId: null,
      address: 'Praha 1',
      city: 'Praga',
      gateOrPlatform: null,
      travelers: [],
      price: '120.00',
      currency: 'EUR',
      documentId: null,
      notes: '',
      parsedBy: 'manual',
    };

    const resolved = evaluateTripHealth({
      ...demo,
      reservations: [...demo.reservations, extraLodging],
    });
    expect(resolved.alerts.filter((a) => a.type === 'missing_lodging')).toHaveLength(0);
    expect(resolved.coveredNights).toBe(resolved.totalNights);
  });

  it('detecta todas as demais regras: dupla hospedagem, cidade errada, sem transporte, check-in/out incompatível, item fora das datas e checklist pendente', () => {
    const demo = buildBalkans2027DemoTrip('u1', 'BRL');

    // 1. Dupla hospedagem + cidade errada na noite de 2027-04-18 (deveria ser Belgrado, cadastrada em Viena)
    const badLodging: Reservation = {
      ...createSyncMetadata('u1', ['tripId', 'type', 'provider', 'startAt', 'endAt']),
      tripId: demo.trip.id,
      type: 'lodging',
      provider: 'Hotel Conflito Viena',
      confirmationCode: null,
      startAt: '2027-04-18T14:00:00+02:00',
      startTimeZone: 'Europe/Vienna',
      endAt: '2027-04-19T11:00:00+02:00',
      endTimeZone: 'Europe/Vienna',
      originName: null,
      originLat: null,
      originLng: null,
      destinationName: 'Viena',
      destinationLat: null,
      destinationLng: null,
      placeId: null,
      address: null,
      city: 'Viena',
      gateOrPlatform: null,
      travelers: [],
      price: null,
      currency: null,
      documentId: null,
      notes: '',
      parsedBy: 'manual',
    };

    // 2. Remover transporte Sarajevo -> Budapeste
    const withoutOneTransport = demo.reservations.filter(
      (r) => !(r.originName === 'Sarajevo' && r.destinationName === 'Budapeste'),
    );

    // 3. Check-in antes da chegada (Belgrado -> Sarajevo chega 14:30; criar hotel check-in 12:00)
    //    e check-out depois da partida (voo Praga -> Madri sai 10:20; criar hotel check-out 13:00)
    const timeConflictLodging: Reservation = {
      ...badLodging,
      id: 'lodg-time-conflict',
      provider: 'Hotel Horário Conflitante',
      city: 'Sarajevo',
      destinationName: 'Sarajevo',
      startAt: '2027-04-21T12:00:00+02:00',
      endAt: '2027-04-22T10:00:00+02:00',
    };

    const checkoutConflictLodging: Reservation = {
      ...badLodging,
      id: 'lodg-checkout-conflict',
      provider: 'Hotel Checkout Tardio',
      city: 'Praga',
      destinationName: 'Praga',
      startAt: '2027-05-07T15:00:00+02:00',
      endAt: '2027-05-08T13:00:00+02:00',
    };

    // 4. Item fora das datas da viagem
    const outOfRangeItem = {
      ...demo.itineraryItems[0]!,
      id: 'item-out-of-range',
      date: '2027-06-01',
      title: 'Atividade fora do período',
    };

    const health = evaluateTripHealth({
      ...demo,
      reservations: [
        ...withoutOneTransport,
        badLodging,
        timeConflictLodging,
        checkoutConflictLodging,
      ],
      itineraryItems: [...demo.itineraryItems, outOfRangeItem],
    });

    const types = new Set(health.alerts.map((a) => a.type));
    expect(types.has('duplicate_lodging')).toBe(true);
    expect(types.has('lodging_city_mismatch')).toBe(true);
    expect(types.has('missing_intercity_transport')).toBe(true);
    expect(types.has('checkin_before_arrival')).toBe(true);
    expect(types.has('checkout_after_departure')).toBe(true);
    expect(types.has('item_outside_trip_dates')).toBe(true);
    expect(types.has('pending_required_document')).toBe(true);
  });
});
