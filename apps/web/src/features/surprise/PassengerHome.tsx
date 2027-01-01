import { ArrowRight, Check, Heart, Mail, ThumbsDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatShortDate, formatWeekdayShort } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { request, type Guess, type PassengerView, type Reveal } from './api';
import { BoardingPass } from './BoardingPass';
import { HomecomingSections } from './Homecoming';
import { PackingCard } from './PackingCard';
import { RevealSequence } from './RevealSequence';
import { refreshSurprise } from './surpriseStore';
import { Telegrams } from './Telegrams';
import { useAction } from './useAction';
import { useImportedTripId } from './useTripSeal';
import { InkStamp, Section, tiltOf, WaxSeal } from './visuals';

/**
 * Tela de quem vai ser surpreendido. `mirror` é o "Ver como" do anfitrião: a mesma tela, montada
 * com a mesma resposta do serviço, sem poder mexer em nada.
 */
export function PassengerHome({
  view,
  roundId,
  meId,
  currency,
  mirror = false,
}: {
  view: PassengerView;
  roundId: string;
  meId: string;
  currency: string;
  mirror?: boolean;
}) {
  const { t } = useTranslation();
  const { reveal, datesStamp } = view;
  const [replaying, setReplaying] = useState(false);
  const revealing = !mirror && reveal !== null && (!reveal.seen || replaying);

  // O carimbo da data cai uma vez só
  const freshDates = !mirror && datesStamp?.fresh ? datesStamp.key : null;
  useEffect(() => {
    if (freshDates) void request('POST', '/visto', { key: freshDates }).catch(() => {});
  }, [freshDates]);

  const finishReveal = async () => {
    setReplaying(false);
    if (!reveal || reveal.seen) return;
    await request('POST', '/visto', { key: reveal.key }).catch(() => {});
    await refreshSurprise();
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {revealing && (
        <RevealSequence view={view} reveal={reveal} onDone={() => void finishReveal()} />
      )}
      <div className="space-y-4 lg:sticky lg:top-20">
        <BoardingPass view={view} mirror={mirror} />
        {reveal && !mirror && (
          <Button variant="secondary" className="w-full" onClick={() => setReplaying(true)}>
            {t('surprise.reveal.again')}
          </Button>
        )}
      </div>

      <div className="space-y-6">
        {view.homecoming && (
          <HomecomingSections
            homecoming={view.homecoming}
            role={mirror ? 'mirror' : 'passenger'}
            meId={meId}
            passenger={view.passenger}
            currency={currency}
            flightNumber={view.number}
          />
        )}
        {reveal && <TripCard reveal={reveal} roundId={roundId} host={view.host} mirror={mirror} />}
        {view.telegrams.length > 0 && !view.homecoming && (
          <Telegrams telegrams={view.telegrams} mirror={mirror} />
        )}
        {view.packing && !view.homecoming && <PackingCard packing={view.packing} mirror={mirror} />}
        {reveal ? (
          reveal.guesses.length > 0 && (
            <Section title={t('surprise.guesses.opened')}>
              <GuessList guesses={reveal.guesses} />
            </Section>
          )
        ) : (
          <>
            <Section
              title={t('surprise.mission.title')}
              hint={t('surprise.mission.hint', { name: view.host })}
            >
              <Mission mission={view.mission} />
            </Section>
            <Preferences view={view} mirror={mirror} />
            <SealedGuesses count={view.sealedGuesses} host={view.host} mirror={mirror} />
          </>
        )}
      </div>
    </div>
  );
}

function Mission({ mission }: { mission: PassengerView['mission'] }) {
  const { t } = useTranslation();
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {mission.map((step) => (
        <li
          key={step.key}
          className={cn(
            'flex min-h-24 items-center justify-center rounded-xl border p-3 text-center text-sm',
            step.done
              ? 'border-line bg-surface-elevated'
              : 'border-dashed border-line-strong text-ink-muted',
          )}
        >
          {step.done ? (
            <InkStamp
              ink="seagreen"
              tilt={tiltOf(step.key, 9)}
              className="!whitespace-normal text-center"
            >
              {t(`surprise.mission.steps.${step.key}`)}
            </InkStamp>
          ) : (
            t(`surprise.mission.steps.${step.key}`)
          )}
        </li>
      ))}
    </ol>
  );
}

