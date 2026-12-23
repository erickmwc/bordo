import Decimal from 'decimal.js';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Paperclip,
  Receipt,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  calculateExpenseSplits,
  confirmExpenseWithStatement,
  consumeCurrencyLotsWeightedAverage,
  estimateExpenseConversion,
  formatAmountForInput,
  formatMoney,
  newId,
  nowIso,
  parseAmountInput,
  parseRateInput,
  restoreCurrencyLots,
  validateExpenseSplits,
  type CurrencyLot,
  type Destination,
  type Expense,
  type ExpenseCategory,
  type ExpenseConversion,
  type ExpenseSplit,
  type ExpenseSplitMode,
  type LotConsumption,
  type PaymentMethod,
  type Place,
} from '@bordo/core';
import { AmountInput } from '@/components/ui/amount-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { commitOperations, createRecord, updateRecord } from '@/db/mutations';
import {
  convertAmountWithTable,
  getReferenceRateString,
  suggestCurrencyForCountry,
  type FxRatesSnapshot,
} from '@/fx/frankfurter';
import type { TravelerOption } from './CurrencyWalletTab';
import { buildLotBalanceOperations, rescaleToTotal, splitEvenly } from './expenseOperations';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'food',
  'activities',
  'transport',
  'lodging',
  'shopping',
  'insurance',
  'fees',
  'other',
];

const COMMON_TIMEZONES = [
  'Europe/Belgrade',
  'Europe/Sarajevo',
  'Europe/Budapest',
  'Europe/Warsaw',
  'Europe/Prague',
  'Europe/Madrid',
  'America/Sao_Paulo',
  'UTC',
];

function formatRate(val: string): string {
  const num = new Decimal(val).toNumber();
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  }).format(num);
}

function formatPercent(val: string): string {
  const num = new Decimal(val).abs().toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(num);
}

