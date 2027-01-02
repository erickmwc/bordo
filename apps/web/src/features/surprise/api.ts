import { SURPRISE_API_URL } from '@/config/services';

/** As respostas do serviço (`servidor/surpresas/visoes.mjs`). Valores em centavos. */
export type Phase = 'saving' | 'finalStretch' | 'trip' | 'return';
export type TelegramKind = 'weather' | 'clothes' | 'time' | 'free';
export type MissionKey = 'destination' | 'transport' | 'lodging' | 'itinerary';
export type ExpenseKind = 'transport' | 'lodging' | 'activities' | 'food' | 'other';
export type GradeKey = 'surprise' | 'food' | 'pace' | 'value';
export type ItineraryMode = 'all' | 'daily';

interface ViewHeader {
  number: number;
  home: { code: string; city: string };
  host: string;
  passenger: string;
  phase: Phase;
  today: string;
}

export interface TelegramContent {
  text: string;
  min: number | null;
  max: number | null;
  time: string | null;
  link: string;
  photoId: string | null;
}

export interface PassengerTelegram {
  id: string;
  kind: TelegramKind;
  opensOn: string;
  opensAt: string;
  daysToOpen: number;
  ready: boolean;
  opened: boolean;
  content: TelegramContent | null;
}

export interface Packing {
  conditions: string[];
  extras: string[];
  checked: string[];
}

export interface Guess {
  text: string;
  right: boolean;
}

export interface StampData {
  shape: 'round' | 'oval' | 'rectangle' | 'octagon';
  color: 'terracotta' | 'seagreen' | 'blue' | 'plum' | 'amber';
  tilt: number;
  code: string;
  destination: string;
  date: string | null;
}

export type TripReport = Record<GradeKey, number> & { comment: string };

export interface Homecoming {
  receipt: {
    expenses: Array<{ description: string; amount: number }>;
    total: number;
    saved: number;
    leftover: number;
    over: number;
  };
  report: TripReport | null;
  photos: Array<{ id: string; memberId: string }>;
  maxPhotos: number;
  stamp: StampData;
}

export interface Reveal {
  destination: string;
  code: string;
  key: string;
  seen: boolean;
  guesses: Guess[];
  hasItinerary: boolean;
  days: Array<{ date: string; released: boolean; hint: string }> | null;
}

export interface PassengerView extends ViewHeader {
  role: 'passenger';
  dates: { start: string; end: string } | null;
  daysToGo: number | null;
  progress: number;
  datesStamp: { key: string; fresh: boolean; changed: boolean } | null;
  boarding: string | null;
  telegrams: PassengerTelegram[];
  packing: Packing | null;
  mission: Array<{ key: MissionKey; done: boolean }>;
  sealedGuesses: number;
  vetoes: string[];
  wishes: string[];
  reveal: Reveal | null;
  homecoming: Homecoming | null;
}

export interface LockedDossier extends ViewHeader {
  role: 'host';
}

export interface Dossier extends ViewHeader {
  role: 'host';
  destination: string;
  code: string;
  startDate: string | null;
  endDate: string | null;
  departureTime: string | null;
  notes: string;
  daysToGo: number | null;
  clueWindowStart: string | null;
  mission: Array<{ key: MissionKey; done: boolean }>;
  antiSpoiler: Array<{ key: string; done: boolean }>;
  visa: 'yes' | 'no' | null;
  expenses: Array<{ id: string; description: string; amount: number; category: ExpenseKind }>;
  tripExpenses: Array<{ description: string; amount: number; category: ExpenseKind }>;
  spent: number;
  saved: number;
  goal: number;
  left: number;
  vetoes: string[];
  wishes: string[];
  sealedGuesses: number;
  guesses: Guess[] | null;
  telegrams: Array<{
    id: string;
    kind: TelegramKind;
    opensOn: string;
    opensAt: string;
    content: TelegramContent;
    status: 'scheduled' | 'ready' | 'opened' | 'outside';
  }>;
  packing: Packing & { releaseOn: string | null; released: boolean };
  reveal: { done: boolean; scheduled: { date: string; time: string } | null; code: string };
  itinerary: {
    mode: ItineraryMode;
    tripId: string;
    title: string;
    sentAt: number;
    digest: string;
    days: string[];
  } | null;
  hints: Record<string, string>;
  homecoming: Homecoming | null;
}

