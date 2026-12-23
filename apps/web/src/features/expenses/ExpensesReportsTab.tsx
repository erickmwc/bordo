import Decimal from 'decimal.js';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Scale,
  TrendingDown,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  calculateExchangeCostByPaymentMethod,
  formatMoney,
  formatShortDate,
  settleBalances,
  type Destination,
  type Expense,
  type ItineraryItem,
  type PaymentMethod,
  type Place,
  type Reservation,
} from '@bordo/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { createRecord } from '@/db/mutations';
import { convertAmountWithTable, type FxRatesSnapshot } from '@/fx/frankfurter';
import type { TravelerOption } from './CurrencyWalletTab';

function toTargetCurrency(
  amount: string,
  fromCurrency: string,
  targetCurrency: string,
  fxSnapshot: FxRatesSnapshot,
): Decimal {
  if (fromCurrency.toUpperCase() === targetCurrency.toUpperCase()) {
    return new Decimal(amount);
  }
  const converted = convertAmountWithTable(amount, fromCurrency, targetCurrency, fxSnapshot.table);
  return converted ?? new Decimal(0);
}

function expenseInCurrency(
  exp: Expense,
  targetCurrency: string,
  fxSnapshot: FxRatesSnapshot,
): Decimal {
  if (exp.conversion.billingCurrency.toUpperCase() === targetCurrency.toUpperCase()) {
    return new Decimal(exp.conversion.amountCharged);
  }
  const fromBilling = convertAmountWithTable(
    exp.conversion.amountCharged,
    exp.conversion.billingCurrency,
    targetCurrency,
    fxSnapshot.table,
  );
  if (fromBilling) return fromBilling;
  return toTargetCurrency(exp.originalAmount, exp.originalCurrency, targetCurrency, fxSnapshot);
}

