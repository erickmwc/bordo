import Dexie, { type Table } from 'dexie';
import {
  APP_CONFIG,
  createSyncMetadata,
  newId,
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
  type SyncTableName,
  type TrackPoint,
  type Trip,
  type TripDocument,
  type TripMember,
  type TripPhoto,
  type TripStep,
  type UserProfile,
} from '@bordo/core';

export interface OutboxEntry {
  id: string;
  table: SyncTableName;
  recordId: string;
  op: 'upsert' | 'delete';
  patch: Record<string, unknown>;
  fieldUpdatedAt: Record<string, string>;
  createdAt: string;
  retryCount: number;
  lastError: string | null;
}

export interface SyncMetaEntry {
  key: string;
  value: string;
}

export interface FileBlobEntry {
  id: string;
  mimeType: string;
  fileName: string;
  size: number;
  data: Blob;
  localOnly: boolean;
  createdAt: string;
}

export class BordoDatabase extends Dexie {
  users!: Table<UserProfile, string>;
  trips!: Table<Trip, string>;
  trip_members!: Table<TripMember, string>;
  destinations!: Table<Destination, string>;
  day_notes!: Table<DayNote, string>;
  places!: Table<Place, string>;
  itinerary_items!: Table<ItineraryItem, string>;
  reservations!: Table<Reservation, string>;
  documents!: Table<TripDocument, string>;
  checklists!: Table<Checklist, string>;
  checklist_items!: Table<ChecklistItem, string>;
  payment_methods!: Table<PaymentMethod, string>;
  currency_lots!: Table<CurrencyLot, string>;
  expenses!: Table<Expense, string>;
  offline_packs!: Table<OfflinePack, string>;
  track_points!: Table<TrackPoint, string>;
  steps!: Table<TripStep, string>;
  photos!: Table<TripPhoto, string>;

  // Tabelas internas do aparelho (nunca sincronizadas diretamente)
  outbox!: Table<OutboxEntry, string>;
  sync_meta!: Table<SyncMetaEntry, string>;
  file_blobs!: Table<FileBlobEntry, string>;

  constructor() {
    super('bordo_local_db');
    this.version(1).stores({
      users: 'id, updatedAt, deletedAt',
      trips: 'id, ownerId, startDate, updatedAt, deletedAt',
      trip_members: 'id, tripId, userId, updatedAt, deletedAt',
      destinations: 'id, tripId, arrivalDate, orderKey, updatedAt, deletedAt',
      day_notes: 'id, [tripId+date], tripId, updatedAt, deletedAt',
      places: 'id, name, city, osmId, *searchKeys, updatedAt, deletedAt',
      itinerary_items: 'id, tripId, [tripId+date], date, orderKey, placeId, updatedAt, deletedAt',
      reservations: 'id, tripId, type, startAt, updatedAt, deletedAt',
      documents: 'id, tripId, type, localOnly, updatedAt, deletedAt',
      checklists: 'id, tripId, orderKey, updatedAt, deletedAt',
      checklist_items: 'id, tripId, checklistId, orderKey, done, updatedAt, deletedAt',
      payment_methods: 'id, userId, updatedAt, deletedAt',
      currency_lots: 'id, userId, tripId, currency, updatedAt, deletedAt',
      expenses: 'id, tripId, occurredAt, updatedAt, deletedAt',
      offline_packs: 'id, tripId, destinationId, status, isWorldBase, updatedAt, deletedAt',
      outbox: 'id, table, recordId, createdAt',
      sync_meta: 'key',
      file_blobs: 'id, localOnly, createdAt',
    });

    // Fase 4: evolução aditiva para rastreio GPS, passos detectados e fotos EXIF
    this.version(2).stores({
      users: 'id, updatedAt, deletedAt',
      trips: 'id, ownerId, startDate, updatedAt, deletedAt',
      trip_members: 'id, tripId, userId, updatedAt, deletedAt',
      destinations: 'id, tripId, arrivalDate, orderKey, updatedAt, deletedAt',
      day_notes: 'id, [tripId+date], tripId, updatedAt, deletedAt',
      places: 'id, name, city, osmId, *searchKeys, updatedAt, deletedAt',
      itinerary_items: 'id, tripId, [tripId+date], date, orderKey, placeId, updatedAt, deletedAt',
      reservations: 'id, tripId, type, startAt, updatedAt, deletedAt',
      documents: 'id, tripId, type, localOnly, updatedAt, deletedAt',
      checklists: 'id, tripId, orderKey, updatedAt, deletedAt',
      checklist_items: 'id, tripId, checklistId, orderKey, done, updatedAt, deletedAt',
      payment_methods: 'id, userId, updatedAt, deletedAt',
      currency_lots: 'id, userId, tripId, currency, updatedAt, deletedAt',
      expenses: 'id, tripId, occurredAt, updatedAt, deletedAt',
      offline_packs: 'id, tripId, destinationId, status, isWorldBase, updatedAt, deletedAt',
      track_points: 'id, tripId, [tripId+recordedAt], recordedAt, updatedAt, deletedAt',
      steps: 'id, tripId, [tripId+date], startedAt, placeId, updatedAt, deletedAt',
      photos: 'id, tripId, stepId, takenAt, updatedAt, deletedAt',
      outbox: 'id, table, recordId, createdAt',
      sync_meta: 'key',
      file_blobs: 'id, localOnly, createdAt',
    });
  }
}

