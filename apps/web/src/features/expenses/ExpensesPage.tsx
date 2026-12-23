import Decimal from 'decimal.js';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  MapPin,
  Paperclip,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  evaluateTripHealth,
  formatMoney,
  formatShortDate,
  getTodayLocalDate,
  type Expense,
  type ExpenseCategory,
} from '@bordo/core';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { EmptyState } from '@/components/signature/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { db } from '@/db/database';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import {
  FALLBACK_EUR_RATES,
  DEFAULT_MANUAL_EUR_RATES,
  getAllKnownCurrencyCodes,
  loadFxRatesSnapshot,
  syncDailyFrankfurterRates,
  type FxRatesSnapshot,
} from '@/fx/frankfurter';
import { CurrencyWalletTab, type TravelerOption } from './CurrencyWalletTab';
import {
  ConfirmStatementModal,
  ExpenseFormModal,
  ReceiptViewerModal,
} from './ExpenseModals';
import { buildDeleteExpenseOperations } from './expenseOperations';
import { ExpensesReportsTab } from './ExpensesReportsTab';
import { FxRatesModal } from './FxRatesModal';
import { PaymentMethodsTab } from './PaymentMethodsTab';

const INITIAL_FX_SNAPSHOT: FxRatesSnapshot = {
  source: 'fallback',
  date: getTodayLocalDate(),
  fetchedOn: null,
  ecbRates: { ...FALLBACK_EUR_RATES },
  manualRates: { ...DEFAULT_MANUAL_EUR_RATES },
  table: {
    base: 'EUR',
    rates: { ...FALLBACK_EUR_RATES, ...DEFAULT_MANUAL_EUR_RATES },
  },
};

function computeDiffPct(exp: Expense): Decimal | null {
  if (!exp.conversion.referenceRate) return null;
  try {
    const ref = new Decimal(exp.conversion.referenceRate);
    if (ref.lte(0)) return null;
    const used = new Decimal(exp.conversion.rateUsed);
    return used.minus(ref).div(ref).mul(100);
  } catch {
    return null;
  }
}

function formatPctAbs(dec: Decimal): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(dec.abs().toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber());
}

