import { useSyncExternalStore } from 'react';
import { db } from '@/db/database';
import {
  hasDossierToken,
  isOfflineError,
  request,
  setDossierToken,
  setToken,
  SurpriseError,
  type ItineraryMode,
  type SurpriseState,
} from './api';
import {
  clearSurprise,
  hashPin,
  readImported,
  readLastState,
  readSeal,
  readSession,
  removeSeal,
  saveImported,
  saveLastState,
  saveSeal,
  saveSession,
  type TripSeal,
} from './localState';
import { buildTripPackage, importPart } from './tripPackage';

interface StoreState {
  /** `none` = este aparelho não está em nenhuma viagem surpresa */
  status: 'loading' | 'none' | 'ready' | 'unreachable';
  surprise: SurpriseState | null;
  /** Mostrando a última tela guardada, sem conseguir falar com o serviço */
  stale: boolean;
  /** Pasta aberta com o PIN. Vale também para a viagem lacrada do Bordo */
  unlocked: boolean;
}

let state: StoreState = { status: 'loading', surprise: null, stale: false, unlocked: false };
const listeners = new Set<() => void>();
const LOCK_AFTER_HIDDEN_MS = 2 * 60_000;
const LOCAL_TRIES = 5;

function setState(patch: Partial<StoreState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useSurpriseStore = () => useSyncExternalStore(subscribe, () => state);

let refreshing: Promise<void> | null = null;

/** Busca a situação no serviço; sem internet, mostra a última que este aparelho viu. */
export function refreshSurprise(): Promise<void> {
  refreshing ??= loadState().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function loadState(): Promise<void> {
  const session = await readSession();
  if (!session) {
    setToken(null);
    setState({ status: 'none', surprise: null, stale: false, unlocked: false });
    return;
  }
  if (!state.surprise) setToken(session.token);
  try {
    const surprise = await request<SurpriseState>('GET', '/estado');
    await saveLastState(surprise);
    setState({ status: 'ready', surprise, stale: false });
    await afterRefresh(surprise);
  } catch (err) {
    if (err instanceof SurpriseError && err.code === 'entreDeNovo') {
      await leaveLocally();
      return;
    }
    const last = state.surprise ?? (await readLastState());
    setState({ status: last ? 'ready' : 'unreachable', surprise: last, stale: true });
  }
}

/** Tarefas que dependem da situação nova. Nenhuma pode impedir a tela de abrir. */
async function afterRefresh(surprise: SurpriseState): Promise<void> {
  try {
    await updateSeal(surprise);
    if (surprise.view.role === 'host') await sendLinkedTrip(surprise);
    else await importReleasedTrip(surprise);
  } catch (err) {
    console.warn('[bordo] viagem surpresa', err);
  }
}

// ---------- Entrar e sair ----------

export async function enterWith(token: string): Promise<void> {
  await saveSession(token);
  setToken(token);
  setState({ surprise: null, unlocked: false });
  await refreshSurprise();
}

async function leaveLocally(): Promise<void> {
  await clearSurprise();
  setToken(null);
  setState({ status: 'none', surprise: null, stale: false, unlocked: false });
}

export async function leaveSurprise(): Promise<void> {
  // Sem internet o aparelho é esquecido do mesmo jeito
  await request('POST', '/sair', {}).catch(() => {});
  await leaveLocally();
}

export async function deleteSurprise(pin: string): Promise<void> {
  await request('POST', '/apagar', { pin });
  await leaveLocally();
}

// ---------- Pasta do anfitrião ----------

let localTries = 0;
/** Do último PIN aceito, para lacrar com ele a viagem que for ligada depois */
let pinCopy: TripSeal['pin'] = null;

/** Abre a pasta com o PIN. Sem internet, abre só a viagem lacrada deste aparelho. */
export async function unlock(pin: string): Promise<void> {
  try {
    const { dossierToken } = await request<{ dossierToken: string }>('POST', '/dossie/abrir', {
      pin,
    });
    setDossierToken(dossierToken);
    pinCopy = await hashPin(pin);
    const seal = await readSeal();
    if (seal) await saveSeal({ ...seal, pin: pinCopy });
  } catch (err) {
    if (!isOfflineError(err)) throw err;
    await unlockOffline(pin);
  }
  localTries = 0;
  setState({ unlocked: true });
}

async function unlockOffline(pin: string): Promise<void> {
  const stored = (await readSeal())?.pin;
  if (!stored) throw new SurpriseError('offline');
  if (localTries >= LOCAL_TRIES) throw new SurpriseError('pinSemInternet');
  const typed = await hashPin(pin, stored.salt);
  if (typed?.hash === stored.hash) return;
  localTries += 1;
  throw new SurpriseError('pinErrado', { left: LOCAL_TRIES - localTries });
}

export function lock(): void {
  const wasOpen = hasDossierToken();
  setDossierToken(null);
  if (state.unlocked) setState({ unlocked: false });
  if (wasOpen) void request('POST', '/dossie/trancar', {}).catch(() => {});
}

/** O serviço fechou a pasta por conta própria (20 minutos parada): a tela acompanha. */
export function noteFolderClosed(): void {
  setDossierToken(null);
  setState({ unlocked: false });
}

export async function changePin(current: string, next: string): Promise<void> {
  await request('POST', '/pin', { current, next });
  const seal = await readSeal();
  if (seal) await saveSeal({ ...seal, pin: await hashPin(next) });
}

/** Com o app em segundo plano por mais de 2 minutos, a pasta tranca sozinha. */
export function watchVisibility(): () => void {
  let hiddenAt: number | null = null;
  const onChange = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (hiddenAt !== null && Date.now() - hiddenAt > LOCK_AFTER_HIDDEN_MS) lock();
    hiddenAt = null;
    if (state.status !== 'none') void refreshSurprise();
  };
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

// ---------- Viagem do Bordo ligada à surpresa ----------

/** Depois da revelação a viagem deixa de ser segredo; na seguinte, o vínculo antigo some. */
async function updateSeal(surprise: SurpriseState): Promise<void> {
  const seal = await readSeal();
  if (!seal) return;
  if (seal.roundId !== surprise.roundId) await removeSeal();
  else if (seal.sealed && surprise.revealed) await saveSeal({ ...seal, sealed: false });
}

/** Lacra a viagem neste aparelho e manda o roteiro. O PIN local vem de quem abriu a pasta. */
export async function linkTrip(tripId: string, mode: ItineraryMode): Promise<void> {
  const { surprise } = state;
  if (!surprise) return;
  await saveSeal({
    ...{ tripId, mode, roundId: surprise.roundId, digest: null },
    sealed: !surprise.revealed,
    pin: pinCopy,
  });
  await sendLinkedTrip(surprise);
}

export async function unlinkTrip(): Promise<void> {
  await request('DELETE', '/dossie/roteiro');
  await removeSeal();
}

/** Manda o roteiro se ele mudou desde o último envio. */
export async function sendLinkedTrip(surprise = state.surprise): Promise<void> {
  const seal = await readSeal();
  if (!seal || !surprise || seal.roundId !== surprise.roundId) return;
  const pack = await buildTripPackage(seal.tripId, seal.mode, surprise.currency);
  if (!pack || pack.digest === seal.digest) return;
  await request('PUT', '/roteiro', { ...pack, roundId: surprise.roundId });
  await saveSeal({ ...((await readSeal()) ?? seal), digest: pack.digest });
}

/**
 * Traz para o Bordo do passageiro o que já foi liberado. Só depois de ele ver a revelação: antes,
 * a viagem apareceria na lista com o nome do destino.
 */
async function importReleasedTrip(surprise: SurpriseState): Promise<void> {
  const { view, roundId } = surprise;
  if (view.role !== 'passenger' || !view.reveal?.seen || !view.reveal.hasItinerary) return;
  const previous = await readImported();
  const done = previous?.roundId === roundId ? previous.parts : [];
  const { days } = view.reveal;
  const expected = days ? 1 + days.filter((d) => d.released).length : 1;
  if (done.length >= expected) return;
  // Viagem que o passageiro apagou não volta
  if (done.length > 0 && !(await isTripHere(previous!.tripId))) return;

  const { parts } = await request<{
    parts: Array<{ id: string; rows: { trips?: Array<{ id: string }> } }>;
  }>('GET', '/roteiro');
  let tripId = done.length > 0 ? previous!.tripId : '';
  const imported = [...done];
  for (const part of parts) {
    if (imported.includes(part.id)) continue;
    await importPart(part.rows);
    tripId ||= part.rows.trips?.[0]?.id ?? '';
    imported.push(part.id);
  }
  if (tripId) await saveImported({ roundId, tripId, parts: imported });
}

const isTripHere = async (tripId: string) => {
  const trip = await db.trips.get(tripId);
  return Boolean(trip && !trip.deletedAt);
};
