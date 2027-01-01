import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Link2Off, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { formatShortDate, formatWeekdayShort, newId } from '@bordo/core';
import { confirmAction } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { db, getCurrentActorId } from '@/db/database';
import { commitOperations } from '@/db/mutations';
import { cn } from '@/lib/utils';
import { request, type Dossier, type ItineraryMode } from './api';
import type { DossierTabProps } from './DossierHome';
import { readSeal } from './localState';
import { linkTrip, unlinkTrip } from './surpriseStore';
import { useAction } from './useAction';
import { Section } from './visuals';

const draftOf = (d: Dossier) => ({
  ...{
    destination: d.destination,
    code: d.code,
    startDate: d.startDate ?? '',
    endDate: d.endDate ?? '',
  },
  ...{ departureTime: d.departureTime ?? '', notes: d.notes },
});

export function DossierTrip(props: DossierTabProps) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <TripForm {...props} />
      <LinkedTrip {...props} />
    </div>
  );
}

function TripForm({ dossier, change, busy, error }: DossierTabProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => draftOf(dossier));
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSaved(false);
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(dossier));
  return (
    <Section title={t('surprise.dossier.form.title')}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void change('PUT', '/dossie', draft, true).then(setSaved);
        }}
      >
        <div className="grid grid-cols-[1fr_7rem] gap-4">
          <Field label={t('surprise.dossier.form.destination')}>
            <Input
              value={draft.destination}
              maxLength={80}
              onChange={(e) => set({ destination: e.target.value })}
              data-testid="dossier-destination"
            />
          </Field>
          <Field label={t('surprise.dossier.form.code')}>
            <Input
              value={draft.code}
              maxLength={3}
              placeholder={dossier.reveal.code}
              className="uppercase"
              onChange={(e) => set({ code: e.target.value })}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('surprise.dossier.form.start')}>
            <Input
              type="date"
              value={draft.startDate}
              onChange={(e) => set({ startDate: e.target.value })}
              data-testid="dossier-start"
            />
          </Field>
          <Field label={t('surprise.dossier.form.end')}>
            <Input
              type="date"
              value={draft.endDate}
              min={draft.startDate}
              onChange={(e) => set({ endDate: e.target.value })}
              data-testid="dossier-end"
            />
          </Field>
          <Field label={t('surprise.dossier.form.leaveHome')}>
            <Input
              type="time"
              value={draft.departureTime}
              onChange={(e) => set({ departureTime: e.target.value })}
              data-testid="dossier-departure"
            />
          </Field>
        </div>
        <Field label={t('surprise.dossier.form.notes')}>
          <Textarea
            value={draft.notes}
            maxLength={4000}
            placeholder={t('surprise.dossier.form.notesPlaceholder')}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </Field>
        <p className="text-xs text-ink-muted">
          {t('surprise.dossier.form.visible', { name: dossier.passenger })}
        </p>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy || !dirty} data-testid="dossier-save">
          {t(saved && !dirty ? 'surprise.dossier.form.saved' : 'common.save')}
        </Button>
      </form>
    </Section>
  );
}

