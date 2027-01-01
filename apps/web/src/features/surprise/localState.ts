/**
 * O que fica neste aparelho sobre a viagem surpresa: a chave de entrada, a última tela vista (para
 * abrir sem internet) e, no aparelho de quem planeja, qual viagem do Bordo está lacrada.
 */
import { db } from '@/db/database';
import type { ItineraryMode, SurpriseState } from './api';

const SESSION_KEY = 'surprise_session';
const LAST_STATE_KEY = 'surprise_last_state';
const IMPORTED_KEY = 'surprise_imported';
/** Vai no backup (`PORTABLE_META_PREFIXES`): a viagem restaurada em outro aparelho segue lacrada. */
export const SEAL_KEY = 'surprise_seal';

/** Viagem do Bordo ligada à surpresa que esta pessoa está planejando. */
export interface TripSeal {
  tripId: string;
  roundId: string;
  mode: ItineraryMode;
  /** O último roteiro mandado ao serviço */
  digest: string | null;
  /** Enquanto `true`, a viagem aparece sem nome e só abre com o PIN */
  sealed: boolean;
  pin: { salt: string; hash: string } | null;
}

/** Partes do roteiro que já entraram no Bordo do passageiro. */
export interface ImportedTrip {
  roundId: string;
  tripId: string;
  parts: string[];
}

async function read<T>(key: string): Promise<T | null> {
  const entry = await db.sync_meta.get(key);
  if (!entry) return null;
  try {
    return JSON.parse(entry.value) as T;
  } catch {
    return null;
  }
}
const write = (key: string, value: unknown) =>
  db.sync_meta.put({ key, value: JSON.stringify(value) });

export const readSession = () => read<{ token: string }>(SESSION_KEY);
export const saveSession = (token: string) => write(SESSION_KEY, { token });
export const readLastState = () => read<SurpriseState>(LAST_STATE_KEY);
export const saveLastState = (state: SurpriseState) => write(LAST_STATE_KEY, state);
export const readSeal = () => read<TripSeal>(SEAL_KEY);
export const saveSeal = (seal: TripSeal) => write(SEAL_KEY, seal);
export const removeSeal = () => db.sync_meta.delete(SEAL_KEY);
export const readImported = () => read<ImportedTrip>(IMPORTED_KEY);
export const saveImported = (imported: ImportedTrip) => write(IMPORTED_KEY, imported);

/** Sair da viagem surpresa. As viagens do Bordo ficam, e a que estava lacrada volta a abrir. */
export const clearSurprise = () =>
  db.sync_meta.bulkDelete([SESSION_KEY, LAST_STATE_KEY, IMPORTED_KEY, SEAL_KEY]);

const toHex = (bytes: Uint8Array) =>
  [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Cópia embaralhada do PIN, só para abrir a viagem lacrada sem internet. Não é um cofre: protege
 * de quem pega o celular emprestado, e o segredo de verdade continua no serviço.
 */
export async function hashPin(
  pin: string,
  salt = toHex(crypto.getRandomValues(new Uint8Array(16))),
) {
  // `crypto.subtle` só existe em endereço seguro (https ou a própria máquina)
  if (!crypto.subtle) return null;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const params = {
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt: encoder.encode(salt),
    iterations: 200_000,
  };
  return { salt, hash: toHex(new Uint8Array(await crypto.subtle.deriveBits(params, key, 256))) };
}
