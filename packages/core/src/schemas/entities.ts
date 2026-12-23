import { z } from 'zod';
import {
  BboxSchema,
  CurrencyCodeSchema,
  DateStringSchema,
  DecimalStringSchema,
  SyncableFieldsSchema,
} from './common.js';

// 1. Perfil do usuário
export const DistanceUnitSchema = z.enum(['km', 'mi']);
export type DistanceUnit = z.infer<typeof DistanceUnitSchema>;

export const UserProfileSchema = SyncableFieldsSchema.extend({
  name: z.string().min(1),
  email: z.string().email().optional(),
  locale: z.string().default('pt-BR'),
  country: z.string().length(2).default('BR'),
  homeCurrency: CurrencyCodeSchema.default('BRL'),
  distanceUnit: DistanceUnitSchema.default('km'),
  firstDayOfWeek: z.number().int().min(0).max(6).default(1),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

// 2. Viagens
export const TripSchema = SyncableFieldsSchema.extend({
  title: z.string().min(1),
  coverImage: z.string().nullable().default(null),
  startDate: DateStringSchema,
  endDate: DateStringSchema,
  baseCurrency: CurrencyCodeSchema.default('BRL'),
  colorSeed: z.number().int().default(0),
  ownerId: z.string().min(1),
  isDemo: z.boolean().default(false),
  /** Ritmo escolhido no Autoplanejador: define quantas horas cabem em um dia */
  pace: z.enum(['relaxed', 'balanced', 'intense']).optional(),
});
export type Trip = z.infer<typeof TripSchema>;

// 3. Membros da viagem
export const TripMemberRoleSchema = z.enum(['owner', 'editor', 'viewer', 'follower']);
export type TripMemberRole = z.infer<typeof TripMemberRoleSchema>;

export const TripMemberStatusSchema = z.enum(['pending', 'accepted', 'declined']);
export type TripMemberStatus = z.infer<typeof TripMemberStatusSchema>;

export const TripMemberSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  userId: z.string().nullable().default(null),
  invitedEmail: z.string().email().nullable().default(null),
  displayName: z.string().nullable().default(null),
  role: TripMemberRoleSchema.default('editor'),
  status: TripMemberStatusSchema.default('accepted'),
});
export type TripMember = z.infer<typeof TripMemberSchema>;

// 4. Destinos (cidades da viagem)
export const DestinationSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  name: z.string().min(1),
  countryCode: z.string().length(2),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  bbox: BboxSchema.nullable().default(null),
  arrivalDate: DateStringSchema,
  departureDate: DateStringSchema,
  orderKey: z.string().min(1),
});
export type Destination = z.infer<typeof DestinationSchema>;

// 5. Notas do dia
export const DayNoteSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  date: DateStringSchema,
  title: z.string().nullable().default(null),
  note: z.string().default(''),
});
export type DayNote = z.infer<typeof DayNoteSchema>;

// 6. Lugares (catálogo / cache compartilhado)
export const PlaceSourceSchema = z.enum([
  'photon',
  'nominatim',
  'manual',
  'google_link',
  'wikidata',
]);
export type PlaceSource = z.infer<typeof PlaceSourceSchema>;

export const PlaceCategorySchema = z.enum([
  'attraction',
  'museum',
  'monument',
  'park',
  'viewpoint',
  'church',
  'memorial',
  'restaurant',
  'cafe',
  'lodging',
  'transport',
  'shopping',
  'other',
]);
export type PlaceCategory = z.infer<typeof PlaceCategorySchema>;

export const PlaceSchema = SyncableFieldsSchema.extend({
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().nullable().default(null),
  city: z.string().nullable().default(null),
  countryCode: z.string().length(2).nullable().default(null),
  category: PlaceCategorySchema.default('attraction'),
  source: PlaceSourceSchema.default('manual'),
  osmId: z.string().nullable().default(null),
  wikidataId: z.string().nullable().default(null),
  openingHours: z.string().nullable().default(null),
  website: z.string().nullable().default(null),
  wikipediaSummary: z.string().nullable().default(null),
  photoUrl: z.string().nullable().default(null),
  photoAuthor: z.string().nullable().default(null),
  photoLicense: z.string().nullable().default(null),
  popularity: z.number().min(0).default(0),
  searchKeys: z.array(z.string()).default([]),
  /** Nome no idioma do lugar: é como o Google Maps o encontra melhor */
  localName: z.string().nullable().optional(),
  /** Link do Google Maps informado pelo viajante (vale mais que a busca pelo nome) */
  mapsUrl: z.string().nullable().optional(),
  /** Snapshot local dos campos de clima (preservados mesmo se o guia do país for removido) */
  indoor: z.boolean().nullable().optional(),
  goodOnRainyDay: z.boolean().nullable().optional(),
  weatherSensitivity: z.enum(['low', 'medium', 'high']).nullable().optional(),
});
export type Place = z.infer<typeof PlaceSchema>;