export interface CardText {
  preset: string | null;
  text: string | null;
}

export interface Notice extends Partial<CardText> {
  kind: string;
  key?: string;
  count?: number;
  day?: number;
  name?: string;
}

export interface Handover {
  key: string;
  from: string;
  to: string;
  myTurn: boolean;
  number: number;
  carryOver: number;
}

export interface SurpriseState {
  me: { id: string; name: string };
  partner: { name: string; joined: boolean };
  currency: string;
  timeZone: string;
  view: PassengerView | LockedDossier;
  roundId: string;
  revealed: boolean;
  notices: Notice[];
  handover: Handover | null;
}

export interface Savings {
  number: number;
  today: string;
  deadlineDay: number;
  months: number;
  carryOver: number;
  saved: number;
  goal: number;
  deposits: Array<{ id: string; memberId: string; amount: number; date: string; onTime: boolean }>;
  members: Array<{
    id: string;
    name: string;
    monthly: number;
    streak: number;
    toNextCard: number;
    status: 'onTime' | 'paidLate' | 'pending' | 'late';
  }>;
}

export interface Cards {
  mine: Array<CardText & { id: string; fresh: boolean; used: boolean }>;
  partner: { name: string; total: number; used: number };
  deck: Array<CardText & { id: string }>;
  canUse: boolean;
}

export interface PassportPage {
  number: number;
  destination: string;
  start: string;
  end: string;
  host: string;
  passenger: string;
  stamp: StampData;
  report: TripReport | null;
  guesses: Guess[];
  photos: Array<{ id: string; memberId: string }>;
  leftover: number;
}

export interface SurpriseSettings {
  homeCity: string;
  homeCode: string;
  tripsPerYear: number;
  deadlineDay: number;
  currency: string;
  timeZone: string;
  members: Array<{ id: string; name: string; monthly: number }>;
  passportExpiry: string | null;
}

/** `code`: motivo que o serviço deu (os textos ficam em `surprise.errors`); `offline` sem resposta. */
export class SurpriseError extends Error {
  constructor(
    readonly code: string,
    readonly details: Record<string, string | number> = {},
  ) {
    super(`surpresa: ${code}`);
  }
}

export const isOfflineError = (err: unknown) =>
  err instanceof SurpriseError && err.code === 'offline';

const TIMEOUT_MS = 20_000;
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

const credentials: { token: string | null; dossier: string | null } = {
  token: null,
  dossier: null,
};

export function setToken(token: string | null): void {
  credentials.token = token;
  credentials.dossier = null;
}

/** A chave da pasta só existe na memória: recarregar o app já a tranca. */
export function setDossierToken(token: string | null): void {
  credentials.dossier = token;
}

export const hasDossierToken = () => credentials.dossier !== null;

export async function request<T = Record<string, never>>(
  method: Method,
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SURPRISE_API_URL}${path}`, {
      method,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(credentials.token ? { Authorization: `Bearer ${credentials.token}` } : {}),
        ...(credentials.dossier ? { 'X-Bordo-Pasta': credentials.dossier } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new SurpriseError('offline');
  }
  const data = (await res.json().catch(() => null)) as (T & { erro?: string }) | null;
  if (res.ok && data) return data;
  // Sem o serviço atrás do site (versão antiga do servidor), a resposta não é dele
  if (!data?.erro)
    throw new SurpriseError(res.ok || res.status >= 502 ? 'offline' : 'falhaNoServidor');
  const { erro, ...details } = data;
  if (erro === 'pastaTrancada') credentials.dossier = null;
  throw new SurpriseError(erro, details as Record<string, string | number>);
}