export const db = new BordoDatabase();

export const LOCAL_DEVICE_KEY = 'local_device_id';
export const ACTIVE_USER_KEY = 'active_user_id';
const PROFILE_ID = 'local-primary-profile';

/**
 * Garante um identificador estável para este aparelho (modo local sem login)
 * e inicializa o perfil padrão do usuário na primeira abertura.
 */
export async function ensureLocalDeviceAndProfile(): Promise<{
  actorId: string;
  profile: UserProfile;
}> {
  let deviceMeta = await db.sync_meta.get(LOCAL_DEVICE_KEY);
  if (!deviceMeta) {
    deviceMeta = { key: LOCAL_DEVICE_KEY, value: `device-${newId()}` };
    await db.sync_meta.put(deviceMeta);
  }

  const activeUserMeta = await db.sync_meta.get(ACTIVE_USER_KEY);
  const actorId = activeUserMeta?.value || deviceMeta.value;

  let profile = await db.users.get(PROFILE_ID);
  if (!profile) {
    // Perfil de fábrica com data mínima: ao entrar na conta em um aparelho novo, qualquer
    // preferência já salva no servidor vence estes valores padrão.
    const ts = new Date(0).toISOString();
    profile = {
      ...createSyncMetadata(
        actorId,
        ['name', 'locale', 'country', 'homeCurrency', 'distanceUnit', 'firstDayOfWeek'],
        ts,
        PROFILE_ID,
      ),
      name: 'Viajante',
      locale: APP_CONFIG.defaultLocale,
      country: APP_CONFIG.defaultCountry,
      homeCurrency: APP_CONFIG.defaultHomeCurrency,
      distanceUnit: APP_CONFIG.defaultDistanceUnit,
      firstDayOfWeek: APP_CONFIG.defaultFirstDayOfWeek,
    };
    await db.users.put(profile);
  }

  return { actorId, profile };
}

export async function getCurrentActorId(): Promise<string> {
  const active = await db.sync_meta.get(ACTIVE_USER_KEY);
  if (active?.value) return active.value;
  const device = await db.sync_meta.get(LOCAL_DEVICE_KEY);
  if (device?.value) return device.value;
  const created = { key: LOCAL_DEVICE_KEY, value: `device-${newId()}` };
  await db.sync_meta.put(created);
  return created.value;
}

export async function setActiveAuthenticatedUser(userId: string | null): Promise<void> {
  if (userId) {
    await db.sync_meta.put({ key: ACTIVE_USER_KEY, value: userId });
  } else {
    await db.sync_meta.delete(ACTIVE_USER_KEY);
  }
}