export function ExpensesPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();

  const profile = useLiveQuery(() => db.users.get('local-primary-profile'));
  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const tripMembers = useLiveQuery(
    () =>
      db.trip_members
        .where('tripId')
        .equals(tripId)
        .filter((m) => !m.deletedAt)
        .toArray(),
    [tripId],
  );
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .sortBy('orderKey'),
    [tripId],
  );
  const places = useLiveQuery(() => db.places.filter((p) => !p.deletedAt).toArray(), []);
  const itineraryItems = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );
  const paymentMethods = useLiveQuery(
    () => db.payment_methods.filter((pm) => !pm.deletedAt).toArray(),
    [],
  );
  const currencyLots = useLiveQuery(
    () =>
      db.currency_lots
        .filter((l) => !l.deletedAt && (l.tripId === tripId || l.tripId === null))
        .reverse()
        .sortBy('purchasedAt'),
    [tripId],
  );
  const expenses = useLiveQuery(
    () =>
      db.expenses
        .where('tripId')
        .equals(tripId)
        .filter((e) => !e.deletedAt)
        .reverse()
        .sortBy('occurredAt'),
    [tripId],
  );

  // Estado das cotações offline / Frankfurter
  const [fxSnapshot, setFxSnapshot] = useState<FxRatesSnapshot>(INITIAL_FX_SNAPSHOT);
  const [fxRefreshing, setFxRefreshing] = useState(false);
  const [fxModalOpen, setFxModalOpen] = useState(false);

  // Abas e modais
  const [activeTab, setActiveTab] = useState('list');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [statementExpense, setStatementExpense] = useState<Expense | null>(null);
  const [receiptDocId, setReceiptDocId] = useState<string | null>(null);

  // Filtros da aba Lançamentos
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');

  useEffect(() => {
    let active = true;
    void (async () => {
      const local = await loadFxRatesSnapshot();
      if (active) setFxSnapshot(local);
      const synced = await syncDailyFrankfurterRates(false);
      if (active) setFxSnapshot(synced);
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleRefreshFx = async () => {
    setFxRefreshing(true);
    try {
      const updated = await syncDailyFrankfurterRates(true);
      setFxSnapshot(updated);
    } finally {
      setFxRefreshing(false);
    }
  };

  const handleReloadFxFromDb = async () => {
    const local = await loadFxRatesSnapshot();
    setFxSnapshot(local);
  };

  const alertCount = useMemo(() => {
    if (!trip || !destinations || !reservations || !itineraryItems || !checklistItems) return 0;
    return evaluateTripHealth({
      trip,
      destinations,
      reservations,
      itineraryItems,
      checklistItems,
    }).alerts.length;
  }, [trip, destinations, reservations, itineraryItems, checklistItems]);

  const homeCurrency = profile?.homeCurrency ?? 'BRL';
  const userCountry = profile?.country ?? 'BR';
  const baseCurrency = trip?.baseCurrency ?? homeCurrency;

  const travelers = useMemo<TravelerOption[]>(() => {
    if (tripMembers && tripMembers.length > 0) {
      return tripMembers.map((m) => ({
        id: m.userId ?? m.id,
        name: m.displayName || m.invitedEmail || t('expenses.unknownTraveler'),
      }));
    }
    return [{ id: trip?.ownerId ?? 'local-user', name: profile?.name ?? t('common.you') }];
  }, [tripMembers, trip?.ownerId, profile?.name, t]);

  const travelerNameMap = useMemo(
    () => new Map(travelers.map((tr) => [tr.id, tr.name])),
    [travelers],
  );

  const methodMap = useMemo(
    () => new Map((paymentMethods ?? []).map((pm) => [pm.id, pm])),
    [paymentMethods],
  );

  const placesMap = useMemo(
    () => new Map((places ?? []).map((p) => [p.id, p])),
    [places],
  );

  const tripPlaces = useMemo(() => {
    const destNames = new Set((destinations ?? []).map((d) => d.name.toLowerCase()));
    return (places ?? []).filter(
      (p) => !p.city || destNames.size === 0 || destNames.has(p.city.toLowerCase()),
    );
  }, [places, destinations]);

  const knownCurrencies = useMemo(() => getAllKnownCurrencyCodes(fxSnapshot), [fxSnapshot]);

  const filteredExpenses = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return (expenses ?? []).filter((exp) => {
      if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && exp.conversion.status !== statusFilter) return false;
      if (methodFilter !== 'all' && (exp.paymentMethodId ?? '') !== methodFilter) return false;
      if (q) {
        const hay = `${exp.description} ${exp.originalCurrency} ${travelerNameMap.get(exp.paidBy) ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, categoryFilter, statusFilter, methodFilter, searchText, travelerNameMap]);

  const openNewExpense = () => {
    setEditingExpense(null);
    setExpenseModalOpen(true);
  };

  return (
    <TripShellLayout tripId={tripId} tripTitle={trip?.title ?? 'Viagem'} alertCount={alertCount}>
      <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 space-y-5">
        {/* Cabeçalho da página */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-bold text-ink">{t('expenses.title')}</h2>
            <p className="text-sm text-ink-muted mt-0.5">{t('expenses.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setFxModalOpen(true)}
              data-testid="open-fx-modal-btn"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {t('expenses.ratesButton')}
              <span className="hidden sm:inline text-xs text-ink-muted">({fxSnapshot.date})</span>
            </Button>
            <Button type="button" onClick={openNewExpense} data-testid="new-expense-btn">
              <Plus className="h-4 w-4" />
              {t('expenses.newExpense')}
            </Button>
          </div>
        </div>

        {/* Abas principais */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto">
            <TabsTrigger value="list" data-testid="expenses-tab-list" className="text-xs sm:text-sm">
              <Receipt className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {t('expenses.tabs.list')} ({expenses?.length ?? 0})
              </span>
            </TabsTrigger>
            <TabsTrigger value="wallet" data-testid="expenses-tab-wallet" className="text-xs sm:text-sm">
              <Banknote className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('expenses.tabs.wallet')}</span>
            </TabsTrigger>
            <TabsTrigger value="methods" data-testid="expenses-tab-methods" className="text-xs sm:text-sm">
              <CreditCard className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('expenses.tabs.methods')}</span>
            </TabsTrigger>
            <TabsTrigger value="reports" data-testid="expenses-tab-reports" className="text-xs sm:text-sm">
              <BarChart3 className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('expenses.tabs.reports')}</span>
            </TabsTrigger>
          </TabsList>

          {/* ABA 1: Lançamentos */}
          <TabsContent value="list" className="space-y-4">
            {/* Barra de filtros */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
                <Input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={t('expenses.filters.searchPlaceholder')}
                  className="pl-9"
                  data-testid="expenses-search-input"
                />
              </div>

              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label={t('expenses.filters.allCategories')}
              >
                <option value="all">{t('expenses.filters.allCategories')}</option>
                {(
                  [
                    'food',
                    'activities',
                    'transport',
                    'lodging',
                    'shopping',
                    'insurance',
                    'fees',
                    'other',
                  ] as ExpenseCategory[]
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`expenses.categories.${cat}`)}
                  </option>
                ))}
              </Select>

              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label={t('expenses.filters.allStatuses')}
              >
                <option value="all">{t('expenses.filters.allStatuses')}</option>
                <option value="estimated">{t('expenses.status.estimated')}</option>
                <option value="confirmed">{t('expenses.status.confirmed')}</option>
              </Select>

              <Select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                aria-label={t('expenses.filters.allMethods')}
              >
                <option value="all">{t('expenses.filters.allMethods')}</option>
                {(paymentMethods ?? []).map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {pm.name}
                  </option>
                ))}
              </Select>
            </div>

            {filteredExpenses.length === 0 ? (
              <EmptyState
                title={t('expenses.empty.title')}
                description={t('expenses.empty.description')}
                illustration="tickets"
                action={
                  <Button type="button" onClick={openNewExpense}>
                    <Plus className="h-4 w-4" />
                    {t('expenses.newExpense')}
                  </Button>
                }
              />
            ) : (
              <div className="space-y-3">
                {filteredExpenses.map((exp) => {
                  const method = exp.paymentMethodId ? methodMap.get(exp.paymentMethodId) : null;
                  const place = exp.placeId ? placesMap.get(exp.placeId) : null;
                  const diffPct = computeDiffPct(exp);
                  const isEstimated = exp.conversion.status === 'estimated';
                  const isLot = exp.conversion.rateSource === 'currency_lot';

                  return (
                    <Card key={exp.id} data-testid={`expense-card-${exp.id}`}>
                      <CardContent className="p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-semibold text-base text-ink leading-snug">
                                {exp.description}
                              </h3>
                              <Badge variant="default">
                                {t(`expenses.categories.${exp.category}`)}
                              </Badge>
                              <Badge variant={isEstimated ? 'amber' : 'seagreen'}>
                                {isEstimated ? (
                                  t('expenses.status.estimated')
                                ) : isLot ? (
                                  <>
                                    <Banknote className="h-3 w-3" />
                                    {t('expenses.status.currencyLot')}
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="h-3 w-3" />
                                    {t('expenses.status.statement')}
                                  </>
                                )}
                              </Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
                              <span>{formatShortDate(exp.occurredAt.slice(0, 10))}</span>
                              <span>·</span>
                              <span>{travelerNameMap.get(exp.paidBy) ?? t('expenses.unknownTraveler')}</span>
                              {method && (
                                <>
                                  <span>·</span>
                                  <span>{method.name}</span>
                                </>
                              )}
                              {place && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-3 w-3" />
                                    {place.name}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Valores (Original + Cobrado) */}
                          <div className="sm:text-right shrink-0 tabular-nums">
                            <p className="font-serif text-lg font-bold text-ink">
                              {formatMoney(
                                exp.conversion.amountCharged,
                                exp.conversion.billingCurrency,
                              )}
                            </p>
                            {exp.originalCurrency !== exp.conversion.billingCurrency && (
                              <p className="text-xs text-ink-muted">
                                {formatMoney(exp.originalAmount, exp.originalCurrency)}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Linha de transparência cambial + ações */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {!isEstimated && diffPct && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                                  diffPct.gt(new Decimal('0.05'))
                                    ? 'bg-amber-soft text-ink'
                                    : diffPct.lt(new Decimal('-0.05'))
                                      ? 'bg-seagreen-soft text-seagreen'
                                      : 'bg-surface-muted text-ink-muted'
                                }`}
                                data-testid={`expense-diff-label-${exp.id}`}
                              >
                                {diffPct.gt(new Decimal('0.05'))
                                  ? t('expenses.statement.aboveRef', { pct: formatPctAbs(diffPct) })
                                  : diffPct.lt(new Decimal('-0.05'))
                                    ? t('expenses.statement.belowRef', {
                                        pct: formatPctAbs(diffPct),
                                      })
                                    : t('expenses.statement.atRef')}
                              </span>
                            )}

                            {exp.receiptDocumentId && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setReceiptDocId(exp.receiptDocumentId)}
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                                {t('expenses.receiptShort')}
                              </Button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isLot && (
                              <Button
                                type="button"
                                size="sm"
                                variant={isEstimated ? 'primary' : 'secondary'}
                                onClick={() => setStatementExpense(exp)}
                                data-testid={`confirm-statement-btn-${exp.id}`}
                              >
                                <FileCheck2 className="h-3.5 w-3.5" />
                                {isEstimated
                                  ? t('expenses.statement.button')
                                  : t('expenses.statement.editButton')}
                              </Button>
                            )}

                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => {
                                setEditingExpense(exp);
                                setExpenseModalOpen(true);
                              }}
                              aria-label={t('common.edit')}
                            >
                              <Pencil className="h-4 w-4 text-ink-muted" />
                            </Button>

                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() =>
                                void deleteWithFeedback(
                                  buildDeleteExpenseOperations(exp, currencyLots ?? []),
                                  {
                                    undoLabel: 'delete-expense',
                                    toast: t('expenses.deleted'),
                                    confirm: {
                                      title: t('expenses.deleteConfirm.title', {
                                        description: exp.description,
                                      }),
                                      description: t(
                                        isLot
                                          ? 'expenses.deleteConfirm.descriptionCash'
                                          : 'expenses.deleteConfirm.description',
                                      ),
                                      confirmLabel: t('common.delete'),
                                    },
                                  },
                                )
                              }
                              aria-label={t('common.delete')}
                            >
                              <Trash2 className="h-4 w-4 text-ink-muted hover:text-danger" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ABA 2: Carteira de câmbio */}
          <TabsContent value="wallet">
            <CurrencyWalletTab
              tripId={tripId}
              lots={currencyLots ?? []}
              travelers={travelers}
              homeCurrency={homeCurrency}
              currencies={knownCurrencies}
            />
          </TabsContent>

          {/* ABA 3: Meios de pagamento */}
          <TabsContent value="methods">
            <PaymentMethodsTab
              paymentMethods={paymentMethods ?? []}
              userCountry={userCountry}
              homeCurrency={homeCurrency}
              currencies={knownCurrencies}
            />
          </TabsContent>

          {/* ABA 4: Relatórios e acerto de contas */}
          <TabsContent value="reports">
            <ExpensesReportsTab
              tripId={tripId}
              homeCurrency={homeCurrency}
              baseCurrency={baseCurrency}
              expenses={expenses ?? []}
              paymentMethods={paymentMethods ?? []}
              destinations={destinations ?? []}
              placesMap={placesMap}
              itineraryItems={itineraryItems ?? []}
              reservations={reservations ?? []}
              travelers={travelers}
              fxSnapshot={fxSnapshot}
            />
          </TabsContent>
        </Tabs>
      </div>

      {/* Modais */}
      <FxRatesModal
        open={fxModalOpen}
        onOpenChange={setFxModalOpen}
        snapshot={fxSnapshot}
        refreshing={fxRefreshing}
        onRefresh={handleRefreshFx}
        onRatesChanged={handleReloadFxFromDb}
      />

      <ExpenseFormModal
        open={expenseModalOpen}
        onOpenChange={setExpenseModalOpen}
        tripId={tripId}
        tripStartDate={trip?.startDate ?? getTodayLocalDate()}
        tripBaseCurrency={baseCurrency}
        homeCurrency={homeCurrency}
        destinations={destinations ?? []}
        places={tripPlaces}
        paymentMethods={paymentMethods ?? []}
        currencyLots={currencyLots ?? []}
        travelers={travelers}
        fxSnapshot={fxSnapshot}
        currencies={knownCurrencies}
        editingExpense={editingExpense}
      />

      <ConfirmStatementModal
        expense={statementExpense}
        open={statementExpense !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setStatementExpense(null);
        }}
      />

      <ReceiptViewerModal
        documentId={receiptDocId}
        onClose={() => setReceiptDocId(null)}
      />
    </TripShellLayout>
  );
}
