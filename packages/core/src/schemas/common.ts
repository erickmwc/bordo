import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';

/**
 * Gera um identificador UUID v7 ordenável cronologicamente no aparelho.
 */
export function newId(): string {
  return uuidv7();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export const FieldUpdatedAtSchema = z.record(z.string(), z.string());
export type FieldUpdatedAt = z.infer<typeof FieldUpdatedAtSchema>;

export const SyncableFieldsSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  updatedBy: z.string().min(1),
  deletedAt: z.string().nullable().default(null),
  fieldUpdatedAt: FieldUpdatedAtSchema.default({}),
});

export type SyncableFields = z.infer<typeof SyncableFieldsSchema>;

export const BboxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export type Bbox = z.infer<typeof BboxSchema>;

/** Valor monetário sempre armazenado como string decimal (nunca float). */
export const DecimalStringSchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, 'Valor decimal inválido');

export const CurrencyCodeSchema = z
  .string()
  .min(3)
  .max(3)
  .transform((v) => v.toUpperCase());

export const DateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato YYYY-MM-DD');

export function createSyncMetadata(
  actorId: string,
  fieldNames: string[],
  timestamp = nowIso(),
  id = newId(),
): SyncableFields {
  const fieldUpdatedAt: Record<string, string> = {};
  for (const field of fieldNames) {
    fieldUpdatedAt[field] = timestamp;
  }
  return {
    id,
    createdAt: timestamp,
    updatedAt: timestamp,
    updatedBy: actorId,
    deletedAt: null,
    fieldUpdatedAt,
  };
}