export function ExpenseFormModal({
  open,
  onOpenChange,
  tripId,
  tripStartDate,
  tripBaseCurrency,
  homeCurrency,
  destinations,
  places,
  paymentMethods,
  currencyLots,
  travelers,
  fxSnapshot,
  currencies,
  editingExpense,
  initialDate,
  initialCurrency,
  initialTimeZone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  tripStartDate: string;
  tripBaseCurrency: string;
  homeCurrency: string;
  destinations: Destination[];
  places: Place[];
  paymentMethods: PaymentMethod[];
  currencyLots: CurrencyLot[];
  travelers: TravelerOption[];
  fxSnapshot: FxRatesSnapshot;
  currencies: string[];
  editingExpense: Expense | null;
  initialDate?: string;
  initialCurrency?: string;
  initialTimeZone?: string;
}) {
  const { t } = useTranslation();

  const [description, setDescription] = useState('');
  const [originalAmount, setOriginalAmount] = useState('');
  const [originalCurrency, setOriginalCurrency] = useState('EUR');
  const [occurredAtLocal, setOccurredAtLocal] = useState(`${tripStartDate}T12:00`);
  const [timeZone, setTimeZone] = useState('Europe/Budapest');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [placeId, setPlaceId] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [paidBy, setPaidBy] = useState(travelers[0]?.id ?? '');
  const [splitMode, setSplitMode] = useState<ExpenseSplitMode>('shares');
  const [splitValues, setSplitValues] = useState<Record<string, string>>({});
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const initializedRef = useRef(false);

  // Inicializar campos só ao abrir: os dados abaixo mudam sozinhos e não podem apagar o que foi digitado
  useEffect(() => {
    if (!open) {
      initializedRef.current = false;
      return;
    }
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (editingExpense) {
      setDescription(editingExpense.description);
      setOriginalAmount(formatAmountForInput(editingExpense.originalAmount));
      setOriginalCurrency(editingExpense.originalCurrency);
      setOccurredAtLocal(editingExpense.occurredAt.slice(0, 16));
      setTimeZone(editingExpense.timeZone || 'UTC');
      setCategory(editingExpense.category);
      setPlaceId(editingExpense.placeId ?? '');
      setPaymentMethodId(editingExpense.paymentMethodId ?? '');
      setPaidBy(editingExpense.paidBy);
      const mode = editingExpense.splits[0]?.mode ?? 'shares';
      setSplitMode(mode);
      const map: Record<string, string> = {};
      const stored = travelers.map(
        (tr) => editingExpense.splits.find((s) => s.memberId === tr.id)?.value ?? '0',
      );
      const values =
        mode === 'exact' ? rescaleToTotal(stored, editingExpense.originalAmount) : stored;
      travelers.forEach((tr, i) => {
        map[tr.id] = formatAmountForInput(values[i]);
      });
      setSplitValues(map);
      setReceiptFile(null);
      return;
    }

    const matchedDest = initialDate
      ? destinations.find((d) => initialDate >= d.arrivalDate && initialDate <= d.departureDate)
      : destinations[0];
    const defaultDate = initialDate || matchedDest?.arrivalDate || tripStartDate;
    const suggestedCur =
      initialCurrency || suggestCurrencyForCountry(matchedDest?.countryCode, 'EUR');

    setDescription('');
    setOriginalAmount('');
    setOriginalCurrency(suggestedCur);
    setOccurredAtLocal(`${defaultDate}T12:00`);
    setTimeZone(initialTimeZone || 'Europe/Budapest');
    setCategory('food');
    setPlaceId('');
    setPaymentMethodId(paymentMethods[0]?.id ?? '');
    setPaidBy(travelers[0]?.id ?? '');
    setSplitMode('shares');
    const equalMap: Record<string, string> = {};
    for (const tr of travelers) {
      equalMap[tr.id] = '1';
    }
    setSplitValues(equalMap);
    setReceiptFile(null);
  }, [
    open,
    editingExpense,
    destinations,
    tripStartDate,
    paymentMethods,
    travelers,
    initialDate,
    initialCurrency,
    initialTimeZone,
  ]);

  // Sugerir moeda ao mudar a data (apenas na criação)
  const handleDateChange = (nextDateTime: string) => {
    setOccurredAtLocal(nextDateTime);
    if (!editingExpense && nextDateTime.length >= 10) {
      const datePart = nextDateTime.slice(0, 10);
      const matchedDest = destinations.find(
        (d) => datePart >= d.arrivalDate && datePart <= d.departureDate,
      );
      if (matchedDest) {
        const suggested = suggestCurrencyForCountry(matchedDest.countryCode, originalCurrency);
        setOriginalCurrency(suggested);
      }
    }
  };

  const selectedMethod = useMemo(
    () => paymentMethods.find((pm) => pm.id === paymentMethodId) ?? null,
    [paymentMethods, paymentMethodId],
  );

  const parsedAmount = parseAmountInput(originalAmount);
  const amount = parsedAmount && new Decimal(parsedAmount).gt(0) ? parsedAmount : null;

  // Editar só a descrição, a foto ou a divisão não pode recalcular o câmbio nem mexer na carteira
  const keepsConversion =
    editingExpense !== null &&
    amount === editingExpense.originalAmount &&
    originalCurrency.toUpperCase() === editingExpense.originalCurrency &&
    (paymentMethodId || null) === editingExpense.paymentMethodId &&
    (paidBy === editingExpense.paidBy ||
      editingExpense.conversion.rateSource !== 'currency_lot');

  // Carteira como estaria sem o gasto em edição: o dinheiro dele volta antes do novo cálculo
  const baseLots = useMemo(
    () =>
      editingExpense ? restoreCurrencyLots(currencyLots, editingExpense) : currencyLots,
    [currencyLots, editingExpense],
  );

  // Lotes disponíveis para dinheiro vivo
  const matchingCashLots = useMemo(() => {
    if (selectedMethod?.type !== 'cash') return [];
    const cur = originalCurrency.toUpperCase();
    const byOwner = baseLots.filter(
      (l) =>
        !l.deletedAt &&
        l.currency.toUpperCase() === cur &&
        l.userId === paidBy &&
        new Decimal(l.amountRemaining).gt(0),
    );
    if (byOwner.length > 0) return byOwner;
    return baseLots.filter(
      (l) =>
        !l.deletedAt &&
        l.currency.toUpperCase() === cur &&
        new Decimal(l.amountRemaining).gt(0),
    );
  }, [selectedMethod, baseLots, originalCurrency, paidBy]);

  // Prévia da conversão em tempo real (100% decimal.js)
  const conversionPreview = useMemo<{
    conversion: ExpenseConversion | null;
    lotsAfter: CurrencyLot[];
    lotConsumptions: LotConsumption[];
    cashShortfall: string | null;
    usedCashLot: boolean;
    missingRate: boolean;
  }>(() => {
    const empty = {
      conversion: null,
      lotsAfter: baseLots,
      lotConsumptions: [],
      cashShortfall: null,
      usedCashLot: false,
      missingRate: false,
    };
    if (!amount) return empty;
    if (editingExpense && keepsConversion) {
      return {
        ...empty,
        conversion: editingExpense.conversion,
        lotsAfter: currencyLots,
        lotConsumptions: editingExpense.lotConsumptions ?? [],
        usedCashLot: editingExpense.conversion.rateSource === 'currency_lot',
      };
    }
    const amountDec = new Decimal(amount);

    // Caso 1: Dinheiro vivo com lotes na carteira
    if (selectedMethod?.type === 'cash' && matchingCashLots.length > 0) {
      const lotPaidCurrency = matchingCashLots[0]!.paidCurrency;
      const refRate = getReferenceRateString(originalCurrency, lotPaidCurrency, fxSnapshot.table);
      const consumed = consumeCurrencyLotsWeightedAverage(
        matchingCashLots,
        amountDec.toFixed(),
        originalCurrency,
        lotPaidCurrency,
        refRate,
      );
      const consumedById = new Map(consumed.updatedLots.map((lot) => [lot.id, lot]));
      const lotsAfter = baseLots.map((lot) => consumedById.get(lot.id) ?? lot);

      const shortfallDec = new Decimal(consumed.remainingShortfall);
      if (shortfallDec.gt(0) && refRate) {
        // Parte faltante estimada na referência
        const extraCharged = shortfallDec.mul(new Decimal(refRate));
        const totalCharged = new Decimal(consumed.conversion.amountCharged).plus(extraCharged);
        const blendedRate = totalCharged.div(amountDec);
        return {
          conversion: {
            ...consumed.conversion,
            amountCharged: totalCharged.toFixed(),
            rateUsed: blendedRate.toFixed(),
          },
          lotsAfter,
          lotConsumptions: consumed.consumptions,
          cashShortfall: consumed.remainingShortfall,
          usedCashLot: true,
          missingRate: false,
        };
      }

      return {
        conversion: consumed.conversion,
        lotsAfter,
        lotConsumptions: consumed.consumptions,
        cashShortfall: shortfallDec.gt(0) ? consumed.remainingShortfall : null,
        usedCashLot: true,
        missingRate: false,
      };
    }

    // Caso 2: Estimativa com taxa de referência + tarifas do meio de pagamento
    const billingCurrency = selectedMethod?.billingCurrency ?? homeCurrency;
    const refRate = getReferenceRateString(originalCurrency, billingCurrency, fxSnapshot.table);

    if (!refRate) return { ...empty, missingRate: true };

    const estimated = estimateExpenseConversion({
      originalAmount: amountDec.toFixed(),
      originalCurrency,
      billingCurrency,
      referenceRate: refRate,
      feesPercent: selectedMethod?.defaultFeePercent ?? '0',
      feesFixed: selectedMethod?.defaultFeeFixed ?? '0',
    });

    return { ...empty, conversion: estimated };
  }, [
    amount,
    originalCurrency,
    selectedMethod,
    matchingCashLots,
    baseLots,
    currencyLots,
    fxSnapshot.table,
    homeCurrency,
    editingExpense,
    keepsConversion,
  ]);

  // Valor estimado na moeda base da viagem (para prévia da divisão)
  const previewBaseAmount = useMemo(() => {
    if (!conversionPreview.conversion) return null;
    if (conversionPreview.conversion.billingCurrency === tripBaseCurrency) {
      return new Decimal(conversionPreview.conversion.amountCharged);
    }
    return convertAmountWithTable(
      conversionPreview.conversion.amountCharged,
      conversionPreview.conversion.billingCurrency,
      tripBaseCurrency,
      fxSnapshot.table,
    );
  }, [conversionPreview.conversion, tripBaseCurrency, fxSnapshot.table]);

  // Ajustar valores padrão quando usuário muda o modo de divisão
  const handleSplitModeChange = (nextMode: ExpenseSplitMode) => {
    setSplitMode(nextMode);
    const values =
      nextMode === 'shares'
        ? travelers.map(() => '1')
        : splitEvenly(nextMode === 'percent' ? '100' : (amount ?? '0'), travelers.length);
    setSplitValues(
      Object.fromEntries(travelers.map((tr, i) => [tr.id, formatAmountForInput(values[i])])),
    );
  };

  const handleEqualizeSplits = () => {
    handleSplitModeChange(splitMode);
  };

  // Cotas e percentuais aceitam decimais livres; valores exatos seguem a leitura de dinheiro
  const splits = useMemo<ExpenseSplit[] | null>(() => {
    const parse = splitMode === 'exact' ? parseAmountInput : parseRateInput;
    const parsed = travelers.map((tr) => parse(splitValues[tr.id]?.trim() || '0'));
    if (parsed.includes(null)) return null;
    return travelers
      .map((tr, i) => ({ memberId: tr.id, mode: splitMode, value: parsed[i]! }))
      .filter((split) => new Decimal(split.value).gt(0));
  }, [travelers, splitMode, splitValues]);

  const splitCheck =
    splits && amount && splits.length > 0 ? validateExpenseSplits(amount, splits) : null;
  const splitsValid = travelers.length === 0 || splitCheck?.valid === true;

  const splitPreviewByMember = useMemo<Record<string, string>>(
    () =>
      previewBaseAmount && splits
        ? calculateExpenseSplits(previewBaseAmount.toFixed(), splits)
        : {},
    [previewBaseAmount, splits],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !amount || !conversionPreview.conversion) return;
    if (!splits || !splitsValid) return;
    setSaving(true);
    try {
      let receiptDocumentId = editingExpense?.receiptDocumentId ?? null;
      if (receiptFile) {
        const blobId = newId();
        await db.file_blobs.put({
          id: blobId,
          mimeType: receiptFile.type || 'application/octet-stream',
          fileName: receiptFile.name,
          size: receiptFile.size,
          data: receiptFile,
          localOnly: false,
          createdAt: nowIso(),
        });
        const doc = await createRecord('documents', {
          tripId,
          personName: travelers.find((tr) => tr.id === paidBy)?.name ?? null,
          type: 'other',
          title: t('expenses.form.receiptTitle', { description: description.trim() }),
          fileName: receiptFile.name,
          mimeType: receiptFile.type || 'application/octet-stream',
          fileSize: receiptFile.size,
          blobId,
          remoteFile: null,
          localOnly: false,
          expiresAt: null,
        });
        receiptDocumentId = doc.id;
      }

      const occurredAtIso = occurredAtLocal.length === 16 ? `${occurredAtLocal}:00` : occurredAtLocal;

      const data = {
        description: description.trim(),
        originalAmount: amount,
        originalCurrency: originalCurrency.toUpperCase(),
        occurredAt: occurredAtIso,
        timeZone,
        category,
        placeId: placeId || null,
        paymentMethodId: paymentMethodId || null,
        paidBy: paidBy || travelers[0]?.id || 'local-user',
        splits,
        receiptDocumentId,
        conversion: conversionPreview.conversion,
        // Gasto antigo mantido como está continua sem esta informação (ver `restoreCurrencyLots`)
        ...(keepsConversion ? {} : { lotConsumptions: conversionPreview.lotConsumptions }),
      };
      await commitOperations(
        [
          editingExpense
            ? { kind: 'update', table: 'expenses', id: editingExpense.id, changes: data }
            : { kind: 'create', table: 'expenses', data: { tripId, ...data } },
          ...buildLotBalanceOperations(currencyLots, conversionPreview.lotsAfter),
        ],
        { recordUndo: true, undoLabel: editingExpense ? 'update-expense' : 'create-expense' },
      );

      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={editingExpense ? t('expenses.form.editTitle') : t('expenses.form.title')}
        className="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Valor e moeda */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-amount">
                {t('expenses.form.originalAmount')}
              </label>
              <AmountInput
                id="exp-amount"
                required
                value={originalAmount}
                currency={originalCurrency}
                onValueChange={setOriginalAmount}
                data-testid="expense-amount-input"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-currency">
                {t('expenses.form.originalCurrency')}
              </label>
              <Select
                id="exp-currency"
                value={originalCurrency}
                onChange={(e) => setOriginalCurrency(e.target.value)}
                data-testid="expense-currency-select"
              >
                {currencies.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Descrição */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-muted" htmlFor="exp-desc">
              {t('expenses.form.description')}
            </label>
            <Input
              id="exp-desc"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('expenses.form.descriptionPlaceholder')}
              data-testid="expense-desc-input"
            />
          </div>

          {/* Meio de pagamento e Quem pagou */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-method">
                {t('expenses.form.paymentMethod')}
              </label>
              <Select
                id="exp-method"
                value={paymentMethodId}
                onChange={(e) => setPaymentMethodId(e.target.value)}
                data-testid="expense-method-select"
              >
                <option value="">{t('common.none')}</option>
                {paymentMethods.map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {pm.name} ({pm.billingCurrency})
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-paidby">
                {t('expenses.form.paidBy')}
              </label>
              <Select
                id="exp-paidby"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                data-testid="expense-paidby-select"
              >
                {travelers.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Prévia da conversão honesta */}
          {conversionPreview.missingRate && (
            <div className="flex items-start gap-2 rounded-xl border border-amber/40 bg-amber-soft px-3.5 py-2.5 text-xs text-ink">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber mt-0.5" />
              <span>
                {t('fx.noRateWarning', {
                  from: originalCurrency,
                  to: selectedMethod?.billingCurrency ?? homeCurrency,
                })}
              </span>
            </div>
          )}

          {conversionPreview.conversion && (
            <div
              className="rounded-xl border border-line bg-surface-muted/70 p-3.5 space-y-1.5"
              data-testid="expense-conversion-preview"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                  {conversionPreview.usedCashLot ? (
                    <Banknote className="h-3.5 w-3.5 text-seagreen" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  )}
                  {conversionPreview.usedCashLot
                    ? t('expenses.form.previewCashLot')
                    : t('expenses.form.previewEstimated')}
                </span>
                <span className="font-serif text-base font-bold tabular-nums text-ink">
                  {formatMoney(
                    conversionPreview.conversion.amountCharged,
                    conversionPreview.conversion.billingCurrency,
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-muted tabular-nums">
                <span>
                  {t('expenses.form.previewEffectiveRate', {
                    from: originalCurrency,
                    rate: formatRate(conversionPreview.conversion.rateUsed),
                    to: conversionPreview.conversion.billingCurrency,
                  })}
                </span>
                {conversionPreview.conversion.referenceRate && (
                  <span>
                    {t('expenses.form.previewReferenceRate', {
                      from: originalCurrency,
                      rate: formatRate(conversionPreview.conversion.referenceRate),
                      to: conversionPreview.conversion.billingCurrency,
                    })}
                  </span>
                )}
              </div>
              {conversionPreview.cashShortfall && (
                <p className="text-xs text-amber font-medium">
                  {t('expenses.form.previewShortfall', {
                    amount: conversionPreview.cashShortfall,
                    currency: originalCurrency,
                  })}
                </p>
              )}
            </div>
          )}

          {/* Categoria e Local */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-cat">
                {t('expenses.form.category')}
              </label>
              <Select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                data-testid="expense-category-select"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`expenses.categories.${cat}`)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-place">
                {t('expenses.form.place')}
              </label>
              <Select
                id="exp-place"
                value={placeId}
                onChange={(e) => setPlaceId(e.target.value)}
                data-testid="expense-place-select"
              >
                <option value="">{t('common.none')}</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.city ? `(${p.city})` : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Data/hora e Fuso */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-date">
                {t('expenses.form.occurredAt')}
              </label>
              <Input
                id="exp-date"
                type="datetime-local"
                value={occurredAtLocal}
                onChange={(e) => handleDateChange(e.target.value)}
                data-testid="expense-date-input"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="exp-tz">
                {t('expenses.form.timeZone')}
              </label>
              <Select
                id="exp-tz"
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                data-testid="expense-tz-select"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Divisão entre viajantes */}
          <div className="rounded-xl border border-line bg-paper/50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                {t('expenses.form.splitTitle')}
              </span>
              <div className="flex items-center gap-2">
                <Select
                  value={splitMode}
                  onChange={(e) => handleSplitModeChange(e.target.value as ExpenseSplitMode)}
                  className="min-h-8 h-8 py-1 text-xs w-auto"
                  aria-label={t('expenses.form.splitMode')}
                  data-testid="expense-split-mode-select"
                >
                  <option value="shares">{t('expenses.splitModes.shares')}</option>
                  <option value="percent">{t('expenses.splitModes.percent')}</option>
                  <option value="exact">
                    {t('expenses.splitModes.exact')} ({originalCurrency})
                  </option>
                </Select>
                <Button type="button" size="sm" variant="ghost" onClick={handleEqualizeSplits}>
                  {t('expenses.form.splitEqual')}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {travelers.map((tr) => {
                const owed = splitPreviewByMember[tr.id];
                return (
                  <div
                    key={tr.id}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="text-ink font-medium truncate">{tr.name}</span>
                    <div className="flex items-center gap-2">
                      <Input
                        inputMode="decimal"
                        value={splitValues[tr.id] ?? '0'}
                        onChange={(e) =>
                          setSplitValues((prev) => ({ ...prev, [tr.id]: e.target.value }))
                        }
                        className="min-h-9 h-9 w-24 text-right tabular-nums"
                        aria-label={t('expenses.form.splitPartOf', { name: tr.name })}
                        data-testid={`expense-split-${tr.id}`}
                      />
                      <span className="w-24 text-right text-xs text-ink-muted tabular-nums">
                        {owed ? formatMoney(owed, tripBaseCurrency) : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {amount && !splitsValid && (
              <p className="text-xs font-medium text-danger" data-testid="expense-split-error">
                {!splitCheck
                  ? t('expenses.form.splitInvalid')
                  : splitCheck.expected === null
                    ? t('expenses.form.splitInvalid')
                    : splitMode === 'percent'
                      ? t('expenses.form.splitPercentMismatch', {
                          sum: formatAmountForInput(splitCheck.sum),
                        })
                      : t('expenses.form.splitExactMismatch', {
                          sum: formatMoney(splitCheck.sum, originalCurrency),
                          total: formatMoney(amount, originalCurrency),
                        })}
              </p>
            )}
          </div>

          {/* Anexo de recibo offline */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-muted flex items-center gap-1.5" htmlFor="exp-receipt">
              <Paperclip className="h-3.5 w-3.5" />
              {t('expenses.form.receipt')}
            </label>
            <Input
              id="exp-receipt"
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
              className="py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-terracotta/15 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-terracotta"
              data-testid="expense-receipt-input"
            />
            {(receiptFile || editingExpense?.receiptDocumentId) && (
              <p className="text-xs text-seagreen flex items-center gap-1">
                <Receipt className="h-3.5 w-3.5" />
                {receiptFile ? receiptFile.name : t('expenses.form.receiptAttached')}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={
                saving || !description.trim() || !conversionPreview.conversion || !splitsValid
              }
              data-testid="expense-submit-btn"
            >
              {t('expenses.form.saveExpense')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmStatementModal({
  expense,
  open,
  onOpenChange,
}: {
  expense: Expense | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [amountCharged, setAmountCharged] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && expense) {
      setAmountCharged(
        formatAmountForInput(
          new Decimal(expense.conversion.amountCharged).toDecimalPlaces(2).toFixed(2),
        ),
      );
    }
  }, [open, expense]);

  const preview = useMemo(() => {
    if (!expense) return null;
    const charged = parseAmountInput(amountCharged);
    if (!charged || new Decimal(charged).lte(0)) return null;
    return confirmExpenseWithStatement(
      expense.originalAmount,
      charged,
      expense.conversion.billingCurrency,
      expense.conversion.referenceRate,
      expense.conversion.feesPercent,
      expense.conversion.feesFixed,
    );
  }, [expense, amountCharged]);

  if (!expense) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    setSaving(true);
    try {
      await updateRecord(
        'expenses',
        expense.id,
        { conversion: preview.conversion },
        { recordUndo: true, undoLabel: 'confirm-statement' },
      );
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const diffDec = preview?.diffPercentVsReference
    ? new Decimal(preview.diffPercentVsReference)
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('expenses.statement.title')}
        description={t('expenses.statement.subtitle')}
      >
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="rounded-xl border border-line bg-surface-muted/70 px-3.5 py-2.5 flex items-center justify-between text-sm">
            <span className="text-ink-muted">{expense.description}</span>
            <span className="font-semibold tabular-nums text-ink">
              {formatMoney(expense.originalAmount, expense.originalCurrency)}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink-muted" htmlFor="stmt-charged">
              {t('expenses.statement.amountCharged', {
                currency: expense.conversion.billingCurrency,
              })}
            </label>
            <AmountInput
              id="stmt-charged"
              required
              value={amountCharged}
              currency={expense.conversion.billingCurrency}
              onValueChange={setAmountCharged}
              data-testid="statement-amount-input"
            />
          </div>

          {preview && (
            <div
              className="rounded-xl border border-line bg-paper/70 p-3.5 space-y-2"
              data-testid="statement-preview-box"
            >
              <div className="text-xs text-ink-muted tabular-nums">
                {t('expenses.statement.effectiveRate', {
                  from: expense.originalCurrency,
                  rate: formatRate(preview.effectiveRate),
                  to: expense.conversion.billingCurrency,
                })}
              </div>

              {diffDec && (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      diffDec.gt(new Decimal('0.05'))
                        ? 'amber'
                        : diffDec.lt(new Decimal('-0.05'))
                          ? 'seagreen'
                          : 'default'
                    }
                    data-testid="statement-diff-badge"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {diffDec.gt(new Decimal('0.05'))
                      ? t('expenses.statement.aboveRef', {
                          pct: formatPercent(preview.diffPercentVsReference!),
                        })
                      : diffDec.lt(new Decimal('-0.05'))
                        ? t('expenses.statement.belowRef', {
                            pct: formatPercent(preview.diffPercentVsReference!),
                          })
                        : t('expenses.statement.atRef')}
                  </Badge>
                </div>
              )}

              {preview.extraCostOverReference && (
                <p className="text-xs text-ink-muted tabular-nums">
                  {t('expenses.statement.extraCost', {
                    amount: formatMoney(
                      preview.extraCostOverReference,
                      expense.conversion.billingCurrency,
                    ),
                  })}
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={saving || !preview}
              data-testid="statement-confirm-btn"
            >
              {t('expenses.statement.confirmSave')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ReceiptViewerModal({
  documentId,
  onClose,
}: {
  documentId: string | null;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const { t } = useTranslation();
  const [title, setTitle] = useState('');

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!documentId) {
      setUrl(null);
      return;
    }

    void (async () => {
      const doc = await db.documents.get(documentId);
      if (!doc) return;
      setTitle(doc.title);
      setMimeType(doc.mimeType);
      const blobEntry = await db.file_blobs.get(doc.blobId);
      if (blobEntry) {
        activeUrl = URL.createObjectURL(blobEntry.data);
        setUrl(activeUrl);
      }
    })();

    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [documentId]);

  if (!documentId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-ink/85 backdrop-blur-sm p-4"
      data-testid="receipt-viewer-modal"
    >
      <div className="flex items-center justify-between gap-2 pb-3 text-white">
        <span className="font-serif text-base font-semibold truncate">{title}</span>
        <Button type="button" size="icon" variant="secondary" onClick={onClose} aria-label={t('common.close')}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center rounded-2xl bg-surface overflow-hidden">
        {!url ? (
          <p className="text-sm text-ink-muted">{t('common.loading')}</p>
        ) : mimeType.includes('pdf') ? (
          <iframe src={url} title={title} className="h-full w-full border-0" />
        ) : (
          <img src={url} alt={title} className="max-h-full max-w-full object-contain" />
        )}
      </div>
    </div>
  );
}
