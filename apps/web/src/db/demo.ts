import { buildBalkans2027DemoTrip, nowIso } from '@bordo/core';
import { db, ensureLocalDeviceAndProfile } from './database';
import { notifyOutboxChanged } from './mutations';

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

  await db.transaction(
    'rw',
    [
      db.trips,
      db.destinations,
      db.places,
      db.itinerary_items,
      db.reservations,
      db.day_notes,
      db.checklists,
      db.checklist_items,
      db.outbox,
    ],
    async () => {
      await db.trips.put(dataset.trip);
      await db.destinations.bulkPut(dataset.destinations);
      await db.places.bulkPut(dataset.places);
      await db.itinerary_items.bulkPut(dataset.itineraryItems);
      await db.reservations.bulkPut(dataset.reservations);
      await db.day_notes.bulkPut(dataset.dayNotes);
      await db.checklists.bulkPut(dataset.checklists);
      await db.checklist_items.bulkPut(dataset.checklistItems);

      // Enfileirar na outbox caso o usuário esteja logado (ou venha a logar)
      const toOutbox = (
        table:
          | 'trips'
          | 'destinations'
          | 'places'
          | 'itinerary_items'
          | 'reservations'
          | 'day_notes'
          | 'checklists'
          | 'checklist_items',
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
        ...toOutbox('destinations', dataset.destinations),
        ...toOutbox('places', dataset.places),
        ...toOutbox('itinerary_items', dataset.itineraryItems),
        ...toOutbox('reservations', dataset.reservations),
        ...toOutbox('day_notes', dataset.dayNotes),
        ...toOutbox('checklists', dataset.checklists),
        ...toOutbox('checklist_items', dataset.checklistItems),
      ]);
    },
  );

  notifyOutboxChanged();
  return dataset.trip.id;
}
