import type { Table } from 'dexie';
import {
  APP_CONFIG,
  buildFieldPatch,
  createSyncMetadata,
  newId,
  nowIso,
  type Checklist,
  type ChecklistItem,
  type CurrencyLot,
  type DayNote,
  type Destination,
  type Expense,
  type ItineraryItem,
  type OfflinePack,
  type PaymentMethod,
  type Place,
  type Reservation,
  type SyncableFields,
  type SyncTableName,
  type TrackPoint,
  type Trip,
  type TripDocument,
  type TripMember,
  type TripPhoto,
  type TripStep,
  type UserProfile,
} from '@bordo/core';
import { db, getCurrentActorId, type OutboxEntry } from './database';

export interface TableEntityMap {
  users: UserProfile;
  trips: Trip;
  trip_members: TripMember;
  destinations: Destination;
  day_notes: DayNote;
  places: Place;
  itinerary_items: ItineraryItem;
  reservations: Reservation;
  documents: TripDocument;
  checklists: Checklist;
  checklist_items: ChecklistItem;
  payment_methods: PaymentMethod;
  currency_lots: CurrencyLot;
  expenses: Expense;
  offline_packs: OfflinePack;
  track_points: TrackPoint;
  steps: TripStep;
  photos: TripPhoto;
}

export interface UndoOperation {
  label: string;
  table: SyncTableName;
  recordId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface UndoTransaction {
  id: string;
  label: string;
  ops: UndoOperation[];
}

type UndoListener = () => void;

class UndoManager {
  private undoStack: UndoTransaction[] = [];
  private redoStack: UndoTransaction[] = [];
  private listeners = new Set<UndoListener>();