export function ExpensesReportsTab({
  tripId,
  homeCurrency,
  baseCurrency,
  expenses,
  paymentMethods,
  destinations,
  placesMap,
  itineraryItems,
  reservations,
  travelers,
  fxSnapshot,
}: {
  tripId: string;
  homeCurrency: string;
  baseCurrency: string;
  expenses: Expense[];
  paymentMethods: PaymentMethod[];
  destinations: Destination[];
  placesMap: Map<string, Place>;
  itineraryItems: ItineraryItem[];
  reservations: Reservation[];
  travelers: TravelerOption[];
  fxSnapshot: FxRatesSnapshot;
}) {
  const { t } = useTranslation();
  const [displayCurrency, setDisplayCurrency] = useState(
    homeCurrency === baseCurrency ? baseCurrency : homeCurrency,
  );
  const [newTravelerName, setNewTravelerName] = useState('');
  const [addingTraveler, setAddingTraveler] = useState(false);

  const travelerNameMap = useMemo(
    () => new Map(travelers.map((tr) => [tr.id, tr.name])),
    [travelers],
  );

  // Totais gerais na moeda escolhida
  const totals = useMemo(() => {
    let totalSpent = new Decimal(0);
    let confirmedCount = 0;

    for (const exp of expenses) {
      totalSpent = totalSpent.plus(expenseInCurrency(exp, displayCurrency, fxSnapshot));
      if (exp.conversion.status === 'confirmed') confirmedCount += 1;
    }

    // Orçado = soma dos custos de itinerary_items + preços de reservations
    let totalBudgeted = new Decimal(0);
    for (const item of itineraryItems) {
      if (item.cost && item.currency) {
        totalBudgeted = totalBudgeted.plus(
          toTargetCurrency(item.cost, item.currency, displayCurrency, fxSnapshot),
        );
      }
    }
    for (const res of reservations) {
      if (res.price && res.currency) {
        totalBudgeted = totalBudgeted.plus(
          toTargetCurrency(res.price, res.currency, displayCurrency, fxSnapshot),
        );
      }
    }

    const diff = totalBudgeted.minus(totalSpent);
    const pctUsed = totalBudgeted.gt(0)
      ? totalSpent.div(totalBudgeted).mul(100).toDecimalPlaces(1).toNumber()
      : 0;

    return {
      totalSpent,
      totalBudgeted,
      diff,
      pctUsed,
      confirmedCount,
    };
  }, [expenses, itineraryItems, reservations, displayCurrency, fxSnapshot]);

  // Agrupamentos: dia, cidade, categoria e pessoa
  const breakdowns = useMemo(() => {
    const byDay = new Map<string, Decimal>();
    const byCity = new Map<string, Decimal>();
    const byCategory = new Map<string, Decimal>();
    const byPerson = new Map<string, Decimal>();

    const resolveCity = (exp: Expense): string => {
      if (exp.placeId) {
        const place = placesMap.get(exp.placeId);
        if (place?.city) return place.city;
      }
      const dateStr = exp.occurredAt.slice(0, 10);
      const dest = destinations.find(
        (d) => dateStr >= d.arrivalDate && dateStr <= d.departureDate,
      );
      return dest?.name ?? t('expenses.reports.otherCities');
    };

    for (const exp of expenses) {
      const val = expenseInCurrency(exp, displayCurrency, fxSnapshot);
      const dayKey = exp.occurredAt.slice(0, 10);
      const cityKey = resolveCity(exp);
      const catKey = exp.category;
      const personKey = travelerNameMap.get(exp.paidBy) ?? 'Viajante';

      byDay.set(dayKey, (byDay.get(dayKey) ?? new Decimal(0)).plus(val));
      byCity.set(cityKey, (byCity.get(cityKey) ?? new Decimal(0)).plus(val));
      byCategory.set(catKey, (byCategory.get(catKey) ?? new Decimal(0)).plus(val));
      byPerson.set(personKey, (byPerson.get(personKey) ?? new Decimal(0)).plus(val));
    }

    const sortEntries = (map: Map<string, Decimal>, byKeyAsc = false) =>
      Array.from(map.entries()).sort((a, b) =>
        byKeyAsc ? a[0].localeCompare(b[0]) : b[1].cmp(a[1]),
      );

    return {
      byDay: sortEntries(byDay, true),
      byCity: sortEntries(byCity),
      byCategory: sortEntries(byCategory),
      byPerson: sortEntries(byPerson),
    };
  }, [expenses, displayCurrency, fxSnapshot, placesMap, destinations, travelerNameMap]);

  // Quadro "Custo real do câmbio por meio de pagamento"
  const exchangeCosts = useMemo(() => {
    const rows = calculateExchangeCostByPaymentMethod(expenses, paymentMethods);
    return rows.sort((a, b) => new Decimal(a.overheadPercent).cmp(new Decimal(b.overheadPercent)));
  }, [expenses, paymentMethods]);

  // Acerto de contas na moeda base da viagem (menor número de transferências)
  const settlement = useMemo(() => {
    const groupExpenses = expenses
      .filter((e) => e.splits.length > 0)
      .map((e) => ({
        paidBy: e.paidBy,
        baseAmount: expenseInCurrency(e, baseCurrency, fxSnapshot).toFixed(),
        splits: e.splits,
      }));
    return settleBalances(groupExpenses, 2);
  }, [expenses, baseCurrency, fxSnapshot]);

  const handleAddTraveler = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTravelerName.trim();
    if (!trimmed) return;
    setAddingTraveler(true);
    try {
      await createRecord(
        'trip_members',
        {
          tripId,
          userId: `member-${Date.now().toString(36)}`,
          invitedEmail: null,
          displayName: trimmed,
          role: 'editor',
          status: 'accepted',
        },
        { recordUndo: true, undoLabel: 'add-traveler' },
      );
      setNewTravelerName('');
    } finally {
      setAddingTraveler(false);
    }
  };

  const currencyChoices = useMemo(() => {
    const list: Array<{ code: string; label: string }> = [
      {
        code: homeCurrency,
        label: t('expenses.reports.homeCurrencyOption', { currency: homeCurrency }),
      },
    ];
    if (baseCurrency !== homeCurrency) {
      list.push({
        code: baseCurrency,
        label: t('expenses.reports.baseCurrencyOption', { currency: baseCurrency }),
      });
    }
    if (!list.some((c) => c.code === 'EUR')) {
      list.push({ code: 'EUR', label: 'EUR (Euro)' });
    }
    return list;
  }, [homeCurrency, baseCurrency, t]);

  const formatPct = (val: string) =>
    new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
      signDisplay: 'exceptZero',
    }).format(new Decimal(val).toDecimalPlaces(2).toNumber());

  return (
    <div className="space-y-5">
      {/* Seletor da moeda de exibição dos relatórios */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-ink-muted">
            {t('expenses.reports.displayCurrency')}
          </span>
          <Select
            value={displayCurrency}
            onChange={(e) => setDisplayCurrency(e.target.value)}
            className="w-auto min-h-9 h-9 text-xs"
            data-testid="reports-currency-select"
          >
            {currencyChoices.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Cards de resumo + Orçado x Gasto */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4 space-y-1">
            <p className="text-xs font-medium text-ink-muted">{t('expenses.reports.totalSpent')}</p>
            <p
              className="font-serif text-2xl font-bold tabular-nums text-ink"
              data-testid="report-total-spent"
            >
              {formatMoney(totals.totalSpent, displayCurrency)}
            </p>
            <p className="text-xs text-ink-muted">
              {t('expenses.reports.confirmedCount', {
                confirmed: totals.confirmedCount,
                total: expenses.length,
              })}
            </p>
          </CardContent>
        </Card>

        <Card className="md:col-span-2" data-testid="report-budget-vs-actual">
          <CardContent className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-ink-muted">
                  {t('expenses.reports.budgetVsActual')}
                </p>
                <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                  <span className="font-serif text-xl font-bold tabular-nums text-ink">
                    {formatMoney(totals.totalSpent, displayCurrency)}
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    / {formatMoney(totals.totalBudgeted, displayCurrency)} ({t('expenses.reports.budgeted')})
                  </span>
                </div>
              </div>
              <Badge variant={totals.diff.gte(0) ? 'seagreen' : 'danger'}>
                {totals.diff.gte(0) ? (
                  <TrendingDown className="h-3.5 w-3.5" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5" />
                )}
                {totals.diff.gte(0)
                  ? t('expenses.reports.withinBudget')
                  : t('expenses.reports.overBudget')}
              </Badge>
            </div>

            <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  totals.diff.gte(0) ? 'bg-seagreen' : 'bg-danger'
                }`}
                style={{ width: `${Math.min(100, Math.max(2, totals.pctUsed))}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
              <span>
                {new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(
                  totals.pctUsed,
                )}
                {t('expenses.reports.percentUsed')}
              </span>
              <span>
                {t('expenses.reports.difference')}:{' '}
                <strong className="text-ink">
                  {formatMoney(totals.diff.abs(), displayCurrency)}
                </strong>
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quadro: Custo real do câmbio por meio de pagamento */}
      <Card data-testid="report-exchange-cost-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Scale className="h-4 w-4 text-terracotta" />
            {t('expenses.reports.exchangeCostTitle')}
          </CardTitle>
          <p className="text-xs text-ink-muted">{t('expenses.reports.exchangeCostSubtitle')}</p>
        </CardHeader>
        <CardContent>
          {exchangeCosts.length === 0 ? (
            <p className="text-sm text-ink-muted">
              {t('expenses.reports.noReference')}
            </p>
          ) : (
            <div className="space-y-2.5">
              {exchangeCosts.map((row, idx) => {
                const pctDec = new Decimal(row.overheadPercent);
                return (
                  <div
                    key={`${row.paymentMethodId}-${row.billingCurrency}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-line bg-paper/50 p-3"
                    data-testid={`exchange-cost-row-${idx}`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-ink">
                          {row.paymentMethodName}
                        </span>
                        <Badge variant="default">{row.billingCurrency}</Badge>
                        {idx === 0 && exchangeCosts.length > 1 && (
                          <Badge variant="seagreen">
                            <Award className="h-3 w-3" />
                            {t('expenses.reports.bestCardBadge')}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted tabular-nums">
                        {t('expenses.reports.chargedTotal')}:{' '}
                        <strong className="text-ink">
                          {formatMoney(row.totalCharged, row.billingCurrency)}
                        </strong>{' '}
                        · {t('expenses.reports.referenceTotal')}:{' '}
                        {formatMoney(row.totalAtReference, row.billingCurrency)} (
                        {t('expenses.reports.expenseCount', { count: row.expenseCount })})
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className="text-xs text-ink-muted">
                          {t('expenses.reports.overheadLabel')}
                        </p>
                        <p className="font-semibold text-sm text-ink">
                          {formatMoney(row.exchangeOverhead, row.billingCurrency)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          pctDec.lte(new Decimal('1.5'))
                            ? 'seagreen'
                            : pctDec.lte(new Decimal('4'))
                              ? 'amber'
                              : 'danger'
                        }
                      >
                        {formatPct(row.overheadPercent)}%
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Painel: Acerto de contas pelo menor número de transferências */}
      <Card data-testid="report-settlement-card">
        <CardHeader>
          <CardTitle className="text-base">{t('expenses.reports.settlementTitle')}</CardTitle>
          <p className="text-xs text-ink-muted">
            {t('expenses.reports.settlementSubtitle', { currency: baseCurrency })}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Saldos líquidos por pessoa */}
          {Object.keys(settlement.netBalances).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Object.entries(settlement.netBalances).map(([memberId, bal]) => {
                const dec = new Decimal(bal);
                return (
                  <div
                    key={memberId}
                    className="flex items-center justify-between rounded-xl border border-line bg-surface-muted/50 px-3 py-2 text-sm"
                    data-testid={`settlement-balance-${memberId}`}
                  >
                    <span className="font-medium text-ink">
                      {travelerNameMap.get(memberId) ?? memberId}
                    </span>
                    <span
                      className={`tabular-nums font-semibold ${
                        dec.gt(0)
                          ? 'text-seagreen'
                          : dec.lt(0)
                            ? 'text-danger'
                            : 'text-ink-muted'
                      }`}
                    >
                      {dec.gt(0) ? '+' : ''}
                      {formatMoney(bal, baseCurrency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Lista de transferências mínimas */}
          {settlement.transfers.length === 0 ? (
            <div
              className="flex items-center gap-2 rounded-xl border border-seagreen/30 bg-seagreen-soft/60 px-3.5 py-3 text-sm text-ink"
              data-testid="settlement-all-settled"
            >
              <CheckCircle2 className="h-4 w-4 text-seagreen shrink-0" />
              <span>{t('expenses.reports.allSettled')}</span>
            </div>
          ) : (
            <div className="space-y-2" data-testid="settlement-transfers-list">
              {settlement.transfers.map((tr, idx) => (
                <div
                  key={`${tr.from}-${tr.to}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-terracotta/30 bg-terracotta/8 px-3.5 py-3"
                  data-testid={`settlement-transfer-${idx}`}
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-ink">
                    <span>{travelerNameMap.get(tr.from) ?? tr.from}</span>
                    <ArrowRight className="h-4 w-4 text-terracotta" />
                    <span>{travelerNameMap.get(tr.to) ?? tr.to}</span>
                  </div>
                  <span className="font-serif text-base font-bold tabular-nums text-terracotta">
                    {formatMoney(tr.amount, baseCurrency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Adicionar viajante rapidamente */}
          <form onSubmit={handleAddTraveler} className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
            <Input
              value={newTravelerName}
              onChange={(e) => setNewTravelerName(e.target.value)}
              placeholder={t('expenses.reports.travelerNamePlaceholder')}
              className="flex-1 min-w-[200px]"
              data-testid="add-traveler-input"
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={addingTraveler || !newTravelerName.trim()}
              data-testid="add-traveler-btn"
            >
              <UserPlus className="h-4 w-4" />
              {t('expenses.reports.addTraveler')}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Quebras detalhadas: Categoria, Cidade, Pessoa e Dia */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <BreakdownCard
          title={t('expenses.reports.byCategory')}
          rows={breakdowns.byCategory.map(([cat, amount]) => ({
            label: t(`expenses.categories.${cat}`),
            amount,
          }))}
          total={totals.totalSpent}
          currency={displayCurrency}
        />
        <BreakdownCard
          title={t('expenses.reports.byCity')}
          rows={breakdowns.byCity.map(([city, amount]) => ({ label: city, amount }))}
          total={totals.totalSpent}
          currency={displayCurrency}
        />
        <BreakdownCard
          title={t('expenses.reports.byPerson')}
          rows={breakdowns.byPerson.map(([person, amount]) => ({ label: person, amount }))}
          total={totals.totalSpent}
          currency={displayCurrency}
        />
        <BreakdownCard
          title={t('expenses.reports.byDay')}
          rows={breakdowns.byDay.map(([day, amount]) => ({
            label: formatShortDate(day),
            amount,
          }))}
          total={totals.totalSpent}
          currency={displayCurrency}
        />
      </div>
    </div>
  );
}

function BreakdownCard({
  title,
  rows,
  total,
  currency,
}: {
  title: string;
  rows: Array<{ label: string; amount: Decimal }>;
  total: Decimal;
  currency: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {rows.length === 0 ? (
          <p className="text-xs text-ink-muted">—</p>
        ) : (
          rows.map((r) => {
            const pct = total.gt(0)
              ? r.amount.div(total).mul(100).toDecimalPlaces(0).toNumber()
              : 0;
            return (
              <div key={r.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink truncate pr-2">{r.label}</span>
                  <span className="tabular-nums font-semibold text-ink shrink-0">
                    {formatMoney(r.amount, currency)}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-terracotta/80"
                    style={{ width: `${Math.max(3, Math.min(100, pct))}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
