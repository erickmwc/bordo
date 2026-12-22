import type { RainWindow } from '@bordo/core';
import { db } from '@/db/database';
import { batchUpdateRecords, softDeleteRecord } from '@/db/mutations';

export interface RainyPlanBSnapshot {
  tripId: string;
  date: string;
  window: RainWindow;
  appliedAt: string;
  /** Somente os itens cuja data/ordem foram alterados pela troca */
  movedItems: Array<{
    id: string;
    prevDate: string | null;
    prevOrderKey: string;
  }>;
  /** Somente os itens novos adicionados como sugestão coberta */
  addedItemIds: string[];
}

export function rainyPlanBKey(tripId: string, date: string): string {
  return `rainy_plan_b:${tripId}:${date}`;
}

export async function getRainyPlanBSnapshot(
  tripId: string,
  date: string,
): Promise<RainyPlanBSnapshot | null> {
  if (!tripId || !date) return null;
  const row = await db.sync_meta.get(rainyPlanBKey(tripId, date));
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as RainyPlanBSnapshot;
  } catch {
    return null;
  }
}

export async function saveRainyPlanBSnapshot(snapshot: RainyPlanBSnapshot): Promise<void> {
  await db.sync_meta.put({
    key: rainyPlanBKey(snapshot.tripId, snapshot.date),
    value: JSON.stringify(snapshot),
  });
}

/**
 * Reverte APENAS as trocas e adições feitas pelo Plano B de chuva:
 * preserva integralmente qualquer nota, edição ou item novo que o viajante fez depois!
 */
export async function revertRainyPlanB(tripId: string, date: string): Promise<boolean> {
  const snapshot = await getRainyPlanBSnapshot(tripId, date);
  if (!snapshot) return false;

  const updates: Array<{ id: string; changes: { date: string | null; orderKey: string } }> = [];
  for (const m of snapshot.movedItems) {
    const existing = await db.itinerary_items.get(m.id);
    if (!existing || existing.deletedAt) continue;
    updates.push({
      id: m.id,
      changes: {
        date: m.prevDate,
        orderKey: m.prevOrderKey,
      },
    });
  }

  if (updates.length > 0) {
    await batchUpdateRecords('itinerary_items', updates, {
      recordUndo: true,
      undoLabel: 'rainy_plan_b_revert',
    });
  }

  for (const addedId of snapshot.addedItemIds) {
    const existing = await db.itinerary_items.get(addedId);
    if (existing && !existing.deletedAt) {
      await softDeleteRecord('itinerary_items', addedId, {
        recordUndo: false,
      });
    }
  }

  await db.sync_meta.delete(rainyPlanBKey(tripId, date));
  return true;
}