  subscribe(listener: UndoListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  push(tx: UndoTransaction): void {
    this.undoStack.push(tx);
    if (this.undoStack.length > APP_CONFIG.maxUndoStackSize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.emit();
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  getUndoCount(): number {
    return this.undoStack.length;
  }

  getRedoCount(): number {
    return this.redoStack.length;
  }

  async undo(): Promise<boolean> {
    const tx = this.undoStack.pop();
    if (!tx) return false;
    const actorId = await getCurrentActorId();
    const ts = nowIso();

    for (let i = tx.ops.length - 1; i >= 0; i--) {
      const op = tx.ops[i]!;
      await applyUndoState(op.table, op.recordId, op.before, actorId, ts);
    }
    this.redoStack.push(tx);
    this.emit();
    notifyOutboxChanged();
    return true;
  }

  async redo(): Promise<boolean> {
    const tx = this.redoStack.pop();
    if (!tx) return false;
    const actorId = await getCurrentActorId();
    const ts = nowIso();

    for (const op of tx.ops) {
      await applyUndoState(op.table, op.recordId, op.after, actorId, ts);
    }
    this.undoStack.push(tx);
    this.emit();
    notifyOutboxChanged();
    return true;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }
}

export const undoManager = new UndoManager();

const outboxListeners = new Set<() => void>();

export function onOutboxChanged(listener: () => void): () => void {
  outboxListeners.add(listener);
  return () => outboxListeners.delete(listener);
}

export function notifyOutboxChanged(): void {
  for (const l of outboxListeners) l();
}

function getTable(tableName: SyncTableName): Table<SyncableFields, string> {
  return db.table(tableName) as unknown as Table<SyncableFields, string>;
}

function shouldSkipSync(tableName: SyncTableName, record: Record<string, unknown>): boolean {
  if (tableName === 'offline_packs') return true;
  if (tableName === 'documents' && record['localOnly'] === true) return true;
  return false;
}

async function enqueueOutbox(
  table: SyncTableName,
  recordId: string,
  op: 'upsert' | 'delete',
  patch: Record<string, unknown>,
  fieldUpdatedAt: Record<string, string>,
): Promise<void> {
  const entry: OutboxEntry = {
    id: newId(),
    table,
    recordId,
    op,
    patch,
    fieldUpdatedAt,
    createdAt: nowIso(),
    retryCount: 0,
    lastError: null,
  };
  await db.outbox.put(entry);
}

async function applyUndoState(
  tableName: SyncTableName,
  recordId: string,
  targetState: Record<string, unknown> | null,
  actorId: string,
  ts: string,
): Promise<void> {
  const table = getTable(tableName);
  const current = (await table.get(recordId)) as Record<string, unknown> | undefined;

  if (targetState === null) {
    // Reverter uma criação marcando deletedAt
    if (current) {
      const { next, patch, touchedFieldTimestamps } = buildFieldPatch(
        current as unknown as SyncableFields,
        { deletedAt: ts } as Partial<SyncableFields>,
        actorId,
        ts,
      );
      await table.put(next);
      if (!shouldSkipSync(tableName, next as unknown as Record<string, unknown>)) {
        await enqueueOutbox(tableName, recordId, 'delete', patch, touchedFieldTimestamps);
      }
    }
    return;
  }

  const targetWithFreshTs: Record<string, unknown> = {
    ...targetState,
    updatedAt: ts,
    updatedBy: actorId,
  };
  const fieldUpdatedAt: Record<string, string> = {};
  for (const k of Object.keys(targetState)) {
    if (!['id', 'createdAt', 'updatedAt', 'updatedBy', 'fieldUpdatedAt'].includes(k)) {
      fieldUpdatedAt[k] = ts;
    }
  }
  targetWithFreshTs['fieldUpdatedAt'] = fieldUpdatedAt;

  await table.put(targetWithFreshTs as unknown as SyncableFields);
  if (!shouldSkipSync(tableName, targetWithFreshTs)) {
    await enqueueOutbox(tableName, recordId, 'upsert', targetWithFreshTs, fieldUpdatedAt);
  }
}

/**
 * Cria um novo registro no Dexie e enfileira na outbox.
 */
export async function createRecord<K extends SyncTableName>(
  tableName: K,
  data: Omit<TableEntityMap[K], keyof SyncableFields> & { id?: string },
  options?: { recordUndo?: boolean; undoLabel?: string },
): Promise<TableEntityMap[K]> {
  const actorId = await getCurrentActorId();
  const ts = nowIso();
  const fieldNames = Object.keys(data).filter((k) => k !== 'id');
  const meta = createSyncMetadata(actorId, fieldNames, ts, data.id ?? newId());
  const fullRecord = {
    ...meta,
    ...data,
    id: meta.id,
  } as unknown as TableEntityMap[K];

  const table = getTable(tableName);
  await db.transaction('rw', [table, db.outbox], async () => {
    await table.put(fullRecord);
    if (!shouldSkipSync(tableName, fullRecord as unknown as Record<string, unknown>)) {
      await enqueueOutbox(
        tableName,
        fullRecord.id,
        'upsert',
        fullRecord as unknown as Record<string, unknown>,
        fullRecord.fieldUpdatedAt,
      );
    }
  });

  if (options?.recordUndo) {
    undoManager.push({
      id: newId(),
      label: options.undoLabel ?? 'create',
      ops: [
        {
          label: options.undoLabel ?? 'create',
          table: tableName,
          recordId: fullRecord.id,
          before: null,
          after: fullRecord as unknown as Record<string, unknown>,
        },
      ],
    });
  }

  notifyOutboxChanged();
  return fullRecord;
}

/**
 * Atualiza parcialmente um registro no Dexie gravando apenas o patch na outbox.
 */
export async function updateRecord<K extends SyncTableName>(
  tableName: K,
  recordId: string,
  changes: Partial<TableEntityMap[K]>,
  options?: { recordUndo?: boolean; undoLabel?: string },
): Promise<TableEntityMap[K] | null> {
  const table = getTable(tableName);
  const existing = (await table.get(recordId)) as TableEntityMap[K] | undefined;
  if (!existing) return null;

  const actorId = await getCurrentActorId();
  const ts = nowIso();
  const { next, patch, touchedFieldTimestamps } = buildFieldPatch(
    existing,
    changes,
    actorId,
    ts,
  );

  if (Object.keys(patch).length === 0) {
    return existing;
  }

  await db.transaction('rw', [table, db.outbox], async () => {
    await table.put(next);
    if (!shouldSkipSync(tableName, next as unknown as Record<string, unknown>)) {
      await enqueueOutbox(
        tableName,
        recordId,
        'upsert',
        patch as Record<string, unknown>,
        touchedFieldTimestamps,
      );
    }
  });

  if (options?.recordUndo) {
    undoManager.push({
      id: newId(),
      label: options.undoLabel ?? 'update',
      ops: [
        {
          label: options.undoLabel ?? 'update',
          table: tableName,
          recordId,
          before: existing as unknown as Record<string, unknown>,
          after: next as unknown as Record<string, unknown>,
        },
      ],
    });
  }

  notifyOutboxChanged();
  return next;
}

/**
 * Executa múltiplas atualizações em uma única transação atômica com 1 entrada no Undo/Redo
 * (ideal para otimização do dia ou movimentação em lote).
 */
export async function batchUpdateRecords<K extends SyncTableName>(
  tableName: K,
  updates: Array<{ id: string; changes: Partial<TableEntityMap[K]> }>,
  options?: { recordUndo?: boolean; undoLabel?: string },
): Promise<void> {
  const table = getTable(tableName);
  const actorId = await getCurrentActorId();
  const ts = nowIso();
  const undoOps: UndoOperation[] = [];

  await db.transaction('rw', [table, db.outbox], async () => {
    for (const item of updates) {
      const existing = (await table.get(item.id)) as TableEntityMap[K] | undefined;
      if (!existing) continue;
      const { next, patch, touchedFieldTimestamps } = buildFieldPatch(
        existing,
        item.changes,
        actorId,
        ts,
      );
      if (Object.keys(patch).length === 0) continue;
      await table.put(next);
      if (!shouldSkipSync(tableName, next as unknown as Record<string, unknown>)) {
        await enqueueOutbox(
          tableName,
          item.id,
          'upsert',
          patch as Record<string, unknown>,
          touchedFieldTimestamps,
        );
      }
      undoOps.push({
        label: options?.undoLabel ?? 'batch',
        table: tableName,
        recordId: item.id,
        before: existing as unknown as Record<string, unknown>,
        after: next as unknown as Record<string, unknown>,
      });
    }
  });

  if (options?.recordUndo && undoOps.length > 0) {
    undoManager.push({
      id: newId(),
      label: options.undoLabel ?? 'batch',
      ops: undoOps,
    });
  }

  notifyOutboxChanged();
}

/**
 * Exclusão lógica (deletedAt = nowIso) com suporte a Undo/Redo e outbox.
 */
export async function softDeleteRecord<K extends SyncTableName>(
  tableName: K,
  recordId: string,
  options?: { recordUndo?: boolean; undoLabel?: string },
): Promise<void> {
  await updateRecord(
    tableName,
    recordId,
    { deletedAt: nowIso() } as Partial<TableEntityMap[K]>,
    { recordUndo: options?.recordUndo ?? true, undoLabel: options?.undoLabel ?? 'delete' },
  );
}
