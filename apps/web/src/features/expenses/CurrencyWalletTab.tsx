import Decimal from 'decimal.js';
import { Banknote, Plus, Trash2, User } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  calculateLotEffectiveRate,
  calculateWeightedAverageLotRate,
  formatMoney,
  formatShortDate,
  getTodayLocalDate,
  parseAmountInput,
  type CurrencyLot,
} from '@bordo/core';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { EmptyState } from '@/components/signature/EmptyState';
import { AmountInput } from '@/components/ui/amount-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { createRecord } from '@/db/mutations';

export interface TravelerOption {
  id: string;
  name: string;
}

export function CurrencyWalletTab({
  tripId,
  lots,
  travelers,
  homeCurrency,
  currencies,
}: {
  tripId: string;
  lots: CurrencyLot[];
  travelers: TravelerOption[];
  homeCurrency: string;
  currencies: string[];
}) {
  const { t } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);

  const [currency, setCurrency] = useState('EUR');
  const [amountPurchased, setAmountPurchased] = useState('');
  const [totalPaid, setTotalPaid] = useState('');
  const [paidCurrency, setPaidCurrency] = useState(homeCurrency);
  const [ownerId, setOwnerId] = useState(travelers[0]?.id ?? '');
  const [purchasedAt, setPurchasedAt] = useState(() => getTodayLocalDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const travelerNameMap = useMemo(
    () => new Map(travelers.map((tr) => [tr.id, tr.name])),
    [travelers],
  );

  // Agrupar saldos por (pessoa, moeda comprada, moeda paga)
  const walletSummaries = useMemo(() => {
    const keys = new Map<string, { userId: string; currency: string; paidCurrency: string }>();
    for (const lot of lots) {
      const k = `${lot.userId}|${lot.currency}|${lot.paidCurrency}`;
      if (!keys.has(k)) {
        keys.set(k, {
          userId: lot.userId,
          currency: lot.currency,
          paidCurrency: lot.paidCurrency,
        });
      }
    }

    return Array.from(keys.values()).map((group) => {
      const personLots = lots.filter((l) => l.userId === group.userId);
      const summary = calculateWeightedAverageLotRate(
        personLots,
        group.currency,
        group.paidCurrency,
      );
      return {
        ...group,
        ownerName: travelerNameMap.get(group.userId) ?? t('expenses.unknownTraveler'),
        totalRemaining: summary.totalRemaining,
        weightedAverageRate: summary.weightedAverageRate,
      };
    });
  }, [lots, travelerNameMap, t]);

  // Prévia em tempo real da taxa efetiva do novo lote
  const newLot = useMemo(() => {
    const amt = parseAmountInput(amountPurchased);
    const paid = parseAmountInput(totalPaid);
    if (!amt || !paid || new Decimal(amt).lte(0) || new Decimal(paid).lte(0)) return null;
    return { amt, paid, rate: calculateLotEffectiveRate(paid, amt) };
  }, [amountPurchased, totalPaid]);

  const openModal = () => {
    setCurrency('EUR');
    setAmountPurchased('');
    setTotalPaid('');
    setPaidCurrency(homeCurrency);
    setOwnerId(travelers[0]?.id ?? '');
    setPurchasedAt(getTodayLocalDate());
    setNotes('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLot) return;
    setSaving(true);
    try {
      const { amt, paid, rate } = newLot;
      const chosenOwner = ownerId || travelers[0]?.id || 'local-user';

      await createRecord(
        'currency_lots',
        {
          userId: chosenOwner,
          tripId,
          currency: currency.toUpperCase(),
          amountPurchased: amt,
          amountRemaining: amt,
          totalPaid: paid,
          paidCurrency: paidCurrency.toUpperCase(),
          effectiveRate: rate,
          purchasedAt: `${purchasedAt}T12:00:00Z`,
          notes: notes.trim(),
        },
        { recordUndo: true, undoLabel: 'create-currency-lot' },
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const formatRate = (rateStr: string) =>
    new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(new Decimal(rateStr).toNumber());

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-ink">
            {t('expenses.wallet.title')}
          </h2>
          <p className="text-sm text-ink-muted">{t('expenses.wallet.subtitle')}</p>
        </div>
        <Button type="button" onClick={openModal} data-testid="add-currency-lot-btn">
          <Plus className="h-4 w-4" />
          {t('expenses.wallet.addLot')}
        </Button>
      </div>

      {lots.length === 0 ? (
        <EmptyState
          title={t('expenses.wallet.emptyTitle')}
          description={t('expenses.wallet.emptyDesc')}
          illustration="compass"
          action={
            <Button type="button" onClick={openModal}>
              <Plus className="h-4 w-4" />
              {t('expenses.wallet.addLot')}
            </Button>
          }
        />
      ) : (
        <>
          {/* Saldos por moeda e por pessoa */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('expenses.wallet.byPersonTitle')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {walletSummaries.map((w) => (
                <Card
                  key={`${w.userId}-${w.currency}-${w.paidCurrency}`}
                  data-testid={`wallet-balance-${w.currency}`}
                >
                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="seagreen">
                        <Banknote className="h-3.5 w-3.5" />
                        {w.currency}
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                        <User className="h-3.5 w-3.5" />
                        {w.ownerName}
                      </span>
                    </div>

                    <div>
                      <p className="text-xs text-ink-muted">{t('expenses.wallet.balanceLabel')}</p>
                      <p
                        className="font-serif text-2xl font-bold tabular-nums text-ink"
                        data-testid={`wallet-remaining-${w.currency}`}
                      >
                        {formatMoney(w.totalRemaining, w.currency)}
                      </p>
                    </div>

                    <div className="rounded-xl bg-surface-muted/70 px-3 py-2 text-xs flex items-center justify-between">
                      <span className="text-ink-muted">{t('expenses.wallet.avgRateLabel')}</span>
                      <span
                        className="tabular-nums font-semibold text-ink"
                        data-testid={`wallet-avgrate-${w.currency}`}
                      >
                        1 {w.currency} = {formatRate(w.weightedAverageRate)} {w.paidCurrency}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {/* Histórico de lotes */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('expenses.wallet.lotsHistory')}
            </h3>
            <div className="space-y-2">
              {lots.map((lot) => {
                const purchased = new Decimal(lot.amountPurchased);
                const remaining = new Decimal(lot.amountRemaining);
                const pctLeft = purchased.gt(0)
                  ? remaining.div(purchased).mul(100).toDecimalPlaces(0).toNumber()
                  : 0;

                return (
                  <Card key={lot.id} data-testid={`currency-lot-row-${lot.id}`}>
                    <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm tabular-nums text-ink">
                            {formatMoney(lot.amountPurchased, lot.currency)}
                          </span>
                          <span className="text-xs text-ink-muted">←</span>
                          <span className="text-sm tabular-nums text-ink-muted">
                            {formatMoney(lot.totalPaid, lot.paidCurrency)}
                          </span>
                          <Badge variant="default">
                            1 {lot.currency} = {formatRate(lot.effectiveRate)} {lot.paidCurrency}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <span>{travelerNameMap.get(lot.userId) ?? t('expenses.unknownTraveler')}</span>
                          <span>·</span>
                          <span>{formatShortDate(lot.purchasedAt.slice(0, 10))}</span>
                          {lot.notes && (
                            <>
                              <span>·</span>
                              <span className="truncate">{lot.notes}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="text-right">
                          <p className="text-xs font-medium tabular-nums text-ink">
                            {t('expenses.wallet.remainingOf', {
                              remaining: formatMoney(lot.amountRemaining, lot.currency),
                              purchased: formatMoney(lot.amountPurchased, lot.currency),
                            })}
                          </p>
                          <div className="mt-1 h-1.5 w-32 rounded-full bg-surface-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-seagreen transition-all"
                              style={{ width: `${Math.max(0, Math.min(100, pctLeft))}%` }}
                            />
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            void deleteWithFeedback(
                              { kind: 'delete', table: 'currency_lots', id: lot.id },
                              {
                                undoLabel: 'delete-currency-lot',
                                toast: t('expenses.wallet.lotDeleted'),
                                confirm: {
                                  title: t('expenses.wallet.deleteConfirm.title'),
                                  description: t('expenses.wallet.deleteConfirm.description'),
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
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Modal registrar lote */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent
          title={t('expenses.wallet.addLot')}
          description={t('expenses.wallet.subtitle')}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="lot-amount">
                  {t('expenses.wallet.amountPurchased')}
                </label>
                <AmountInput
                  id="lot-amount"
                  required
                  value={amountPurchased}
                  currency={currency}
                  onValueChange={setAmountPurchased}
                  data-testid="lot-amount-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="lot-currency">
                  {t('expenses.wallet.currency')}
                </label>
                <Select
                  id="lot-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  data-testid="lot-currency-select"
                >
                  {currencies.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="lot-paid">
                  {t('expenses.wallet.totalPaid')}
                </label>
                <AmountInput
                  id="lot-paid"
                  required
                  value={totalPaid}
                  currency={paidCurrency}
                  onValueChange={setTotalPaid}
                  data-testid="lot-paid-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="lot-paid-cur">
                  {t('expenses.wallet.paidCurrency')}
                </label>
                <Select
                  id="lot-paid-cur"
                  value={paidCurrency}
                  onChange={(e) => setPaidCurrency(e.target.value)}
                  data-testid="lot-paid-currency-select"
                >
                  {currencies.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {newLot && (
              <div
                className="rounded-xl border border-seagreen/30 bg-seagreen-soft/60 px-3.5 py-2.5 text-sm font-medium text-ink tabular-nums"
                data-testid="lot-effective-rate-preview"
              >
                {t('expenses.wallet.effectiveRatePreview', {
                  currency,
                  rate: formatRate(newLot.rate),
                  paidCurrency,
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="lot-owner">
                  {t('expenses.wallet.owner')}
                </label>
                <Select
                  id="lot-owner"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  data-testid="lot-owner-select"
                >
                  {travelers.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="lot-date">
                  {t('expenses.wallet.purchasedAt')}
                </label>
                <Input
                  id="lot-date"
                  type="date"
                  value={purchasedAt}
                  onChange={(e) => setPurchasedAt(e.target.value)}
                  data-testid="lot-date-input"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="lot-notes">
                {t('expenses.wallet.notes')}
              </label>
              <Input
                id="lot-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('expenses.wallet.notesPlaceholder')}
                data-testid="lot-notes-input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={saving || !newLot} data-testid="lot-submit-btn">
                {t('common.save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
