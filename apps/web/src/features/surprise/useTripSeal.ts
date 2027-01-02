import { useLiveQuery } from 'dexie-react-hooks';
import { readImported, readSeal } from './localState';

/** Id da viagem lacrada neste aparelho; `null` = nenhuma; `undefined` = ainda lendo. */
export function useSealedTripId(): string | null | undefined {
  return useLiveQuery(async () => {
    const seal = await readSeal();
    return seal?.sealed ? seal.tripId : null;
  });
}

export function useImportedTripId(roundId: string): string | null {
  return (
    useLiveQuery(async () => {
      const imported = await readImported();
      return imported?.roundId === roundId ? imported.tripId : null;
    }, [roundId]) ?? null
  );
}
