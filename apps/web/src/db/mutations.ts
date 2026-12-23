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
import { ACTIVE_USER_KEY, db, getCurrentActorId, type OutboxEntry } from './database';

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

  /** Id da última ação, para que um aviso "Desfazer" só desfaça a ação que anunciou. */
  peekUndoId(): string | null {
    return this.undoStack[this.undoStack.length - 1]?.id ?? null;
  }

  async undo(): Promise<boolean> {
    const tx = this.undoStack.pop();
    if (!tx) return false;
    await applyUndoOperations([...tx.ops].reverse(), 'undo');
    this.redoStack.push(tx);
    this.emit();
    notifyOutboxChanged();
    return true;
  }

  async redo(): Promise<boolean> {
    const tx = this.redoStack.pop();
    if (!tx) return false;
    await applyUndoOperations(tx.ops, 'redo');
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

/** O que nunca sai do aparelho: mapas baixados e documentos "só neste aparelho". */
export function shouldSkipSync(tableName: SyncTableName, record: Record<string, unknown>): boolean {
  if (tableName === 'offline_packs') return true;
  if (tableName === 'documents' && record['localOnly'] === true) return true;
  return false;
}

/** Sem conta conectada não há para onde enviar: no login, `syncEngine` enfileira tudo que existe. */
export async function hasSyncAccount(): Promise<boolean> {
  return Boolean(await db.sync_meta.get(ACTIVE_USER_KEY));
}

async function enqueueOutbox(
  table: SyncTableName,
  recordId: string,
  op: 'upsert' | 'delete',
  patch: Record<string, unknown>,
  fieldUpdatedAt: Record<string, string>,
): Promise<void> {
  if (!(await hasSyncAccount())) return;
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

/**
 * Desfaz/refaz tocando só os campos que a ação alterou: o que foi editado depois em outros campos
 * do mesmo registro é preservado.
 */
async function applyUndoOperations(
  ops: readonly UndoOperation[],
  direction: 'undo' | 'redo',
): Promise<void> {
  const actorId = await getCurrentActorId();
  const ts = nowIso();
  await inWriteTransaction(
    ops.map((op) => op.table),
    async () => {
      for (const op of ops) {
        const current = await getTable(op.table).get(op.recordId);
        if (!current) continue;
        const target = direction === 'undo' ? op.before : op.after;
        const origin = direction === 'undo' ? op.after : op.before;

        const changes: Record<string, unknown> = {};
        if (target === null || origin === null) {
          // Desfazer uma criação apaga; refazer uma criação traz de volta
          changes['deletedAt'] = target === null ? ts : null;
        } else {
          for (const key of new Set([...Object.keys(target), ...Object.keys(origin)])) {
            if (JSON.stringify(target[key]) !== JSON.stringify(origin[key])) {
              // Campo opcional que não existia antes da ação volta a ficar vazio
              changes[key] = target[key] ?? null;
            }
          }
        }
        await writeChanges(op.table, current, changes as Partial<SyncableFields>, actorId, ts);
      }
    },
  );
}

function inWriteTransaction<T>(tables: SyncTableName[], run: () => Promise<T>): Promise<T> {
  const unique = [...new Set(tables)].map((name) => db.table(name));
  return db.transaction('rw', [...unique, db.outbox, db.sync_meta], run);
}

/** Grava o patch campo a campo e o enfileira para sincronização. Exige transação aberta. */
async function writeChanges(
  tableName: SyncTableName,
  existing: SyncableFields,
  changes: Partial<SyncableFields>,
  actorId: string,
  ts: string,
): Promise<SyncableFields | null> {
  const { next, patch, touchedFieldTimestamps } = buildFieldPatch(existing, changes, actorId, ts);
  if (Object.keys(patch).length === 0) return null;
  await getTable(tableName).put(next);
  if (!shouldSkipSync(tableName, next as unknown as Record<string, unknown>)) {
    const op = patch.deletedAt ? 'delete' : 'upsert';
    await enqueueOutbox(
      tableName,
      existing.id,
      op,
      patch as Record<string, unknown>,
      touchedFieldTimestamps,
    );
  }
  return next;
}

type CreateData<K extends SyncTableName> = Omit<TableEntityMap[K], keyof SyncableFields> & {
  id?: string;
};

export type Operation = {
  [K in SyncTableName]:
    | { kind: 'create'; table: K; data: CreateData<K> }
    | { kind: 'update'; table: K; id: string; changes: Partial<TableEntityMap[K]> }
    | { kind: 'delete'; table: K; id: string };
}[SyncTableName];

interface MutationOptions {
  recordUndo?: boolean;
  undoLabel?: string;
}

/**
 * Aplica várias alterações, inclusive em tabelas diferentes, como uma única ação: ou tudo é
 * gravado ou nada é, e um só "Desfazer" reverte o conjunto. Devolve o estado final de cada
 * operação (`null` se o registro não existe ou nada mudou).
 */
export async function commitOperations(
  operations: readonly Operation[],
  options?: MutationOptions,
): Promise<Array<SyncableFields | null>> {
  if (operations.length === 0) return [];
  const actorId = await getCurrentActorId();
  const ts = nowIso();
  const label = options?.undoLabel ?? operations[0]!.kind;
  const undoOps: UndoOperation[] = [];
  const results: Array<SyncableFields | null> = [];

  await inWriteTransaction(
    operations.map((op) => op.table),
    async () => {
      for (const op of operations) {
        const table = getTable(op.table);
        let before: SyncableFields | null = null;
        let after: SyncableFields | null;

        if (op.kind === 'create') {
          const fieldNames = Object.keys(op.data).filter((k) => k !== 'id');
          const meta = createSyncMetadata(actorId, fieldNames, ts, op.data.id ?? newId());
          after = { ...meta, ...op.data, id: meta.id };
          await table.put(after);
          const row = after as unknown as Record<string, unknown>;
          if (!shouldSkipSync(op.table, row)) {
            await enqueueOutbox(op.table, after.id, 'upsert', row, after.fieldUpdatedAt);
          }
        } else {
          before = (await table.get(op.id)) ?? null;
          const changes: Partial<SyncableFields> =
            op.kind === 'delete' ? { deletedAt: ts } : op.changes;
          after = before ? await writeChanges(op.table, before, changes, actorId, ts) : null;
        }

        results.push(after);
        if (after) {
          undoOps.push({
            label,
            table: op.table,
            recordId: after.id,
            before: before as unknown as Record<string, unknown> | null,
            after: after as unknown as Record<string, unknown>,
          });
        }
      }
    },
  );

  if (options?.recordUndo && undoOps.length > 0) {
    undoManager.push({ id: newId(), label, ops: undoOps });
  }
  notifyOutboxChanged();
  return results;
}

/** Cria um novo registro no Dexie. */
export async function createRecord<K extends SyncTableName>(
  tableName: K,
  data: CreateData<K>,
  options?: MutationOptions,
): Promise<TableEntityMap[K]> {
  const op = { kind: 'create', table: tableName, data } as unknown as Operation;
  const [created] = await commitOperations([op], options);
  return created as TableEntityMap[K];
}

/** Atualiza parcialmente um registro. Devolve o registro atual, ou `null` se ele não existe. */
export async function updateRecord<K extends SyncTableName>(
  tableName: K,
  recordId: string,
  changes: Partial<TableEntityMap[K]>,
  options?: MutationOptions,
): Promise<TableEntityMap[K] | null> {
  const op = { kind: 'update', table: tableName, id: recordId, changes } as unknown as Operation;
  const [updated] = await commitOperations([op], options);
  const current = updated ?? (await getTable(tableName).get(recordId)) ?? null;
  return current as TableEntityMap[K] | null;
}

/** Atualiza vários registros de uma tabela com 1 entrada no Desfazer/Refazer. */
export async function batchUpdateRecords<K extends SyncTableName>(
  tableName: K,
  updates: Array<{ id: string; changes: Partial<TableEntityMap[K]> }>,
  options?: MutationOptions,
): Promise<void> {
  await commitOperations(
    updates.map(
      ({ id, changes }) =>
        ({ kind: 'update', table: tableName, id, changes }) as unknown as Operation,
    ),
    options,
  );
}

/** Exclusão lógica (`deletedAt`) com suporte a Desfazer. */
export async function softDeleteRecord<K extends SyncTableName>(
  tableName: K,
  recordId: string,
  options?: MutationOptions,
): Promise<void> {
  await commitOperations([{ kind: 'delete', table: tableName, id: recordId } as Operation], {
    recordUndo: options?.recordUndo ?? true,
    undoLabel: options?.undoLabel ?? 'delete',
  });
}
