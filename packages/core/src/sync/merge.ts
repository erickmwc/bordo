import type { SyncableFields } from '../schemas/common.js';

const META_FIELDS = new Set(['id', 'createdAt', 'updatedAt', 'updatedBy', 'fieldUpdatedAt']);

export interface MergeResult<T extends SyncableFields> {
  merged: T;
  changedLocally: boolean;
  changedRemotely: boolean;
  winningFieldsFromRemote: string[];
}

/**
 * Compara dois timestamps ISO-8601 com desempate determinístico pelo ator (updatedBy).
 * Retorna > 0 se `a` vence `b`, < 0 se `b` vence `a`, 0 se idênticos.
 */
export function compareFieldVersion(
  tsA: string | undefined,
  actorA: string,
  tsB: string | undefined,
  actorB: string,
): number {
  const a = tsA ?? '';
  const b = tsB ?? '';
  if (a !== b) return a > b ? 1 : -1;
  if (actorA !== actorB) return actorA > actorB ? 1 : -1;
  return 0;
}

/**
 * Resolve conflitos campo a campo (Last-Write-Wins por campo), preservando edições
 * feitas em campos diferentes por dispositivos distintos enquanto offline.
 */
export function mergeRecordFieldByField<T extends SyncableFields>(
  local: T,
  remote: T,
): MergeResult<T> {
  const merged = { ...local } as Record<string, unknown>;
  const mergedFieldUpdatedAt: Record<string, string> = {
    ...(local.fieldUpdatedAt ?? {}),
  };

  const allKeys = new Set<string>([...Object.keys(local), ...Object.keys(remote)]);
  const winningFieldsFromRemote: string[] = [];
  let changedLocally = false;
  let changedRemotely = false;

  for (const key of allKeys) {
    if (META_FIELDS.has(key)) continue;

    const localVal = (local as Record<string, unknown>)[key];
    const remoteVal = (remote as Record<string, unknown>)[key];

    const localTs = local.fieldUpdatedAt?.[key] ?? local.updatedAt;
    const remoteTs = remote.fieldUpdatedAt?.[key] ?? remote.updatedAt;

    if (JSON.stringify(localVal) === JSON.stringify(remoteVal)) {
      // Mesmo valor: manter o timestamp mais recente
      mergedFieldUpdatedAt[key] = localTs >= remoteTs ? localTs : remoteTs;
      continue;
    }

    const cmp = compareFieldVersion(remoteTs, remote.updatedBy, localTs, local.updatedBy);
    if (cmp > 0) {
      merged[key] = remoteVal;
      mergedFieldUpdatedAt[key] = remoteTs;
      winningFieldsFromRemote.push(key);
      changedLocally = true;
    } else {
      mergedFieldUpdatedAt[key] = localTs;
      changedRemotely = true;
    }
  }

  const maxUpdatedAt =
    local.updatedAt >= remote.updatedAt ? local.updatedAt : remote.updatedAt;
  const minCreatedAt =
    local.createdAt <= remote.createdAt ? local.createdAt : remote.createdAt;

  merged.id = local.id;
  merged.createdAt = minCreatedAt;
  merged.updatedAt = maxUpdatedAt;
  merged.updatedBy =
    remote.updatedAt > local.updatedAt ? remote.updatedBy : local.updatedBy;
  merged.fieldUpdatedAt = mergedFieldUpdatedAt;

  return {
    merged: merged as T,
    changedLocally,
    changedRemotely,
    winningFieldsFromRemote,
  };
}

/**
 * Calcula apenas os campos efetivamente alterados (patch mínimo) entre o estado
 * anterior e o novo, atualizando `fieldUpdatedAt` para cada campo tocado.
 */
export function buildFieldPatch<T extends SyncableFields>(
  previous: T,
  changes: Partial<T>,
  actorId: string,
  timestamp: string,
): {
  next: T;
  patch: Partial<T>;
  touchedFieldTimestamps: Record<string, string>;
} {
  const patch: Record<string, unknown> = {};
  const touchedFieldTimestamps: Record<string, string> = {};
  const nextFieldUpdatedAt: Record<string, string> = {
    ...(previous.fieldUpdatedAt ?? {}),
  };

  for (const [key, value] of Object.entries(changes)) {
    if (META_FIELDS.has(key) || value === undefined) continue;
    const prevValue = (previous as Record<string, unknown>)[key];
    if (JSON.stringify(prevValue) !== JSON.stringify(value)) {
      patch[key] = value;
      touchedFieldTimestamps[key] = timestamp;
      nextFieldUpdatedAt[key] = timestamp;
    }
  }

  const next: T = {
    ...previous,
    ...patch,
    updatedAt: timestamp,
    updatedBy: actorId,
    fieldUpdatedAt: nextFieldUpdatedAt,
  };

  return {
    next,
    patch: patch as Partial<T>,
    touchedFieldTimestamps,
  };
}
