import { buildBalkans2027DemoTrip, DEMO_PLACE_PHOTOS, nowIso } from '@bordo/core';
import { warmRecommendationsCache } from '@/features/discover/catalog';
import { db, ensureLocalDeviceAndProfile } from './database';
import { hasSyncAccount, notifyOutboxChanged, updateRecord } from './mutations';

/**
 * Atualiza lugares da viagem demo já salvos anteriormente no IndexedDB do usuário
 * que ainda estavam sem `photoUrl`, preenchendo foto e resumo sem apagar edições.
 */
export async function backfillDemoPlacePhotos(): Promise<number> {
  const placesWithoutPhoto = await db.places
    .filter((p) => !p.deletedAt && !p.photoUrl)
    .toArray();
  let updated = 0;
  for (const place of placesWithoutPhoto) {
    const info = DEMO_PLACE_PHOTOS[place.name];
    if (!info) continue;
    await updateRecord('places', place.id, {
      photoUrl: info.photoUrl,
      photoAuthor: info.photoAuthor,
      photoLicense: info.photoLicense,
      wikipediaSummary: place.wikipediaSummary ?? info.wikipediaSummary,
      website: place.website ?? info.website,
    });
    updated += 1;
  }
  return updated;
}

/**
 * Carrega (ou recria) a viagem de demonstração "Bálcãs e Europa Central — abr/mai 2027"
 * diretamente no Dexie local. Retorna o ID da viagem criada.
 */
export async function loadOrResetDemoTrip(): Promise<string> {
  const { actorId, profile } = await ensureLocalDeviceAndProfile();

  // Remover viagens demo anteriores (exclusão lógica) para evitar duplicatas
  const existingDemos = await db.trips.filter((t) => t.isDemo && !t.deletedAt).toArray();
  const ts = nowIso();
  if (existingDemos.length > 0) {
    for (const demoTrip of existingDemos) {
      await db.trips.update(demoTrip.id, { deletedAt: ts, updatedAt: ts, updatedBy: actorId });
    }
  }

  const dataset = buildBalkans2027DemoTrip(actorId, profile.homeCurrency);

  // Evitar duplicar meios de pagamento já cadastrados com o mesmo nome
  const existingMethods = await db.payment_methods.filter((pm) => !pm.deletedAt).toArray();
  const existingMethodByName = new Map(existingMethods.map((m) => [m.name, m]));
  const methodIdRemap = new Map<string, string>();
  const methodsToInsert: typeof dataset.paymentMethods = [];

  for (const pm of dataset.paymentMethods) {
    const existing = existingMethodByName.get(pm.name);
    if (existing) {
      methodIdRemap.set(pm.id, existing.id);
    } else {
      methodsToInsert.push(pm);
    }
  }

  const normalizedExpenses = dataset.expenses.map((exp) =>
    exp.paymentMethodId && methodIdRemap.has(exp.paymentMethodId)
      ? { ...exp, paymentMethodId: methodIdRemap.get(exp.paymentMethodId)! }
      : exp,
  );

  const syncing = await hasSyncAccount();
  await db.transaction(
    'rw',
    [
      db.trips,
      db.trip_members,
      db.destinations,
      db.places,
      db.itinerary_items,
      db.reservations,
      db.day_notes,
      db.checklists,
      db.checklist_items,
      db.payment_methods,
      db.currency_lots,
      db.expenses,
      db.outbox,
    ],
    async () => {
      await db.trips.put(dataset.trip);
      await db.trip_members.bulkPut(dataset.tripMembers);
      await db.destinations.bulkPut(dataset.destinations);
      await db.places.bulkPut(dataset.places);
      await db.itinerary_items.bulkPut(dataset.itineraryItems);
      await db.reservations.bulkPut(dataset.reservations);
      await db.day_notes.bulkPut(dataset.dayNotes);
      await db.checklists.bulkPut(dataset.checklists);
      await db.checklist_items.bulkPut(dataset.checklistItems);
      if (methodsToInsert.length > 0) {
        await db.payment_methods.bulkPut(methodsToInsert);
      }
      await db.currency_lots.bulkPut(dataset.currencyLots);
      await db.expenses.bulkPut(normalizedExpenses);

      // Sem conta conectada não há fila; no login, tudo que existe é enfileirado
      if (!syncing) return;
      const toOutbox = (
        table:
          | 'trips'
          | 'trip_members'
          | 'destinations'
          | 'places'
          | 'itinerary_items'
          | 'reservations'
          | 'day_notes'
          | 'checklists'
          | 'checklist_items'
          | 'payment_methods'
          | 'currency_lots'
          | 'expenses',
        records: Array<{ id: string; fieldUpdatedAt: Record<string, string> }>,
      ) =>
        records.map((rec) => ({
          id: `demo:${table}:${rec.id}`,
          table,
          recordId: rec.id,
          op: 'upsert' as const,
          patch: rec as unknown as Record<string, unknown>,
          fieldUpdatedAt: rec.fieldUpdatedAt,
          createdAt: ts,
          retryCount: 0,
          lastError: null,
        }));

      await db.outbox.bulkPut([
        ...toOutbox('trips', [dataset.trip]),
        ...toOutbox('trip_members', dataset.tripMembers),
        ...toOutbox('destinations', dataset.destinations),
        ...toOutbox('places', dataset.places),
        ...toOutbox('itinerary_items', dataset.itineraryItems),
        ...toOutbox('reservations', dataset.reservations),
        ...toOutbox('day_notes', dataset.dayNotes),
        ...toOutbox('checklists', dataset.checklists),
        ...toOutbox('checklist_items', dataset.checklistItems),
        ...toOutbox('payment_methods', methodsToInsert),
        ...toOutbox('currency_lots', dataset.currencyLots),
        ...toOutbox('expenses', normalizedExpenses),
      ]);
    },
  );

  notifyOutboxChanged();
  void warmRecommendationsCache();
  return dataset.trip.id;
}
