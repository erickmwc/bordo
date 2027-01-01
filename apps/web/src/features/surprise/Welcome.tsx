import { useLiveQuery } from 'dexie-react-hooks';
import { KeyRound, MailOpen, PlaneTakeoff } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { cn } from '@/lib/utils';
import { parseCents } from './amounts';
import { request } from './api';
import { PinInput } from './PinInput';
import { enterWith } from './surpriseStore';
import { useAction } from './useAction';
import { PLANE_PATH, WaxSeal } from './visuals';

export function Welcome({ onInvite }: { onInvite: (invite: string, name: string) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [link, setLink] = useState('');
  if (creating) return <SetupForm onInvite={onInvite} onCancel={() => setCreating(false)} />;

  const steps = [
    { key: 'plan', icon: KeyRound },
    { key: 'clues', icon: MailOpen },
    { key: 'reveal', icon: PlaneTakeoff },
  ];
  return (
    <div className="space-y-10">
      <section className="surprise-stage grid items-center gap-8 overflow-hidden rounded-3xl px-6 py-10 sm:px-12 sm:py-14 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="font-serif text-4xl font-semibold text-[#f6f1e7] sm:text-5xl">
            {t('surprise.title')}
          </h1>
          <p className="mt-4 max-w-lg text-lg text-[#d9e4e2]">{t('surprise.welcome.lead')}</p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Button size="lg" onClick={() => setCreating(true)} data-testid="surprise-start">
              {t('surprise.welcome.start')}
            </Button>
            <button
              type="button"
              onClick={() => setPasting(true)}
              className="min-h-11 text-sm text-[#d9e4e2] underline underline-offset-4 hover:text-white cursor-pointer"
            >
              {t('surprise.welcome.haveInvite')}
            </button>
          </div>
        </div>
        <div
          className="surprise-envelope mx-auto flex aspect-[1.55] w-full max-w-sm rotate-3 items-center justify-center"
          aria-hidden="true"
        >
          <div className="surprise-envelope-flap" />
          <WaxSeal className="relative h-24 w-24 drop-shadow-lg" />
          <svg
            viewBox="-12 -10 24 20"
            className="absolute bottom-5 right-6 w-9 -rotate-12 text-[#8a6a35]"
          >
            <path d={PLANE_PATH} fill="currentColor" />
          </svg>
        </div>
      </section>
      <ol className="grid gap-8 sm:grid-cols-3">
        {steps.map(({ key, icon: Icon }) => (
          <li key={key}>
            <Icon className="h-6 w-6 text-terracotta" aria-hidden="true" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-ink">
              {t(`surprise.welcome.steps.${key}.title`)}
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              {t(`surprise.welcome.steps.${key}.text`)}
            </p>
          </li>
        ))}
      </ol>
      <Dialog open={pasting} onOpenChange={setPasting}>
        <DialogContent
          title={t('surprise.welcome.haveInvite')}
          description={t('surprise.welcome.pasteHint')}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`/surpresa/convite#${link.trim().split('#').at(-1)}`);
            }}
          >
            <Input
              value={link}
              required
              aria-label={t('surprise.invite.link')}
              placeholder="https://"
              onChange={(e) => setLink(e.target.value)}
            />
            <Button type="submit" className="w-full" disabled={!link.trim()}>
              {t('surprise.pin.open')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SetupForm({
  onInvite,
  onCancel,
}: {
  onInvite: (invite: string, name: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const currency = useLiveQuery(() => db.users.get('local-primary-profile'))?.homeCurrency ?? 'BRL';
  const [form, setForm] = useState({
    ...{ myName: '', partnerName: '', homeCity: '', homeCode: '', pin: '', pinAgain: '' },
    ...{ myMonthly: '', partnerMonthly: '', tripsPerYear: 1, deadlineDay: 10, iAmHost: true },
  });
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    const myMonthly = parseCents(form.myMonthly, 0);
    const partnerMonthly = parseCents(form.partnerMonthly, 0);
    if (form.pin.length !== 4) return setProblem(t('surprise.errors.pinInvalido'));
    if (form.pin !== form.pinAgain) return setProblem(t('surprise.pin.different'));
    if (myMonthly === null || partnerMonthly === null) return setProblem(t('common.amountInvalid'));
    setProblem(null);
    await run(
      async () => {
        const { token, invite } = await request<{ token: string; invite: string }>(
          'POST',
          '/espacos',
          {
            ...{
              myName: form.myName,
              partnerName: form.partnerName,
              pin: form.pin,
              iAmHost: form.iAmHost,
            },
            ...{
              homeCity: form.homeCity,
              homeCode: form.homeCode,
              currency,
              myMonthly,
              partnerMonthly,
            },
            ...{ tripsPerYear: form.tripsPerYear, deadlineDay: form.deadlineDay },
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
        );
        onInvite(invite, form.partnerName.trim());
        await enterWith(token);
      },
      { inline: true },
    );
  };

  const heading = 'font-serif text-xl font-semibold text-ink';
  return (
    <form
      className="mx-auto max-w-2xl space-y-9 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-paper-sm)] sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <section className="space-y-4">
        <h2 className={heading}>{t('surprise.setup.who')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('surprise.setup.myName')}>
            <Input
              required
              maxLength={30}
              value={form.myName}
              onChange={(e) => set({ myName: e.target.value })}
              data-testid="setup-my-name"
            />
          </Field>
          <Field label={t('surprise.setup.partnerName')}>
            <Input
              required
              maxLength={30}
              value={form.partnerName}
              onChange={(e) => set({ partnerName: e.target.value })}
              data-testid="setup-partner-name"
            />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-ink-muted">
            {t('surprise.setup.firstHost')}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map((mine) => (
              <button
                key={String(mine)}
                type="button"
                aria-pressed={form.iAmHost === mine}
                data-testid={mine ? 'setup-i-plan' : 'setup-partner-plans'}
                onClick={() => set({ iAmHost: mine })}
                className={cn(
                  'min-h-12 rounded-xl border px-3 text-sm font-medium cursor-pointer',
                  form.iAmHost === mine
                    ? 'border-terracotta bg-terracotta/10 text-terracotta-ink'
                    : 'border-line text-ink-muted hover:bg-surface-muted',
                )}
              >
                {mine
                  ? t('surprise.setup.me')
                  : form.partnerName.trim() || t('surprise.setup.partner')}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <Field label={t('surprise.setup.homeCity')}>
            <Input
              required
              maxLength={40}
              value={form.homeCity}
              onChange={(e) => set({ homeCity: e.target.value })}
              data-testid="setup-home-city"
            />
          </Field>
          <Field label={t('surprise.setup.homeCode')}>
            <Input
              required
              maxLength={3}
              pattern="[A-Za-z]{3}"
              title={t('surprise.errors.codigoInvalido')}
              className="uppercase"
              value={form.homeCode}
              onChange={(e) => set({ homeCode: e.target.value })}
              data-testid="setup-home-code"
            />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className={heading}>{t('surprise.setup.savings')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('surprise.setup.savingsHint')}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('surprise.setup.myMonthly', { currency })}>
            <AmountInput
              value={form.myMonthly}
              currency={currency}
              onValueChange={(myMonthly) => set({ myMonthly })}
            />
          </Field>
          <Field label={t('surprise.setup.partnerMonthly', { currency })}>
            <AmountInput
              value={form.partnerMonthly}
              currency={currency}
              onValueChange={(partnerMonthly) => set({ partnerMonthly })}
            />
          </Field>
          <Field label={t('surprise.setup.tripsPerYear')}>
            <Select
              value={form.tripsPerYear}
              onChange={(e) => set({ tripsPerYear: Number(e.target.value) })}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('surprise.setup.deadlineDay')}>
            <Input
              type="number"
              min={1}
              max={28}
              required
              value={form.deadlineDay}
              onChange={(e) => set({ deadlineDay: Number(e.target.value) })}
            />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className={heading}>{t('surprise.setup.pin')}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t('surprise.setup.pinHint')}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('surprise.pin.choose')}>
            <PinInput
              value={form.pin}
              label={t('surprise.pin.choose')}
              onChange={(pin) => set({ pin })}
              testId="setup-pin"
            />
          </Field>
          <Field label={t('surprise.pin.again')}>
            <PinInput
              value={form.pinAgain}
              label={t('surprise.pin.again')}
              onChange={(pinAgain) => set({ pinAgain })}
              testId="setup-pin-again"
            />
          </Field>
        </div>
      </section>

      {(problem ?? error) && (
        <p className="text-sm text-danger" role="alert">
          {problem ?? error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={onCancel} type="button">
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={busy} data-testid="setup-create">
          {t('surprise.setup.create')}
        </Button>
      </div>
      <p className="text-xs text-ink-muted">{t('surprise.setup.privacy')}</p>
    </form>
  );
}
