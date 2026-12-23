import PocketBase, { ClientResponseError } from 'pocketbase';
import {
  mergeRecordFieldByField,
  newId,
  nowIso,
  SYNCABLE_TABLES,
  type SyncableFields,
  type SyncTableName,
} from '@bordo/core';
import { POCKETBASE_URL } from '@/config/services';
import {
  db,
  setActiveAuthenticatedUser,
  type OutboxEntry,
} from '../db/database';
import { dropUnusedOutbox } from '../db/maintenance';
import { onOutboxChanged, shouldSkipSync } from '../db/mutations';

export type SyncStatus = 'saved_local' | 'syncing' | 'synced' | 'offline';

export interface SyncStateSnapshot {
  status: SyncStatus;
  isOnline: boolean;
  isAuthenticated: boolean;
  userEmail: string | null;
  userId: string | null;
  pendingOutbox: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

const COLLECTION_MAP: Record<SyncTableName, string> = {
  users: 'bordo_profiles',
  trips: 'trips',
  trip_members: 'trip_members',
  destinations: 'destinations',
  day_notes: 'day_notes',
  places: 'places',
  itinerary_items: 'itinerary_items',
  reservations: 'reservations',
  documents: 'documents',
  checklists: 'checklists',
  checklist_items: 'checklist_items',
  payment_methods: 'payment_methods',
  currency_lots: 'currency_lots',
  expenses: 'expenses',
  offline_packs: 'offline_packs',
  track_points: 'track_points',
  steps: 'steps',
  photos: 'photos',
};

interface PBRecordEnvelope {
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  deletedAt: string | null;
  fieldUpdatedAt: Record<string, string>;
  payload: Record<string, unknown>;
  /** Carimbo do servidor, usado como cursor (o relógio dos aparelhos pode estar errado) */
  serverUpdatedAt?: string;
}

type Listener = (state: SyncStateSnapshot) => void;

class BordoSyncEngine {
  readonly pb: PocketBase;
  /** `null` quando o app não tem servidor: tudo fica só no aparelho e o login não é oferecido */
  readonly serverUrl = POCKETBASE_URL;
  private listeners = new Set<Listener>();
  private state: SyncStateSnapshot;
  private syncInFlight = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribers: Array<() => Promise<void>> = [];
  private started = false;

  constructor() {
    this.pb = new PocketBase(this.serverUrl ?? undefined);
    this.pb.autoCancellation(false);

    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.state = {
      status: online ? 'saved_local' : 'offline',
      isOnline: online,
      isAuthenticated: this.pb.authStore.isValid,
      userEmail: (this.pb.authStore.record?.['email'] as string | undefined) ?? null,
      userId: this.pb.authStore.record?.id ?? null,
      pendingOutbox: 0,
      lastSyncedAt: null,
      lastError: null,
    };
  }

  getState(): SyncStateSnapshot {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private updateState(partial: Partial<SyncStateSnapshot>): void {
    this.state = { ...this.state, ...partial };
    for (const l of this.listeners) l(this.state);
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await dropUnusedOutbox(this.pb.authStore.isValid);

    const pending = await db.outbox.count();
    const lastMeta = await db.sync_meta.get('last_synced_at');
    this.updateState({
      pendingOutbox: pending,
      lastSyncedAt: lastMeta?.value ?? null,
      isAuthenticated: this.pb.authStore.isValid,
      userEmail: (this.pb.authStore.record?.['email'] as string | undefined) ?? null,
      userId: this.pb.authStore.record?.id ?? null,
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }

    onOutboxChanged(() => {
      void this.refreshOutboxCountAndScheduleSync();
    });

    if (this.pb.authStore.isValid && this.state.isOnline) {
      await setActiveAuthenticatedUser(this.pb.authStore.record?.id ?? null);
      void this.syncNow();
      void this.subscribeRealtime();
    }
  }

  private handleOnline = (): void => {
    this.updateState({
      isOnline: true,
      status: this.pb.authStore.isValid ? 'syncing' : 'saved_local',
    });
    if (this.pb.authStore.isValid) {
      void this.syncNow();
      void this.subscribeRealtime();
    }
  };

  private handleOffline = (): void => {
    this.updateState({ isOnline: false, status: 'offline' });
    void this.unsubscribeRealtime();
  };

  private async refreshOutboxCountAndScheduleSync(): Promise<void> {
    const pending = await db.outbox.count();
    if (!this.state.isOnline) {
      this.updateState({ pendingOutbox: pending, status: 'offline' });
      return;
    }

    if (!this.pb.authStore.isValid) {
      this.updateState({ pendingOutbox: pending, status: 'saved_local' });
      return;
    }

    this.updateState({ pendingOutbox: pending });
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      void this.syncNow();
    }, 350);
  }

  async signUp(email: string, password: string, name: string): Promise<void> {
    await this.pb.collection('users').create({
      email,
      password,
      passwordConfirm: password,
      name,
    });
    await this.signIn(email, password);
  }

