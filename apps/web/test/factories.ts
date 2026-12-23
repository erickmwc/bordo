import type { Destination, ItineraryItem } from '@bordo/core';
import type { Operation } from '@/db/mutations';

export const TRIP_ID = 'trip-1';

type CreateDataOf<K extends Operation['table']> = Extract<
  Operation,
  { kind: 'create'; table: K }
>['data'];

export function tripData(changes: Partial<CreateDataOf<'trips'>> = {}): CreateDataOf<'trips'> {
  return {
    id: TRIP_ID,
    title: 'Bálcãs',
    coverImage: null,
    startDate: '2027-04-17',
    endDate: '2027-04-24',
    baseCurrency: 'BRL',
    colorSeed: 1,
    ownerId: 'eu',
    isDemo: false,
    ...changes,
  };
}

export function itemData(
  changes: Partial<ItineraryItem> = {},
): CreateDataOf<'itinerary_items'> {
  return {
    tripId: TRIP_ID,
    date: '2027-04-18',
    orderKey: 'a0',
    type: 'visit',
    placeId: null,
    title: 'Fortaleza',
    startTime: null,
    durationMinutes: 60,
    cost: null,
    currency: null,
    notes: '',
    links: [],
    attachmentIds: [],
    status: 'planned',
    ...changes,
  };
}

export function destinationData(
  changes: Partial<Destination> = {},
): CreateDataOf<'destinations'> {
  return {
    tripId: TRIP_ID,
    name: 'Belgrado',
    countryCode: 'RS',
    lat: 44.81,
    lng: 20.46,
    arrivalDate: '2027-04-17',
    departureDate: '2027-04-20',
    orderKey: 'a0',
    bbox: null,
    ...changes,
  };
}

export function lotData(): CreateDataOf<'currency_lots'> {
  return {
    userId: 'eu',
    tripId: null,
    currency: 'EUR',
    amountPurchased: '500',
    amountRemaining: '400',
    totalPaid: '3000',
    paidCurrency: 'BRL',
    effectiveRate: '6',
    purchasedAt: '2027-04-01',
    notes: '',
  };
}

export function cashExpenseData(lotId: string): CreateDataOf<'expenses'> {
  return {
    tripId: TRIP_ID,
    description: 'Jantar',
    originalAmount: '100',
    originalCurrency: 'EUR',
    occurredAt: '2027-04-18T20:00:00',
    timeZone: 'Europe/Belgrade',
    category: 'food',
    placeId: null,
    paymentMethodId: null,
    paidBy: 'eu',
    splits: [],
    receiptDocumentId: null,
    conversion: {
      billingCurrency: 'BRL',
      amountCharged: '600',
      referenceRate: '6',
      rateUsed: '6',
      rateSource: 'currency_lot',
      feesPercent: '0',
      feesFixed: '0',
      status: 'confirmed',
    },
    lotConsumptions: [{ lotId, amount: '100' }],
  };
}
