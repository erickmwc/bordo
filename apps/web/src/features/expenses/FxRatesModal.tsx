import Decimal from 'decimal.js';
import { RefreshCw, Trash2, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FIXED_EUR_PEGS } from '@bordo/core';
import { confirmAction } from '@/components/feedback/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  deleteManualRate,
  saveManualRate,
  type FxRatesSnapshot,
} from '@/fx/frankfurter';

const HIGHLIGHT_CURRENCIES = ['BRL', 'USD', 'HUF', 'PLN', 'CZK', 'GBP', 'CHF'];

export function FxRatesModal({
  open,
  onOpenChange,
  snapshot,
  refreshing,
  onRefresh,
  onRatesChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: FxRatesSnapshot;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onRatesChanged: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('RSD');
  const [rateValue, setRateValue] = useState(snapshot.manualRates['RSD'] ?? '117.20');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await saveManualRate(code, rateValue);
      await onRatesChanged();
      setCode('');
      setRateValue('');
    } catch {
      setError(t('fx.manualInvalid'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteManual = async (currency: string) => {
    const accepted = await confirmAction({
      title: t('fx.deleteConfirm.title', { currency }),
      description: t('fx.deleteConfirm.description', { currency }),
      confirmLabel: t('common.delete'),
    });
    if (!accepted) return;
    await deleteManualRate(currency);
    await onRatesChanged();
  };

  const formatRate = (val: string) => {
    const dec = new Decimal(val);
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 5,
    }).format(dec.toNumber());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('fx.title')}
        description={t('fx.subtitle')}
        className="max-w-xl"
      >
        <div className="space-y-5">
          {/* Status e botão atualizar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/70 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Badge variant={snapshot.source === 'frankfurter' ? 'seagreen' : 'amber'}>
                {snapshot.source === 'frankfurter'
                  ? t('fx.updatedAt', { date: snapshot.date })
                  : t('fx.fallbackRates')}
              </Badge>
              <span>{t('fx.base')}</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              data-testid="fx-refresh-btn"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? t('fx.refreshing') : t('fx.refresh')}
            </Button>
          </div>

          {/* Paridades fixas ao Euro */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {t('fx.fixedPegBadge')}
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(FIXED_EUR_PEGS).map(([cur, val]) => (
                <div
                  key={cur}
                  className="flex items-center justify-between rounded-xl border border-line bg-surface-elevated px-3 py-2 text-sm"
                >
                  <span className="font-semibold text-ink">1 EUR =</span>
                  <span className="tabular-nums font-medium text-ink">
                    {formatRate(val)} {cur}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Taxas manuais (ex.: RSD) */}
          <div className="space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold text-ink">{t('fx.manualRatesTitle')}</h3>
              <p className="text-xs text-ink-muted">{t('fx.manualRatesHint')}</p>
            </div>

            {Object.keys(snapshot.manualRates).length > 0 && (
              <div className="space-y-1.5">
                {Object.entries(snapshot.manualRates).map(([cur, val]) => (
                  <div
                    key={cur}
                    className="flex items-center justify-between rounded-xl border border-line bg-surface-elevated px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant="terracotta">{cur}</Badge>
                      <span className="tabular-nums text-ink">
                        1 EUR = {formatRate(val)} {cur}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => void handleDeleteManual(cur)}
                      aria-label={t('fx.deleteConfirm.title', { currency: cur })}
                    >
                      <Trash2 className="h-4 w-4 text-ink-muted" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSaveManual} className="grid grid-cols-1 sm:grid-cols-[110px_1fr_auto] gap-2">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="RSD"
                maxLength={3}
                aria-label={t('fx.currencyCode')}
                data-testid="fx-manual-code-input"
              />
              <Input
                value={rateValue}
                onChange={(e) => setRateValue(e.target.value)}
                placeholder="117.20"
                inputMode="decimal"
                aria-label={t('fx.ratePerEur')}
                data-testid="fx-manual-rate-input"
              />
              <Button type="submit" disabled={saving || !code || !rateValue} data-testid="fx-manual-save-btn">
                <Plus className="h-4 w-4" />
                {t('common.save')}
              </Button>
            </form>
            {error && <p className="text-xs text-danger">{error}</p>}
          </div>

          {/* Principais moedas do BCE */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('fx.ecbBadge')}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {HIGHLIGHT_CURRENCIES.map((cur) => {
                const val = snapshot.table.rates[cur];
                if (!val) return null;
                return (
                  <div
                    key={cur}
                    className="flex items-center justify-between rounded-xl border border-line bg-paper/60 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-ink">{cur}</span>
                    <span className="tabular-nums text-ink-muted">{formatRate(val)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
