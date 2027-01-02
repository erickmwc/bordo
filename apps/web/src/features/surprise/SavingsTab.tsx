import { Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@bordo/core';
import { confirmAction, showToast } from '@/components/feedback/feedback';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { centsToInput, formatCents, parseCents } from './amounts';
import { request, type Savings } from './api';
import { LoadState } from './LoadState';
import { refreshSurprise } from './surpriseStore';
import { useAction } from './useAction';
import { useLoad } from './useLoad';
import { InkStamp, Section, tiltOf } from './visuals';

export function SavingsTab({ meId, currency }: { meId: string; currency: string }) {
  const { t } = useTranslation();
  const { data, error, reload, setData } = useLoad<Savings>('/caixinha');
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const { run } = useAction();
  if (!data) return <LoadState error={error} onRetry={reload} />;

  const money = (cents: number) => formatCents(cents, currency);
  const progress = data.goal > 0 ? Math.min(1, data.saved / data.goal) : 0;
  const nameOf = (id: string) => data.members.find((m) => m.id === id)?.name ?? '';

  const remove = async (id: string) => {
    const accepted = await confirmAction({
      title: t('surprise.savings.removeTitle'),
      description: t('surprise.savings.removeText'),
      confirmLabel: t('common.delete'),
    });
    if (accepted)
      await run(async () => setData(await request<Savings>('DELETE', `/depositos/${id}`)));
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <Section title={t('surprise.savings.title')} hint={t('surprise.savings.hint')}>
          <Suitcase
            deposits={data.deposits}
            nameOf={nameOf}
            full={data.goal > 0 && data.saved >= data.goal}
            fresh={fresh}
          />
          <p
            className="mt-5 font-serif text-4xl font-bold tabular-nums text-ink"
            data-testid="savings-total"
          >
            {money(data.saved)}
          </p>
          <div
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            aria-label={t('surprise.savings.progress')}
          >
            <div
              className="h-full rounded-full bg-seagreen transition-[width] duration-700"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            {data.goal > 0
              ? t('surprise.savings.goal', { goal: money(data.goal), count: data.months })
              : t('surprise.savings.noGoal')}
            {data.carryOver > 0 &&
              ` ${t('surprise.savings.carryOver', { amount: money(data.carryOver) })}`}
          </p>
          <Button className="mt-5 w-full" onClick={() => setAdding(true)} data-testid="savings-add">
            {t('surprise.savings.add')}
          </Button>
        </Section>
      </div>

      <div className="space-y-6">
        <Section
          title={t('surprise.savings.thisMonth')}
          hint={t('surprise.savings.deadline', { day: data.deadlineDay })}
        >
          <ul className="divide-y divide-line">
            {data.members.map((m) => (
              <li key={m.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-ink">{m.name}</span>
                  <span
                    className={cn(
                      'text-sm font-medium',
                      m.status === 'onTime'
                        ? 'text-seagreen-ink'
                        : m.status === 'late'
                          ? 'text-danger'
                          : 'text-ink-muted',
                    )}
                  >
                    {t(`surprise.savings.status.${m.status}`)}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {t('surprise.savings.streak', { count: m.streak })}{' '}
                  {t('surprise.savings.nextCard', { count: m.toNextCard })}
                </p>
              </li>
            ))}
          </ul>
        </Section>
        <Section title={t('surprise.savings.deposits')}>
          {data.deposits.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('surprise.savings.noDeposits')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {[...data.deposits].reverse().map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-ink-muted">
                    {formatShortDate(d.date)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">{nameOf(d.memberId)}</span>
                  {d.onTime && (
                    <InkStamp
                      ink="seagreen"
                      tilt={tiltOf(d.id, 6)}
                      className="hidden sm:inline-flex"
                    >
                      {t('surprise.savings.onTime')}
                    </InkStamp>
                  )}
                  <span className="tabular-nums font-medium text-ink">{money(d.amount)}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void remove(d.id)}
                    aria-label={t('common.delete')}
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title={t('surprise.savings.add')}>
          <DepositForm
            savings={data}
            meId={meId}
            currency={currency}
            onSaved={(next, memberId) => {
              const known = new Set(data.deposits.map((d) => d.id));
              setFresh(next.deposits.find((d) => !known.has(d.id))?.id ?? null);
              setData(next);
              setAdding(false);
              if (next.newCards > 0) {
                showToast(
                  t('surprise.savings.cardEarned', {
                    name: nameOf(memberId),
                    count: next.newCards,
                  }),
                );
              }
              void refreshSurprise();
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DepositForm({
  savings,
  meId,
  currency,
  onSaved,
}: {
  savings: Savings;
  meId: string;
  currency: string;
  onSaved: (next: Savings & { newCards: number }, memberId: string) => void;
}) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const monthlyOf = useCallback(
    (id: string) => centsToInput(savings.members.find((m) => m.id === id)?.monthly ?? 0),
    [savings],
  );
  const [memberId, setMemberId] = useState(meId);
  const [amount, setAmount] = useState(() => monthlyOf(meId));
  const [date, setDate] = useState(savings.today);
  const cents = parseCents(amount);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          async () =>
            onSaved(
              await request('POST', '/depositos', { memberId, amount: cents, date }),
              memberId,
            ),
          { inline: true },
        );
      }}
    >
      <Field label={t('surprise.savings.who')}>
        <Select
          value={memberId}
          onChange={(e) => {
            setMemberId(e.target.value);
            setAmount(monthlyOf(e.target.value));
          }}
        >
          {savings.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('surprise.savings.amount', { currency })}>
        <AmountInput
          value={amount}
          currency={currency}
          onValueChange={setAmount}
          data-testid="deposit-amount"
        />
      </Field>
      <Field label={t('surprise.savings.date')} error={error}>
        <Input
          type="date"
          value={date}
          max={savings.today}
          required
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>
      <Button type="submit" className="w-full" disabled={busy || !cents} data-testid="deposit-save">
        {t('common.save')}
      </Button>
    </form>
  );
}

const SPOTS = [
  [62, 128],
  [122, 150],
  [196, 126],
  [256, 158],
  [92, 178],
  [168, 184],
  [238, 196],
  [52, 196],
  [146, 122],
  [212, 164],
  [108, 204],
  [268, 122],
  [72, 72],
  [136, 84],
  [208, 74],
  [256, 90],
] as const;
const STICKER_COLORS = [
  'var(--day-0)',
  'var(--day-1)',
  'var(--day-2)',
  'var(--day-4)',
  'var(--day-3)',
];

/** A mala ganha um adesivo por depósito, com o mês e a inicial de quem guardou. */
function Suitcase({
  deposits,
  nameOf,
  full,
  fresh,
}: {
  deposits: Savings['deposits'];
  nameOf: (id: string) => string;
  full: boolean;
  fresh: string | null;
}) {
  const { t } = useTranslation();
  const [animate, setAnimate] = useState(false);
  useEffect(() => setAnimate(true), []);
  // Com a mala cheia de adesivos, ficam à vista os mais novos
  const visible = deposits.slice(-SPOTS.length);
  const offset = deposits.length - visible.length;
  return (
    <div className="relative mx-auto max-w-sm">
      <svg
        viewBox="0 0 320 240"
        role="img"
        aria-label={t('surprise.savings.suitcase', { count: deposits.length })}
        className="w-full"
      >
        <path
          d="M126 50V34q0-14 14-14h40q14 0 14 14v16"
          fill="none"
          stroke="#6b3f22"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <rect x="20" y="48" width="280" height="176" rx="18" fill="#a8683b" />
        <rect x="20" y="48" width="280" height="62" rx="18" fill="#b87645" />
        <rect x="20" y="100" width="280" height="9" fill="#7d4a29" />
        <rect x="66" y="48" width="14" height="176" fill="#7d4a29" opacity=".55" />
        <rect x="240" y="48" width="14" height="176" fill="#7d4a29" opacity=".55" />
        <rect x="62" y="96" width="22" height="18" rx="3" fill="#e0b04b" />
        <rect x="236" y="96" width="22" height="18" rx="3" fill="#e0b04b" />
        {visible.map((d, i) => {
          const [x, y] = SPOTS[(i + offset) % SPOTS.length]!;
          const color = STICKER_COLORS[(i + offset) % STICKER_COLORS.length];
          return (
            <g key={d.id} transform={`translate(${x},${y}) rotate(${tiltOf(d.id, 16)})`}>
              <g className={cn(animate && d.id === fresh && 'surprise-sticker-new')}>
                {(i + offset) % 3 === 0 ? (
                  <circle r="21" fill={color} stroke="#fffdf8" strokeWidth="2.5" />
                ) : (
                  <rect
                    x="-27"
                    y="-16"
                    width="54"
                    height="32"
                    rx="6"
                    fill={color}
                    stroke="#fffdf8"
                    strokeWidth="2.5"
                  />
                )}
                <text y="-1" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fffdf8">
                  {formatShortDate(d.date).split(' de ')[1]?.replace('.', '') ?? ''}
                </text>
                <text y="11" textAnchor="middle" fontSize="10" fill="#fffdf8">
                  {nameOf(d.memberId).slice(0, 1)}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      {full && (
        <InkStamp
          ink="seagreen"
          tilt={-12}
          className="surprise-stamp-falls absolute right-2 top-2 bg-surface/90 text-sm"
        >
          {t('surprise.savings.goalReached')}
        </InkStamp>
      )}
    </div>
  );
}
