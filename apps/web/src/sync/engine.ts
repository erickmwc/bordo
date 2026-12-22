import PocketBase from 'pocketbase';
import {
  mergeRecordFieldByField,
  nowIso,
  SYNCABLE_TABLES,
  type SyncableFields,
  type SyncTableName,
} from '@bordo/core';
import {
  db,
  setActiveAuthenticatedUser,
  type OutboxEntry,
} from '../db/database';
import { onOutboxChanged } from '../db/mutations';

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

const DEFAULT_PB_URL =
  import.meta.env.VITE_POCKETBASE_URL?.trim() ||
  (typeof window !== 'undefined' && window.location.origin
    ? `${window.location.origin}/pb`
    : 'http://127.0.0.1:8090');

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
  updated?: string;
}

type Listener = (state: SyncStateSnapshot) => void;

class BordoSyncEngine {
  readonly pb: PocketBase;
  readonly serverUrl: string;
  private listeners = new Set<Listener>();
  private state: SyncStateSnapshot;
  private syncInFlight = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribers: Array<() => Promise<void>> = [];
  private started = false;

  constructor(url = DEFAULT_PB_URL) {
    this.serverUrl = url;
    this.pb = new PocketBase(url);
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
        if (tableName === 'documents' && row['localOnly'] === true) continue;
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
            id: `${tableName}:${id}:${Date.now()}`,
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

    for (const [, batch] of grouped.entries()) {
      const first = batch[0]!;
      const colName = COLLECTION_MAP[first.table];
      const localRecord = (await db.table(first.table).get(first.recordId)) as
        | SyncableFields
        | undefined;

      if (!localRecord) {
        await db.outbox.bulkDelete(batch.map((b) => b.id));
        continue;
      }

      if (
        first.table === 'documents' &&
        (localRecord as unknown as Record<string, unknown>)['localOnly'] === true
      ) {
        await db.outbox.bulkDelete(batch.map((b) => b.id));
        continue;
      }

      const remoteId = first.table === 'users' ? userId : first.recordId;

      // 1. Verificar se já existe no servidor para fazer merge campo-a-campo antes de gravar
      let remoteEnvelope: PBRecordEnvelope | null = null;
      try {
        remoteEnvelope = (await this.pb
          .collection(colName)
          .getOne(remoteId)) as unknown as PBRecordEnvelope;
      } catch {
        remoteEnvelope = null;
      }

      let recordToPush: SyncableFields = localRecord;
      if (remoteEnvelope?.payload) {
        const remoteRecord = {
          ...(remoteEnvelope.payload as unknown as SyncableFields),
          id: localRecord.id,
        };
        const { merged, changedLocally } = mergeRecordFieldByField(localRecord, remoteRecord);
        recordToPush = merged;
        if (changedLocally) {
          await db.table(first.table).put(merged);
        }
      }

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
      if (typeof recObj['tripId'] === 'string') envelopeBody['tripId'] = recObj['tripId'];
      if (typeof recObj['date'] === 'string') envelopeBody['date'] = recObj['date'];
      if (typeof recObj['title'] === 'string') envelopeBody['title'] = recObj['title'];
      if (typeof recObj['name'] === 'string') envelopeBody['name'] = recObj['name'];
      if (typeof recObj['type'] === 'string') envelopeBody['type'] = recObj['type'];
      if (typeof recObj['checklistId'] === 'string')
        envelopeBody['checklistId'] = recObj['checklistId'];
      if (typeof recObj['userId'] === 'string') envelopeBody['userId'] = recObj['userId'];

      if (remoteEnvelope) {
        await this.pb.collection(colName).update(remoteId, envelopeBody);
      } else {
        await this.pb.collection(colName).create(envelopeBody);
      }

      await db.outbox.bulkDelete(batch.map((b) => b.id));
    }
  }

  private async pullAllIncremental(): Promise<void> {
    for (const tableName of SYNCABLE_TABLES) {
      const colName = COLLECTION_MAP[tableName];
      const cursorKey = `cursor_${tableName}`;
      const cursorMeta = await db.sync_meta.get(cursorKey);
      const lastUpdated = cursorMeta?.value ?? '';

      const filter = lastUpdated ? `updatedAt > "${lastUpdated}"` : '';
      const remoteList = (await this.pb.collection(colName).getFullList({
        filter,
        sort: 'updatedAt',
      })) as unknown as PBRecordEnvelope[];

      let latestCursor = lastUpdated;
      for (const env of remoteList) {
        await this.applyRemoteEnvelope(tableName, env);
        if (env.updatedAt && env.updatedAt > latestCursor) {
          latestCursor = env.updatedAt;
        }
      }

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
    const remoteRecord = env.payload as unknown as SyncableFields;
    const table = db.table(tableName);
    const localRecord = (await table.get(remoteRecord.id)) as SyncableFields | undefined;

    if (!localRecord) {
      await table.put(remoteRecord);
      return;
    }

    const { merged, changedLocally } = mergeRecordFieldByField(localRecord, remoteRecord);
    if (changedLocally) {
      await table.put(merged);
    }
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