// 7. Itens do roteiro
export const ItineraryItemTypeSchema = z.enum([
  'visit',
  'meal',
  'activity',
  'transport',
  'note',
]);
export type ItineraryItemType = z.infer<typeof ItineraryItemTypeSchema>;

export const ItineraryItemStatusSchema = z.enum(['planned', 'done', 'skipped']);
export type ItineraryItemStatus = z.infer<typeof ItineraryItemStatusSchema>;

export const ItineraryItemLinkSchema = z.object({
  label: z.string().min(1),
  url: z.string().url(),
});

export const ItineraryItemSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  /** Nulo = Banco de ideias */
  date: DateStringSchema.nullable().default(null),
  orderKey: z.string().min(1),
  type: ItineraryItemTypeSchema.default('visit'),
  placeId: z.string().nullable().default(null),
  title: z.string().min(1),
  /** HH:mm opcional (quando preenchido, é mantido fixo na otimização do dia) */
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .default(null),
  durationMinutes: z.number().int().min(0).nullable().default(null),
  cost: DecimalStringSchema.nullable().default(null),
  currency: CurrencyCodeSchema.nullable().default(null),
  notes: z.string().default(''),
  links: z.array(ItineraryItemLinkSchema).default([]),
  attachmentIds: z.array(z.string()).default([]),
  status: ItineraryItemStatusSchema.default('planned'),
});
export type ItineraryItem = z.infer<typeof ItineraryItemSchema>;

// 8. Reservas
export const ReservationTypeSchema = z.enum([
  'flight',
  'lodging',
  'train',
  'bus',
  'car',
  'event',
  'restaurant',
  'other',
]);
export type ReservationType = z.infer<typeof ReservationTypeSchema>;

export const ReservationParsedBySchema = z.enum(['manual', 'jsonld', 'template', 'llm']);
export type ReservationParsedBy = z.infer<typeof ReservationParsedBySchema>;

export const ReservationSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  type: ReservationTypeSchema,
  provider: z.string().min(1),
  confirmationCode: z.string().nullable().default(null),
  /** ISO-8601 completo ou YYYY-MM-DDTHH:mm acompanhado de startTimeZone */
  startAt: z.string().min(1),
  startTimeZone: z.string().default('UTC'),
  endAt: z.string().min(1),
  endTimeZone: z.string().default('UTC'),
  originName: z.string().nullable().default(null),
  originLat: z.number().min(-90).max(90).nullable().default(null),
  originLng: z.number().min(-180).max(180).nullable().default(null),
  destinationName: z.string().nullable().default(null),
  destinationLat: z.number().min(-90).max(90).nullable().default(null),
  destinationLng: z.number().min(-180).max(180).nullable().default(null),
  placeId: z.string().nullable().default(null),
  address: z.string().nullable().default(null),
  city: z.string().nullable().default(null),
  gateOrPlatform: z.string().nullable().default(null),
  travelers: z.array(z.string()).default([]),
  price: DecimalStringSchema.nullable().default(null),
  currency: CurrencyCodeSchema.nullable().default(null),
  documentId: z.string().nullable().default(null),
  /** Link do Google Maps do local */
  mapsUrl: z.string().nullable().optional(),
  /** Página da reserva (Airbnb, Booking, companhia...) */
  bookingUrl: z.string().nullable().optional(),
  notes: z.string().default(''),
  parsedBy: ReservationParsedBySchema.default('manual'),
});
export type Reservation = z.infer<typeof ReservationSchema>;

// 9. Documentos
export const DocumentTypeSchema = z.enum([
  'passport',
  'insurance',
  'boarding_pass',
  'voucher',
  'ticket',
  'visa',
  'other',
]);
export type DocumentType = z.infer<typeof DocumentTypeSchema>;

export const TripDocumentSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  personName: z.string().nullable().default(null),
  type: DocumentTypeSchema.default('other'),
  title: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().min(0).default(0),
  blobId: z.string().min(1),
  remoteFile: z.string().nullable().default(null),
  /** Sensível: nunca sobe para o servidor */
  localOnly: z.boolean().default(false),
  expiresAt: DateStringSchema.nullable().default(null),
});
export type TripDocument = z.infer<typeof TripDocumentSchema>;

