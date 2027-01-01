import { Mail } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@bordo/core';
import { confirmAction } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatCents } from './amounts';
import { request } from './api';
import type { DossierTabProps } from './DossierHome';
import { HomecomingSections } from './Homecoming';
import { GuessList } from './PassengerHome';
import { refreshSurprise, sendLinkedTrip } from './surpriseStore';
import { useAction } from './useAction';
import { clock, Section, WaxSeal } from './visuals';

export function DossierReveal({
  dossier,
  currency,
  change,
  reload,
  busy,
  error,
  meId,
}: DossierTabProps & { meId: string }) {
  const { t } = useTranslation();
  const { run, busy: closing } = useAction();
  const name = dossier.passenger;

  if (dossier.homecoming) {
    const { leftover } = dossier.homecoming.receipt;
    const close = async () => {
      const accepted = await confirmAction({
        title: t('surprise.handover.confirmTitle', { name }),
        description: t('surprise.handover.confirmText', {
          amount: formatCents(leftover, currency),
          name,
        }),
        confirmLabel: t('surprise.handover.action'),
      });
      if (!accepted) return;
      await run(async () => {
        await request('POST', '/dossie/encerrar', {});
        await refreshSurprise();
      });
    };
    return (
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <HomecomingSections
          {...{ homecoming: dossier.homecoming, role: 'host', meId, passenger: name, currency }}
          flightNumber={dossier.number}
          onChanged={reload}
        />
        <Section
          title={t('surprise.handover.title')}
          hint={t('surprise.handover.hint', { name })}
          className="lg:col-span-2"
        >
          <Button disabled={closing} onClick={() => void close()} data-testid="handover-btn">
            {t('surprise.handover.action')}
          </Button>
        </Section>
      </div>
    );
  }

  if (dossier.reveal.done) {
    return (
      <Section
        title={t('surprise.revealing.done')}
        hint={t('surprise.revealing.doneHint', { name })}
      >
        {dossier.guesses && dossier.guesses.length > 0 && (
          <>
            <h3 className="font-serif text-lg font-semibold text-ink">
              {t('surprise.guesses.of', { name })}
            </h3>
            <GuessList guesses={dossier.guesses} />
          </>
        )}
      </Section>
    );
  }

  const ready = Boolean(dossier.destination && dossier.startDate);
  const revealNow = async () => {
    const accepted = await confirmAction({
      title: t('surprise.revealing.confirmTitle'),
      description: t('surprise.revealing.confirmText', { name, place: dossier.destination }),
      confirmLabel: t('surprise.revealing.now'),
    });
    if (!accepted) return;
    // O passageiro recebe o roteiro como está agora
    await sendLinkedTrip().catch(() => {});
    if (await change('POST', '/dossie/revelar', { mode: 'now' })) await refreshSurprise();
  };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Section title={t('surprise.revealing.title')} hint={t('surprise.revealing.hint', { name })}>
        <div className="flex flex-col items-center gap-4 rounded-xl bg-surface-muted px-5 py-8 text-center">
          <WaxSeal className="h-20 w-20" />
          <p className="text-sm text-ink-muted">
            {ready ? dossier.destination : t('surprise.revealing.notReady')}
          </p>
          <Button
            size="lg"
            disabled={!ready || busy}
            onClick={() => void revealNow()}
            data-testid="reveal-now"
          >
            {t('surprise.revealing.now')}
          </Button>
        </div>
      </Section>
      <Schedule {...{ dossier, change, busy, error, ready }} />
    </div>
  );
}

function Schedule({
  dossier,
  change,
  busy,
  error,
  ready,
}: Pick<DossierTabProps, 'dossier' | 'change' | 'busy' | 'error'> & { ready: boolean }) {
  const { t } = useTranslation();
  const { scheduled } = dossier.reveal;
  const [date, setDate] = useState(dossier.startDate ?? '');
  const [time, setTime] = useState('06:00');
  if (scheduled) {
    return (
      <Section
        title={t('surprise.revealing.scheduled')}
        hint={t('surprise.revealing.scheduledFor', {
          date: formatShortDate(scheduled.date),
          time: clock(scheduled.time),
          name: dossier.passenger,
        })}
      >
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void change('POST', '/dossie/revelar', { mode: 'cancel' })}
        >
          {t('surprise.revealing.cancel')}
        </Button>
      </Section>
    );
  }
  return (
    <Section title={t('surprise.revealing.schedule')} hint={t('surprise.revealing.scheduleHint')}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void change('POST', '/dossie/revelar', { mode: 'schedule', date, time }, true);
        }}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('surprise.clues.opensOn')}>
            <Input
              type="date"
              required
              value={date}
              min={dossier.today}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label={t('surprise.clues.opensAt')}>
            <Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="secondary" disabled={busy || !ready}>
          <Mail className="h-4 w-4" />
          {t('surprise.revealing.scheduleAction')}
        </Button>
      </form>
    </Section>
  );
}