  async signIn(email: string, password: string): Promise<void> {
    const authData = await this.pb.collection('users').authWithPassword(email, password);
    const userId = authData.record.id;
    await setActiveAuthenticatedUser(userId);
    await this.resetCursors();

    this.updateState({
      isAuthenticated: true,
      userId,
      userEmail: (authData.record['email'] as string | undefined) ?? email,
      lastError: null,
    });

    // Primeiro login: promover todos os dados criados offline no modo local para subir à conta
    await this.enqueueExistingLocalRecordsForUpload(userId);
    await this.syncNow();
    await this.subscribeRealtime();
  }

  /** Outra conta (ou um servidor refeito) precisa ser lida desde o início. */
  private async resetCursors(): Promise<void> {
    await db.sync_meta.filter((m) => m.key.startsWith('cursor_')).delete();
  }

  async signOut(): Promise<void> {
    await this.unsubscribeRealtime();
    this.pb.authStore.clear();
    await setActiveAuthenticatedUser(null);
    this.updateState({
      isAuthenticated: false,
      userId: null,
      userEmail: null,
      status: this.state.isOnline ? 'saved_local' : 'offline',
      lastError: null,
    });
  }

  private async enqueueExistingLocalRecordsForUpload(userId: string): Promise<void> {
    for (const tableName of SYNCABLE_TABLES) {
      const table = db.table(tableName);
      const rows = (await table.toArray()) as Array<Record<string, unknown>>;
      for (const row of rows) {
        if (shouldSkipSync(tableName, row)) continue;
        const id = row['id'] as string;
        // Se foi criado no modo local (ownerId = device-*), migrar ownerId para o userId autenticado
        if (tableName === 'trips' && typeof row['ownerId'] === 'string' && row['ownerId'].startsWith('device-')) {
          row['ownerId'] = userId;
          await table.put(row);
        }
        const alreadyQueued = await db.outbox
          .where('recordId')
          .equals(id)
          .filter((o) => o.table === tableName)
          .first();
        if (!alreadyQueued) {
          await db.outbox.put({
            id: newId(),
            table: tableName,
            recordId: id,
            op: 'upsert',
            patch: row,
            fieldUpdatedAt: (row['fieldUpdatedAt'] as Record<string, string>) ?? {},
            createdAt: nowIso(),
            retryCount: 0,
            lastError: null,
          });
        }
      }
    }
  }

