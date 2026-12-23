import { Banknote, CreditCard, Globe2, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  COUNTRY_PAYMENT_HINTS,
  formatAmountForInput,
  formatMoney,
  parseAmountInput,
  parseRateInput,
  type PaymentMethod,
  type PaymentMethodType,
} from '@bordo/core';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { EmptyState } from '@/components/signature/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { getCurrentActorId } from '@/db/database';
import { createRecord, updateRecord } from '@/db/mutations';

const PAYMENT_TYPES: PaymentMethodType[] = [
  'credit_card',
  'debit_card',
  'prepaid_multicurrency',
  'cash',
  'other',
];

function getTypeIcon(type: PaymentMethodType) {
  switch (type) {
    case 'cash':
      return Banknote;
    case 'prepaid_multicurrency':
      return Globe2;
    case 'credit_card':
    case 'debit_card':
      return CreditCard;
    default:
      return Wallet;
  }
}

export function PaymentMethodsTab({
  paymentMethods,
  userCountry,
  homeCurrency,
  currencies,
}: {
  paymentMethods: PaymentMethod[];
  userCountry: string;
  homeCurrency: string;
  currencies: string[];
}) {
  const { t } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<PaymentMethodType>('credit_card');
  const [billingCurrency, setBillingCurrency] = useState(homeCurrency);
  const [feePercent, setFeePercent] = useState('0');
  const [feeFixed, setFeeFixed] = useState('0');
  const [feeError, setFeeError] = useState(false);
  const [saving, setSaving] = useState(false);

  const hint = COUNTRY_PAYMENT_HINTS[userCountry.toUpperCase()];
  const feePercentLabel = hint
    ? t(hint.feePercentLabelKey)
    : t('payment.hints.generic.feePercentLabel');
  const feeFixedLabel = hint
    ? t(hint.feeFixedLabelKey)
    : t('payment.hints.generic.feeFixedLabel');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('credit_card');
    setBillingCurrency(homeCurrency);
    setFeePercent('0');
    setFeeFixed('0');
    setFeeError(false);
    setModalOpen(true);
  };

  const openEdit = (pm: PaymentMethod) => {
    setEditing(pm);
    setName(pm.name);
    setType(pm.type);
    setBillingCurrency(pm.billingCurrency);
    setFeePercent(pm.defaultFeePercent.replace('.', ','));
    setFeeFixed(formatAmountForInput(pm.defaultFeeFixed));
    setFeeError(false);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPct = parseRateInput(feePercent || '0');
    const normalizedFixed = parseAmountInput(feeFixed || '0');
    if (!normalizedPct || !normalizedFixed) {
      setFeeError(true);
      return;
    }
    if (!name.trim()) return;
    setFeeError(false);
    setSaving(true);
    try {

      if (editing) {
        await updateRecord(
          'payment_methods',
          editing.id,
          {
            name: name.trim(),
            type,
            billingCurrency: billingCurrency.toUpperCase(),
            defaultFeePercent: normalizedPct,
            defaultFeeFixed: normalizedFixed,
            countryCode: userCountry.toUpperCase(),
          },
          { recordUndo: true, undoLabel: 'update-payment-method' },
        );
      } else {
        const actorId = await getCurrentActorId();
        await createRecord(
          'payment_methods',
          {
            userId: actorId,
            name: name.trim(),
            type,
            billingCurrency: billingCurrency.toUpperCase(),
            defaultFeePercent: normalizedPct,
            defaultFeeFixed: normalizedFixed,
            countryCode: userCountry.toUpperCase(),
          },
          { recordUndo: true, undoLabel: 'create-payment-method' },
        );
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-ink">
            {t('expenses.methods.title')}
          </h2>
          <p className="text-sm text-ink-muted">{t('expenses.methods.subtitle')}</p>
        </div>
        <Button type="button" onClick={openCreate} data-testid="add-payment-method-btn">
          <Plus className="h-4 w-4" />
          {t('expenses.methods.addMethod')}
        </Button>
      </div>

      {paymentMethods.length === 0 ? (
        <EmptyState
          title={t('expenses.methods.emptyTitle')}
          description={t('expenses.methods.emptyDesc')}
          illustration="tickets"
          action={
            <Button type="button" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              {t('expenses.methods.addMethod')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {paymentMethods.map((pm) => {
            const Icon = getTypeIcon(pm.type);
            const pctFormatted = new Intl.NumberFormat('pt-BR', {
              maximumFractionDigits: 2,
            }).format(Number(pm.defaultFeePercent || '0'));

            return (
              <Card key={pm.id} data-testid={`payment-method-card-${pm.id}`}>
                <CardContent className="p-4 flex flex-col justify-between gap-3 h-full">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta/12 text-terracotta">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-ink truncate">{pm.name}</h3>
                        <p className="text-xs text-ink-muted">
                          {t(`expenses.paymentTypes.${pm.type}`)}
                        </p>
                      </div>
                    </div>
                    <Badge variant="default">{pm.billingCurrency}</Badge>
                  </div>

                  <div className="rounded-xl bg-surface-muted/70 px-3 py-2 text-xs text-ink-muted space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span>{feePercentLabel}</span>
                      <span className="tabular-nums font-semibold text-ink">{pctFormatted}%</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{feeFixedLabel}</span>
                      <span className="tabular-nums font-semibold text-ink">
                        {formatMoney(pm.defaultFeeFixed || '0', pm.billingCurrency)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(pm)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t('common.edit')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        void deleteWithFeedback(
                          { kind: 'delete', table: 'payment_methods', id: pm.id },
                          {
                            undoLabel: 'delete-payment-method',
                            toast: t('expenses.methods.deleted', { name: pm.name }),
                            confirm: {
                              title: t('expenses.methods.deleteConfirm.title', { name: pm.name }),
                              description: t('expenses.methods.deleteConfirm.description'),
                              confirmLabel: t('common.delete'),
                            },
                          },
                        )
                      }
                      aria-label={t('common.delete')}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-danger" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent
          title={editing ? t('common.edit') : t('expenses.methods.addMethod')}
          description={t('expenses.methods.feeHint')}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-ink-muted" htmlFor="pm-name">
                {t('expenses.methods.name')}
              </label>
              <Input
                id="pm-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('expenses.methods.namePlaceholder')}
                data-testid="pm-name-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="pm-type">
                  {t('expenses.methods.type')}
                </label>
                <Select
                  id="pm-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as PaymentMethodType)}
                  data-testid="pm-type-select"
                >
                  {PAYMENT_TYPES.map((pt) => (
                    <option key={pt} value={pt}>
                      {t(`expenses.paymentTypes.${pt}`)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="pm-currency">
                  {t('expenses.methods.billingCurrency')}
                </label>
                <Select
                  id="pm-currency"
                  value={billingCurrency}
                  onChange={(e) => setBillingCurrency(e.target.value)}
                  data-testid="pm-currency-select"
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
                <label className="text-xs font-medium text-ink-muted" htmlFor="pm-fee-pct">
                  {feePercentLabel}
                </label>
                <Input
                  id="pm-fee-pct"
                  inputMode="decimal"
                  value={feePercent}
                  onChange={(e) => setFeePercent(e.target.value)}
                  placeholder="0"
                  data-testid="pm-fee-pct-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="pm-fee-fixed">
                  {feeFixedLabel} ({billingCurrency})
                </label>
                <Input
                  id="pm-fee-fixed"
                  inputMode="decimal"
                  value={feeFixed}
                  onChange={(e) => setFeeFixed(e.target.value)}
                  placeholder="0"
                  data-testid="pm-fee-fixed-input"
                />
              </div>
            </div>

            {feeError && (
              <p className="text-xs text-danger">{t('expenses.methods.feeInvalid')}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={saving || !name.trim()} data-testid="pm-submit-btn">
                {t('common.save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