export function WishList({ vetoes, wishes }: { vetoes: string[]; wishes: string[] }) {
  const { t } = useTranslation();
  const columns = [
    { key: 'vetoes', list: vetoes, icon: <ThumbsDown className="h-4 w-4 text-danger" /> },
    { key: 'wishes', list: wishes, icon: <Heart className="h-4 w-4 text-seagreen" /> },
  ];
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {columns.map(({ key, list, icon }) => (
        <div key={key}>
          <h3 className="flex items-center gap-2 font-sans text-sm font-semibold text-ink">
            {icon}
            {t(`surprise.preferences.${key}`)}
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm text-ink">
            {list.filter(Boolean).map((item) => (
              <li key={item}>{item}</li>
            ))}
            {!list.some(Boolean) && (
              <li className="text-ink-muted">{t('surprise.preferences.none')}</li>
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Preferences({ view, mirror }: { view: PassengerView; mirror: boolean }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const filled = [...view.vetoes, ...view.wishes].some(Boolean);
  return (
    <Section
      title={t('surprise.preferences.title')}
      hint={t(filled ? 'surprise.preferences.filledHint' : 'surprise.preferences.emptyHint', {
        name: view.host,
      })}
      action={
        !mirror && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setEditing(true)}
            data-testid="surprise-edit-wishes"
          >
            {t(filled ? 'common.edit' : 'surprise.preferences.fill')}
          </Button>
        )
      }
    >
      {filled && <WishList vetoes={view.vetoes} wishes={view.wishes} />}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent title={t('surprise.preferences.title')}>
          <PreferencesForm view={view} onDone={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
    </Section>
  );
}

function PreferencesForm({ view, onDone }: { view: PassengerView; onDone: () => void }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [values, setValues] = useState({ vetoes: view.vetoes, wishes: view.wishes });
  const save = async () => {
    const saved = await run(
      async () => {
        await request('PUT', '/vetos', values);
        await refreshSurprise();
      },
      { inline: true },
    );
    if (saved) onDone();
  };
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {(['vetoes', 'wishes'] as const).map((kind) => (
        <fieldset key={kind} className="space-y-2">
          <legend className="text-sm font-semibold text-ink">
            {t(`surprise.preferences.${kind}`)}
          </legend>
          {values[kind].map((value, i) => (
            <Input
              key={i}
              value={value}
              maxLength={80}
              aria-label={`${t(`surprise.preferences.${kind}`)} ${i + 1}`}
              placeholder={t(`surprise.preferences.examples.${kind}${i + 1}`)}
              onChange={(e) =>
                setValues({
                  ...values,
                  [kind]: values[kind].map((v, j) => (j === i ? e.target.value : v)),
                })
              }
            />
          ))}
        </fieldset>
      ))}
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full" data-testid="surprise-save-wishes">
        {t('common.save')}
      </Button>
    </form>
  );
}

function SealedGuesses({ count, host, mirror }: { count: number; host: string; mirror: boolean }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [guess, setGuess] = useState('');
  const [posted, setPosted] = useState(0);

  const seal = async () => {
    const sealed = await run(
      async () => {
        await request('POST', '/palpites', { text: guess });
        await refreshSurprise();
      },
      { inline: true },
    );
    if (!sealed) return;
    setOpen(false);
    setGuess('');
    setPosted((n) => n + 1);
  };

  return (
    <Section title={t('surprise.guesses.title')} hint={t('surprise.guesses.hint', { name: host })}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex items-center gap-3">
          <Mail className="h-9 w-9 text-terracotta" aria-hidden="true" />
          <p className="text-sm text-ink" data-testid="sealed-guesses">
            <strong className="mr-1.5 font-serif text-2xl">{count}</strong>
            {t('surprise.guesses.sealed', { count })}
          </p>
          {posted > 0 && (
            <span
              key={posted}
              aria-hidden="true"
              className="surprise-posted surprise-envelope pointer-events-none absolute -top-20 left-0 flex h-16 w-24 items-center justify-center motion-reduce:hidden"
            >
              <WaxSeal text="?" className="h-8 w-8" />
            </span>
          )}
        </div>
        {!mirror && (
          <Button onClick={() => setOpen(true)} data-testid="surprise-new-guess">
            {t('surprise.guesses.add')}
          </Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={t('surprise.guesses.add')}
          description={t('surprise.guesses.formHint')}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (guess.trim()) void seal();
            }}
          >
            <Field label={t('surprise.guesses.label')} error={error}>
              <Input
                autoFocus
                value={guess}
                maxLength={120}
                placeholder={t('surprise.guesses.placeholder')}
                onChange={(e) => setGuess(e.target.value)}
                data-testid="surprise-guess-input"
              />
            </Field>
            <Button
              type="submit"
              className="w-full"
              disabled={busy || !guess.trim()}
              data-testid="surprise-seal-guess"
            >
              {t('surprise.guesses.seal')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

export function GuessList({ guesses }: { guesses: Guess[] }) {
  const { t } = useTranslation();
  return (
    <ul className="divide-y divide-line">
      {guesses.map((guess, i) => (
        <li key={i} className="flex items-center justify-between gap-4 py-3 text-sm text-ink">
          <span>“{guess.text}”</span>
          <InkStamp ink={guess.right ? 'seagreen' : 'terracotta'} tilt={tiltOf(guess.text, 6)}>
            {t(guess.right ? 'surprise.guesses.right' : 'surprise.guesses.wrong')}
          </InkStamp>
        </li>
      ))}
    </ul>
  );
}

/** Depois da revelação: a viagem no Bordo e, no modo dia a dia, os dias que ainda são surpresa. */
function TripCard({
  reveal,
  roundId,
  host,
  mirror,
}: {
  reveal: Reveal;
  roundId: string;
  host: string;
  mirror: boolean;
}) {
  const { t } = useTranslation();
  const tripId = useImportedTripId(roundId);
  if (!reveal.hasItinerary) {
    return (
      <Section
        title={reveal.destination}
        hint={t('surprise.trip.noItinerary', { name: host })}
        testId="surprise-trip"
      />
    );
  }
  return (
    <Section
      title={t('surprise.trip.title', { place: reveal.destination })}
      hint={t(reveal.days ? 'surprise.trip.dailyHint' : 'surprise.trip.allHint', { name: host })}
      testId="surprise-trip"
      action={
        !mirror &&
        tripId && (
          <Button asChild size="sm">
            <Link to={`/trips/${tripId}`} data-testid="surprise-open-trip">
              {t('surprise.trip.open')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        )
      }
    >
      {reveal.days && (
        <ol className="divide-y divide-line">
          {reveal.days.map((day) => (
            <li key={day.date} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span className="shrink-0 whitespace-nowrap font-medium tabular-nums text-ink">
                {formatWeekdayShort(day.date)}, {formatShortDate(day.date)}
              </span>
              <span className="min-w-0 flex-1 text-ink-muted">
                {day.hint || (!day.released && t('surprise.trip.daySealed'))}
              </span>
              {day.released ? (
                <Check className="h-5 w-5 text-seagreen" aria-label={t('surprise.trip.dayOpen')} />
              ) : (
                <WaxSeal className="h-7 w-7" />
              )}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