/** Liga a surpresa a uma viagem do Bordo: o roteiro é montado lá, com tudo que o app já faz. */
function LinkedTrip({ dossier, reload }: DossierTabProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const seal = useLiveQuery(readSeal);
  const trips =
    useLiveQuery(() => db.trips.filter((tr) => !tr.deletedAt && !tr.isDemo).sortBy('startDate')) ??
    [];
  const [mode, setMode] = useState<ItineraryMode>(dossier.itinerary?.mode ?? 'all');
  useEffect(() => setMode(dossier.itinerary?.mode ?? 'all'), [dossier.itinerary?.mode]);

  const linked = trips.find((tr) => tr.id === seal?.tripId);
  const link = (tripId: string, nextMode: ItineraryMode) =>
    run(async () => {
      await linkTrip(tripId, nextMode);
      await reload();
    });

  const createTrip = () =>
    void run(async () => {
      const id = newId();
      const { startDate, endDate } = dossier;
      if (!startDate || !endDate) return;
      await commitOperations([
        {
          kind: 'create',
          table: 'trips',
          data: {
            ...{ id, startDate, endDate, title: dossier.destination || t('surprise.sealed.title') },
            ...{ coverImage: null, baseCurrency: 'BRL', isDemo: false },
            colorSeed: Math.floor(Math.random() * 10),
            ownerId: await getCurrentActorId(),
          },
        },
      ]);
      await linkTrip(id, mode);
      navigate(`/trips/${id}`);
    });

  const unlink = async () => {
    const accepted = await confirmAction({
      title: t('surprise.linked.unlinkTitle'),
      description: t('surprise.linked.unlinkText'),
      confirmLabel: t('surprise.linked.unlink'),
    });
    if (!accepted) return;
    await run(async () => {
      await unlinkTrip();
      await reload();
    });
  };

  const modes = (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-medium text-ink-muted">
        {t('surprise.linked.modeLabel', { name: dossier.passenger })}
      </legend>
      {(['all', 'daily'] as const).map((value) => (
        <label
          key={value}
          className={cn(
            'flex cursor-pointer gap-3 rounded-xl border p-3 text-sm',
            mode === value
              ? 'border-terracotta bg-terracotta/10'
              : 'border-line hover:bg-surface-muted',
          )}
        >
          <input
            type="radio"
            name="itinerary-mode"
            className="mt-0.5 h-4 w-4 accent-[var(--color-terracotta)]"
            checked={mode === value}
            disabled={busy}
            data-testid={`itinerary-${value}`}
            onChange={() => {
              setMode(value);
              if (linked) void link(linked.id, value);
            }}
          />
          <span>
            <span className="block font-medium text-ink">
              {t(`surprise.linked.modes.${value}.title`)}
            </span>
            <span className="text-ink-muted">{t(`surprise.linked.modes.${value}.text`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );

  if (!linked) {
    // Mandado por outro aparelho, ou a viagem foi excluída daqui: dá para ligar outra no lugar
    return (
      <Section
        title={t('surprise.linked.title')}
        hint={t(dossier.itinerary ? 'surprise.linked.elsewhere' : 'surprise.linked.hint')}
      >
        <div className="space-y-5">
          {modes}
          <div className="flex flex-wrap items-end gap-3">
            <Button
              onClick={createTrip}
              disabled={busy || !dossier.startDate}
              data-testid="linked-create"
            >
              <Plus className="h-4 w-4" />
              {t('surprise.linked.create')}
            </Button>
            {trips.length > 0 && (
              <Select
                aria-label={t('surprise.linked.choose')}
                value=""
                disabled={busy}
                className="w-auto min-w-52 flex-1"
                data-testid="linked-choose"
                onChange={(e) => void link(e.target.value, mode)}
              >
                <option value="">{t('surprise.linked.choose')}</option>
                {trips.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.title}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {!dossier.startDate && (
            <p className="text-sm text-ink-muted">{t('surprise.linked.datesFirst')}</p>
          )}
        </div>
      </Section>
    );
  }

  const datesDiffer = linked.startDate !== dossier.startDate || linked.endDate !== dossier.endDate;
  return (
    <Section
      title={t('surprise.linked.title')}
      hint={t(seal?.sealed ? 'surprise.linked.sealedHint' : 'surprise.linked.openHint')}
      testId="linked-trip"
    >
      <div className="space-y-5">
        <Link
          to={`/trips/${linked.id}`}
          data-testid="linked-open"
          className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-elevated p-4 hover:bg-surface-muted"
        >
          <span className="min-w-0">
            <span className="block truncate font-serif text-lg font-semibold text-ink">
              {linked.title}
            </span>
            <span className="text-sm text-ink-muted">
              {formatShortDate(linked.startDate)} — {formatShortDate(linked.endDate)}
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-terracotta" />
        </Link>
        {datesDiffer && <p className="text-sm text-danger">{t('surprise.linked.datesDiffer')}</p>}
        {modes}
        {dossier.itinerary?.mode === 'daily' && <Hints dossier={dossier} reload={reload} />}
        {!dossier.reveal.done && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void unlink()}>
            <Link2Off className="h-4 w-4" />
            {t('surprise.linked.unlink')}
          </Button>
        )}
      </div>
    </Section>
  );
}

/** Um aviso por dia, que aparece na véspera: "leve roupa de banho". */
function Hints({ dossier, reload }: Pick<DossierTabProps, 'dossier' | 'reload'>) {
  const { t } = useTranslation();
  const { run } = useAction();
  const save = (date: string, text: string) => {
    if (text === (dossier.hints[date] ?? '')) return;
    void run(async () => {
      await request('PUT', '/dossie/avisos', { date, text });
      await reload();
    });
  };
  return (
    <div>
      <p className="text-sm font-medium text-ink">{t('surprise.linked.hints')}</p>
      <p className="text-xs text-ink-muted">{t('surprise.linked.hintsText')}</p>
      <ul className="mt-2 space-y-2">
        {dossier.itinerary?.days.map((date) => (
          <li key={date} className="flex items-center gap-3">
            <span className="w-26 shrink-0 whitespace-nowrap text-sm tabular-nums text-ink-muted">
              {formatWeekdayShort(date)}, {formatShortDate(date)}
            </span>
            <Input
              defaultValue={dossier.hints[date] ?? ''}
              maxLength={300}
              placeholder={t('surprise.linked.hintPlaceholder')}
              aria-label={t('surprise.linked.hintFor', { date: formatShortDate(date) })}
              onBlur={(e) => save(date, e.target.value.trim())}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