// 10. Checklists
export const ChecklistTemplateSourceSchema = z.enum([
  'schengen',
  'luggage',
  'before_leaving',
  'custom',
]);
export type ChecklistTemplateSource = z.infer<typeof ChecklistTemplateSourceSchema>;

export const ChecklistSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  title: z.string().min(1),
  templateSource: ChecklistTemplateSourceSchema.default('custom'),
  orderKey: z.string().min(1),
});
export type Checklist = z.infer<typeof ChecklistSchema>;

export const ChecklistItemSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  checklistId: z.string().min(1),
  text: z.string().min(1),
  assignee: z.string().nullable().default(null),
  dueDate: DateStringSchema.nullable().default(null),
  done: z.boolean().default(false),
  /** Marca itens obrigatórios verificados pelo Painel de Saúde (ex.: documentos Schengen) */
  isRequiredDocument: z.boolean().default(false),
  orderKey: z.string().min(1),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

// 11. Meios de pagamento, lotes de câmbio e gastos (telas na Fase 3; tipos/tabelas já na Fase 0)
export const PaymentMethodTypeSchema = z.enum([
  'credit_card',
  'debit_card',
  'prepaid_multicurrency',
  'cash',
  'other',
]);
export type PaymentMethodType = z.infer<typeof PaymentMethodTypeSchema>;

export const PaymentMethodSchema = SyncableFieldsSchema.extend({
  userId: z.string().min(1),
  name: z.string().min(1),
  type: PaymentMethodTypeSchema,
  billingCurrency: CurrencyCodeSchema,
  /** Tarifa percentual padrão (ex.: "5.38" para 5,38%), digitada pelo usuário */
  defaultFeePercent: DecimalStringSchema.default('0'),
  /** Tarifa fixa por transação na moeda de cobrança */
  defaultFeeFixed: DecimalStringSchema.default('0'),
  countryCode: z.string().length(2).nullable().default(null),
});
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const CurrencyLotSchema = SyncableFieldsSchema.extend({
  userId: z.string().min(1),
  tripId: z.string().nullable().default(null),
  currency: CurrencyCodeSchema,
  amountPurchased: DecimalStringSchema,
  amountRemaining: DecimalStringSchema,
  totalPaid: DecimalStringSchema,
  paidCurrency: CurrencyCodeSchema,
  /** Custo efetivo por 1 unidade de `currency` expresso em `paidCurrency` */
  effectiveRate: DecimalStringSchema,
  purchasedAt: z.string().min(1),
  notes: z.string().default(''),
});
export type CurrencyLot = z.infer<typeof CurrencyLotSchema>;

export const ExpenseCategorySchema = z.enum([
  'lodging',
  'food',
  'transport',
  'activities',
  'shopping',
  'insurance',
  'fees',
  'other',
]);
export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>;

export const ExpenseSplitModeSchema = z.enum(['exact', 'percent', 'shares']);
export type ExpenseSplitMode = z.infer<typeof ExpenseSplitModeSchema>;

export const ExpenseSplitSchema = z.object({
  memberId: z.string().min(1),
  mode: ExpenseSplitModeSchema,
  value: DecimalStringSchema,
});
export type ExpenseSplit = z.infer<typeof ExpenseSplitSchema>;

export const RateSourceSchema = z.enum([
  'reference_estimate',
  'card_statement',
  'currency_lot',
  'manual',
]);
export type RateSource = z.infer<typeof RateSourceSchema>;

export const ConversionStatusSchema = z.enum(['estimated', 'confirmed']);
export type ConversionStatus = z.infer<typeof ConversionStatusSchema>;

export const ExpenseConversionSchema = z.object({
  billingCurrency: CurrencyCodeSchema,
  /** 1 unidade da moeda original = rateUsed na moeda de cobrança */
  rateUsed: DecimalStringSchema,
  rateSource: RateSourceSchema,
  feesPercent: DecimalStringSchema.default('0'),
  feesFixed: DecimalStringSchema.default('0'),
  amountCharged: DecimalStringSchema,
  status: ConversionStatusSchema.default('estimated'),
  referenceRate: DecimalStringSchema.nullable().default(null),
});
export type ExpenseConversion = z.infer<typeof ExpenseConversionSchema>;

/** Quanto deste gasto saiu de cada lote de dinheiro vivo (permite devolver o saldo ao apagar/editar) */
export const LotConsumptionSchema = z.object({
  lotId: z.string().min(1),
  amount: DecimalStringSchema,
});
export type LotConsumption = z.infer<typeof LotConsumptionSchema>;