  async syncNow(): Promise<void> {
    if (this.syncInFlight) return;
    if (!this.state.isOnline) {
      this.updateState({ status: 'offline' });
      return;
    }
    if (!this.pb.authStore.isValid || !this.pb.authStore.record?.id) {
      this.updateState({ status: 'saved_local' });
      return;
    }

    this.syncInFlight = true;
    this.updateState({ status: 'syncing', lastError: null });

    try {
      const userId = this.pb.authStore.record.id;
      await this.pushOutbox(userId);
      await this.pullAllIncremental();

      const syncedAt = nowIso();
      await db.sync_meta.put({ key: 'last_synced_at', value: syncedAt });
      const remaining = await db.outbox.count();

      this.updateState({
        status: remaining === 0 ? 'synced' : 'saved_local',
        pendingOutbox: remaining,
        lastSyncedAt: syncedAt,
        lastError: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro de sincronização';
      const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;
      this.updateState({
        isOnline: onlineNow,
        status: onlineNow ? 'saved_local' : 'offline',
        lastError: msg,
      });
    } finally {
      this.syncInFlight = false;
    }
  }

  private async pushOutbox(userId: string): Promise<void> {
    const entries = await db.outbox.orderBy('createdAt').toArray();
    if (entries.length === 0) return;

    // Agrupar múltiplas entradas do mesmo (table, recordId) para 1 envio limpo
    const grouped = new Map<string, OutboxEntry[]>();
    for (const e of entries) {
      const key = `${e.table}::${e.recordId}`;
      const arr = grouped.get(key) ?? [];
      arr.push(e);
      grouped.set(key, arr);
    }

    for (const batch of grouped.values()) {
      try {
        await this.pushRecord(batch, userId);
      } catch (err) {
        // Sem conexão ou sessão expirada: os próximos falhariam igual
        if (!(err instanceof ClientResponseError) || err.status === 0 || err.status === 401) {
          throw err;
        }
        // O servidor recusou este registro: ele fica na fila sem impedir os demais
        await db.outbox
          .where('id')
          .anyOf(batch.map((b) => b.id))
          .modify((entry) => {
            entry.retryCount += 1;
            entry.lastError = err.message;
          });
      }
    }
  }

  private async pushRecord(batch: OutboxEntry[], userId: string): Promise<void> {
    const first = batch[0]!;
    const colName = COLLECTION_MAP[first.table];
    const table = db.table<SyncableFields, string>(first.table);
    const finish = () => db.outbox.bulkDelete(batch.map((b) => b.id));

    const localRecord = await table.get(first.recordId);
    if (
      !localRecord ||
      shouldSkipSync(first.table, localRecord as unknown as Record<string, unknown>)
    ) {
      await finish();
      return;
    }

    const remoteId = first.table === 'users' ? userId : first.recordId;

    // Se já existe no servidor, juntar campo a campo antes de gravar
    let remoteEnvelope: PBRecordEnvelope | null = null;
    try {
      remoteEnvelope = await this.pb.collection(colName).getOne<PBRecordEnvelope>(remoteId);
    } catch (err) {
      // Só "não encontrado" significa registro novo; outra falha não pode virar sobrescrita
      if (!(err instanceof ClientResponseError) || err.status !== 404) throw err;
    }

    const recordToPush = remoteEnvelope?.payload
      ? await this.mergeIntoLocal(first.table, {
          ...(remoteEnvelope.payload as unknown as SyncableFields),
          id: localRecord.id,
        })
      : localRecord;

    const envelopeBody: Record<string, unknown> = {
      id: remoteId,
      ownerId: userId,
      createdAt: recordToPush.createdAt,
      updatedAt: recordToPush.updatedAt,
      updatedBy: recordToPush.updatedBy,
      deletedAt: recordToPush.deletedAt ?? '',
      fieldUpdatedAt: recordToPush.fieldUpdatedAt ?? {},
      payload: recordToPush,
    };

    // Campos indexáveis auxiliares
    const recObj = recordToPush as unknown as Record<string, unknown>;
    for (const field of ['tripId', 'date', 'title', 'name', 'type', 'checklistId', 'userId']) {
      if (typeof recObj[field] === 'string') envelopeBody[field] = recObj[field];
    }

    if (remoteEnvelope) {
      await this.pb.collection(colName).update(remoteId, envelopeBody);
    } else {
      await this.pb.collection(colName).create(envelopeBody);
    }
    await finish();
  }

  private async pullAllIncremental(): Promise<void> {
    for (const tableName of SYNCABLE_TABLES) {
      const colName = COLLECTION_MAP[tableName];
      const cursorKey = `cursor_${tableName}`;
      const cursorMeta = await db.sync_meta.get(cursorKey);
      const lastUpdated = cursorMeta?.value ?? '';

      // ">=": dois registros podem ter o mesmo carimbo; reaplicar um já visto não muda nada
      const remoteList = await this.pb.collection(colName).getFullList<PBRecordEnvelope>({
        filter: lastUpdated ? `serverUpdatedAt >= "${lastUpdated}"` : '',
        sort: 'serverUpdatedAt',
      });

      for (const env of remoteList) await this.applyRemoteEnvelope(tableName, env);

      const latestCursor = remoteList[remoteList.length - 1]?.serverUpdatedAt;
      if (latestCursor && latestCursor !== lastUpdated) {
        await db.sync_meta.put({ key: cursorKey, value: latestCursor });
      }
    }
  }

  private async applyRemoteEnvelope(
    tableName: SyncTableName,
    env: PBRecordEnvelope,
  ): Promise<void> {
    if (!env.payload) return;
    await this.mergeIntoLocal(tableName, env.payload as unknown as SyncableFields);
  }

  /**
   * Junta a versão remota à local dentro de uma transação, relendo a local: uma edição feita
   * durante a ida e volta ao servidor não pode ser perdida.
   */
  private async mergeIntoLocal(
    tableName: SyncTableName,
    remote: SyncableFields,
  ): Promise<SyncableFields> {
    const table = db.table<SyncableFields, string>(tableName);
    return db.transaction('rw', table, async () => {
      const local = await table.get(remote.id);
      if (!local) {
        await table.put(remote);
        return remote;
      }
      const { merged, changedLocally } = mergeRecordFieldByField(local, remote);
      if (changedLocally) await table.put(merged);
      return merged;
    });
  }

  private async subscribeRealtime(): Promise<void> {
    await this.unsubscribeRealtime();
    if (!this.pb.authStore.isValid) return;

    for (const tableName of SYNCABLE_TABLES) {
      const colName = COLLECTION_MAP[tableName];
      try {
        const unsub = await this.pb.collection(colName).subscribe('*', (event) => {
          if (event.action === 'create' || event.action === 'update') {
            void this.applyRemoteEnvelope(
              tableName,
              event.record as unknown as PBRecordEnvelope,
            );
          }
        });
        this.unsubscribers.push(unsub);
      } catch {
        // Fallback silencioso para polling incremental
      }
    }
  }

  private async unsubscribeRealtime(): Promise<void> {
    const subs = [...this.unsubscribers];
    this.unsubscribers = [];
    for (const fn of subs) {
      try {
        await fn();
      } catch {
        // Ignorar erro ao desconectar SSE
      }
    }
  }
}

export const syncEngine = new BordoSyncEngine();
