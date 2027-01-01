import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { formatCents, parseCents } from './amounts';
import type { ExpenseKind } from './api';
import type { DossierTabProps } from './DossierHome';
import { Section } from './visuals';

const KINDS: ExpenseKind[] = ['transport', 'lodging', 'activities', 'food', 'other'];

/** Contas da surpresa: o que foi lançado aqui mais os gastos da viagem do Bordo. */
export function DossierMoney({ dossier, currency, change, busy, error }: DossierTabProps) {
  const { t } = useTranslation();
  const money = (cents: number) => formatCents(cents, currency);
  const empty = { description: '', amount: '', category: 'transport' as ExpenseKind };
  const [draft, setDraft] = useState(empty);
  const cents = parseCents(draft.amount);
  const totals = [
    { key: 'saved', value: dossier.saved },
    { key: 'spent', value: dossier.spent },
    { key: 'left', value: dossier.left },
  ];
  const rows = [
    ...dossier.expenses.map((e) => ({ ...e, fromTrip: false })),
    ...dossier.tripExpenses.map((e, i) => ({ ...e, id: `trip-${i}`, fromTrip: true })),
  ];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Section
        title={t('surprise.money.title')}
        hint={t('surprise.money.hint')}
        testId="dossier-money"
      >
        <dl className="mb-5 grid grid-cols-3 gap-3 border-b border-line pb-5">
          {totals.map(({ key, value }) => (
            <div key={key}>
              <dt className="text-xs text-ink-muted">{t(`surprise.money.${key}`)}</dt>
              <dd
                className={cn(
                  'mt-1 font-serif text-lg font-semibold tabular-nums sm:text-2xl',
                  value < 0 ? 'text-danger' : 'text-ink',
                )}
              >
                {money(value)}
              </dd>
            </div>
          ))}
        </dl>
        {rows.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('surprise.money.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((e) => (
              <li key={e.id} className="flex min-h-12 items-center gap-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink">{e.description}</span>
                  <span className="text-xs text-ink-muted">
                    {t(`surprise.money.kinds.${e.category}`)}
                    {e.fromTrip && `, ${t('surprise.money.fromTrip')}`}
                  </span>
                </span>
                <span className="tabular-nums font-medium text-ink">{money(e.amount)}</span>
                {e.fromTrip ? (
                  <span className="w-11" />
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={t('common.delete')}
                    onClick={() => void change('DELETE', `/dossie/gastos/${e.id}`)}
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={t('surprise.money.add')} hint={t('surprise.money.addHint')}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void change('POST', '/dossie/gastos', { ...draft, amount: cents }, true).then(
              (ok) => ok && setDraft(empty),
            );
          }}
        >
          <Field label={t('surprise.money.description')}>
            <Input
              required
              maxLength={120}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </Field>
          <Field label={t('surprise.savings.amount', { currency })}>
            <AmountInput
              value={draft.amount}
              currency={currency}
              onValueChange={(amount) => setDraft({ ...draft, amount })}
            />
          </Field>
          <Field label={t('surprise.money.kind')} error={error}>
            <Select
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value as ExpenseKind })}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`surprise.money.kinds.${k}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={busy || !cents}>
            {t('common.add')}
          </Button>
        </form>
      </Section>
    </div>
  );
}