export const ExpenseSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  occurredAt: z.string().min(1),
  timeZone: z.string().default('UTC'),
  description: z.string().min(1),
  category: ExpenseCategorySchema.default('other'),
  placeId: z.string().nullable().default(null),
  originalAmount: DecimalStringSchema,
  originalCurrency: CurrencyCodeSchema,
  paymentMethodId: z.string().nullable().default(null),
  paidBy: z.string().min(1),
  splits: z.array(ExpenseSplitSchema).default([]),
  receiptDocumentId: z.string().nullable().default(null),
  conversion: ExpenseConversionSchema,
  /** Ausente em gastos gravados antes desta informação existir */
  lotConsumptions: z.array(LotConsumptionSchema).optional(),
});
export type Expense = z.infer<typeof ExpenseSchema>;

// 12. Pacotes de mapa offline
export const OfflinePackStatusSchema = z.enum(['idle', 'downloading', 'ready', 'error']);
export type OfflinePackStatus = z.infer<typeof OfflinePackStatusSchema>;

export const OfflinePackSchema = SyncableFieldsSchema.extend({
  tripId: z.string().nullable().default(null),
  destinationId: z.string().nullable().default(null),
  name: z.string().min(1),
  bbox: BboxSchema,
  maxZoom: z.number().int().min(1).max(16),
  sizeBytes: z.number().int().min(0).default(0),
  baseVersion: z.string().min(1),
  status: OfflinePackStatusSchema.default('idle'),
  localPath: z.string().nullable().default(null),
  isWorldBase: z.boolean().default(false),
});
export type OfflinePack = z.infer<typeof OfflinePackSchema>;

// 13. Captura da Fase 4 (rastreio GPS, passos e fotos EXIF)
export const TrackPointSourceSchema = z.enum(['gps', 'imported', 'simulated']);
export type TrackPointSource = z.infer<typeof TrackPointSourceSchema>;

export const TrackPointSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  recordedAt: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).nullable().default(null),
  altitudeMeters: z.number().nullable().default(null),
  speedMps: z.number().min(0).nullable().default(null),
  source: TrackPointSourceSchema.default('gps'),
});
export type TrackPoint = z.infer<typeof TrackPointSchema>;

export const TripStepSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  date: DateStringSchema,
  startedAt: z.string().min(1),
  endedAt: z.string().min(1),
  centerLat: z.number().min(-90).max(90),
  centerLng: z.number().min(-180).max(180),
  placeId: z.string().nullable().default(null),
  itineraryItemId: z.string().nullable().default(null),
  title: z.string().min(1),
  note: z.string().default(''),
  isAutoDetected: z.boolean().default(true),
});
export type TripStep = z.infer<typeof TripStepSchema>;

export const PhotoExifSourceSchema = z.enum(['exif', 'file_mtime', 'manual']);
export type PhotoExifSource = z.infer<typeof PhotoExifSourceSchema>;

export const TripPhotoSchema = SyncableFieldsSchema.extend({
  tripId: z.string().min(1),
  stepId: z.string().nullable().default(null),
  takenAt: z.string().min(1),
  lat: z.number().min(-90).max(90).nullable().default(null),
  lng: z.number().min(-180).max(180).nullable().default(null),
  blobId: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().min(0).default(0),
  localPath: z.string().default(''),
  remoteFile: z.string().nullable().default(null),
  caption: z.string().default(''),
  exifSource: PhotoExifSourceSchema.default('exif'),
});
export type TripPhoto = z.infer<typeof TripPhotoSchema>;

export type SyncTableName =
  | 'users'
  | 'trips'
  | 'trip_members'
  | 'destinations'
  | 'day_notes'
  | 'places'
  | 'itinerary_items'
  | 'reservations'
  | 'documents'
  | 'checklists'
  | 'checklist_items'
  | 'payment_methods'
  | 'currency_lots'
  | 'expenses'
  | 'offline_packs'
  | 'track_points'
  | 'steps'
  | 'photos';

export const SYNCABLE_TABLES: readonly SyncTableName[] = [
  'users',
  'trips',
  'trip_members',
  'destinations',
  'day_notes',
  'places',
  'itinerary_items',
  'reservations',
  'documents',
  'checklists',
  'checklist_items',
  'payment_methods',
  'currency_lots',
  'expenses',
  'track_points',
  'steps',
  'photos',
] as const;
