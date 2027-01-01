import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@bordo/core';
import { confirmAction } from '@/components/feedback/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Dossier, TelegramKind } from './api';
import type { DossierTabProps } from './DossierHome';
import { PACKING_CONDITIONS, packingGroups } from './packingList';
import { preparePhoto } from './SecretPhoto';
import { TelegramBody } from './Telegrams';
import { clock, Section } from './visuals';

const STATUS_VARIANT = {
  scheduled: 'default',
  ready: 'amber',
  opened: 'seagreen',
  outside: 'danger',
} as const;

export function DossierClues(props: DossierTabProps) {
  const { dossier } = props;
  const { t } = useTranslation();
  if (!dossier.startDate || !dossier.clueWindowStart) {
    return <Section title={t('surprise.telegrams.title')} hint={t('surprise.clues.datesFirst')} />;
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <ScheduledTelegrams {...props} />
      <PackingEditor {...props} key={dossier.packing.releaseOn} />
    </div>
  );
}

function ScheduledTelegrams(props: DossierTabProps) {
  const { dossier, change, busy } = props;
  const { t } = useTranslation();
  const [writing, setWriting] = useState(false);
  const remove = async (id: string) => {
    const accepted = await confirmAction({
      title: t('surprise.clues.removeTitle'),
      description: t('surprise.clues.removeText'),
      confirmLabel: t('common.delete'),
    });
    if (accepted) await change('DELETE', `/dossie/telegramas/${id}`);
  };
  return (
    <Section
      title={t('surprise.telegrams.title')}
      hint={t('surprise.clues.window', { date: formatShortDate(dossier.clueWindowStart!) })}
      action={
        <Button size="sm" onClick={() => setWriting(true)} data-testid="telegram-new">
          <Plus className="h-4 w-4" />
          {t('surprise.clues.write')}
        </Button>
      }
    >
      {dossier.telegrams.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('surprise.clues.empty')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {dossier.telegrams.map((telegram) => (
            <li key={telegram.id} className="py-4 first:pt-0" data-testid="dossier-telegram">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm text-ink-muted">
                  {t(`surprise.telegrams.kinds.${telegram.kind}`)},{' '}
                  {formatShortDate(telegram.opensOn)} {clock(telegram.opensAt)}
                </p>
                <div className="flex items-center gap-1">
                  <Badge variant={STATUS_VARIANT[telegram.status]}>
                    {t(`surprise.clues.status.${telegram.status}`)}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    onClick={() => void remove(telegram.id)}
                    aria-label={t('common.delete')}
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted" />
                  </Button>
                </div>
              </div>
              <TelegramBody kind={telegram.kind} content={telegram.content} />
            </li>
          ))}
        </ul>
      )}
      <Dialog open={writing} onOpenChange={setWriting}>
        <DialogContent title={t('surprise.clues.write')}>
          <TelegramForm {...props} onDone={() => setWriting(false)} />
        </DialogContent>
      </Dialog>
    </Section>
  );
}

const KINDS: TelegramKind[] = ['weather', 'clothes', 'time', 'free'];

function TelegramForm({
  dossier,
  change,
  busy,
  error,
  onDone,
}: DossierTabProps & { onDone: () => void }) {
  const { t } = useTranslation();
  const earliest = [dossier.clueWindowStart!, dossier.today].sort().at(-1)!;
  const [draft, setDraft] = useState({
    ...{ kind: 'weather' as TelegramKind, text: '', min: '', max: '', link: '', photo: '' },
    ...{ opensOn: earliest > dossier.startDate! ? dossier.startDate! : earliest, opensAt: '08:00' },
  });
  const [photoFailed, setPhotoFailed] = useState(false);
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));
  const { kind } = draft;
  const submit = async () => {
    const body = {
      ...{ kind, text: draft.text, link: draft.link, photo: draft.photo || undefined },
      ...{ opensOn: draft.opensOn, opensAt: draft.opensAt },
      ...(kind === 'weather'
        ? { min: Number(draft.min || NaN), max: Number(draft.max || NaN) }
        : {}),
    };
    if (await change('POST', '/dossie/telegramas', body, true)) onDone();
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Field label={t('surprise.clues.kind')}>
        <Select
          value={kind}
          onChange={(e) => set({ kind: e.target.value as TelegramKind })}
          data-testid="telegram-kind"
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`surprise.telegrams.kinds.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      {kind === 'weather' && (
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('surprise.clues.min')}>
            <Input
              type="number"
              required
              min={-50}
              max={55}
              value={draft.min}
              onChange={(e) => set({ min: e.target.value })}
            />
          </Field>
          <Field label={t('surprise.clues.max')}>
            <Input
              type="number"
              required
              min={-50}
              max={55}
              value={draft.max}
              onChange={(e) => set({ max: e.target.value })}
            />
          </Field>
        </div>
      )}
      {kind === 'time' && (
        <p className="text-sm text-ink">
          {dossier.departureTime
            ? t('surprise.telegrams.leaveAt', { time: clock(dossier.departureTime) })
            : t('surprise.errors.semHoraDeSaida')}
        </p>
      )}
      <Field
        label={t(
          kind === 'free' || kind === 'clothes'
            ? 'surprise.clues.text'
            : 'surprise.clues.extraText',
        )}
      >
        <Textarea
          value={draft.text}
          maxLength={600}
          placeholder={t(`surprise.clues.examples.${kind}`)}
          onChange={(e) => set({ text: e.target.value })}
          data-testid="telegram-text"
        />
      </Field>
      {kind === 'free' && (
        <>
          <Field label={t('surprise.clues.link')}>
            <Input
              type="url"
              value={draft.link}
              maxLength={300}
              placeholder="https://"
              onChange={(e) => set({ link: e.target.value })}
            />
          </Field>
          {draft.photo ? (
            <div className="relative">
              <img
                src={draft.photo}
                alt={t('surprise.telegrams.photoAlt')}
                className="max-h-52 w-full rounded-xl object-cover"
              />
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="absolute right-2 top-2"
                aria-label={t('surprise.photos.remove')}
                onClick={() => set({ photo: '' })}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-sm text-ink-muted hover:bg-surface-muted has-focus-visible:outline-2">
              <ImagePlus className="h-5 w-5" />
              {t('surprise.clues.photo')}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setPhotoFailed(false);
                  void preparePhoto(file).then(
                    (photo) => set({ photo }),
                    () => setPhotoFailed(true),
                  );
                }}
              />
            </label>
          )}
          {photoFailed && (
            <p className="text-sm text-danger">{t('surprise.errors.fotoInvalida')}</p>
          )}
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('surprise.clues.opensOn')}>
          <Input
            type="date"
            required
            value={draft.opensOn}
            min={dossier.clueWindowStart!}
            max={dossier.startDate!}
            onChange={(e) => set({ opensOn: e.target.value })}
            data-testid="telegram-date"
          />
        </Field>
        <Field label={t('surprise.clues.opensAt')}>
          <Input
            type="time"
            required
            value={draft.opensAt}
            onChange={(e) => set({ opensAt: e.target.value })}
            data-testid="telegram-time"
          />
        </Field>
      </div>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy} data-testid="telegram-save">
        {t('surprise.clues.seal')}
      </Button>
    </form>
  );
}

const packingDraft = ({ packing }: Dossier) => ({
  conditions: packing.conditions,
  extras: packing.extras.join('\n'),
  releaseOn: packing.releaseOn ?? '',
});

function PackingEditor({ dossier, change, busy, error }: DossierTabProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => packingDraft(dossier));
  const extras = draft.extras
    .split('\n')
    .map((e) => e.trim())
    .filter(Boolean);
  const total = packingGroups(t, { conditions: draft.conditions, extras }).reduce(
    (n, g) => n + g.items.length,
    0,
  );
  const save = (releaseNow: boolean) =>
    change(
      'PUT',
      '/dossie/mala',
      { conditions: draft.conditions, extras, releaseOn: draft.releaseOn, releaseNow },
      true,
    );
  const toggle = (key: string) =>
    setDraft((d) => ({
      ...d,
      conditions: d.conditions.includes(key)
        ? d.conditions.filter((c) => c !== key)
        : [...d.conditions, key],
    }));
  const { packing } = dossier;
  return (
    <Section
      title={t('surprise.packing.editorTitle', { name: dossier.passenger })}
      hint={
        packing.released
          ? t('surprise.packing.progress', { done: packing.checked.length, total })
          : t('surprise.packing.editorHint')
      }
      testId="packing-editor"
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <div className="flex flex-wrap gap-2">
          {PACKING_CONDITIONS.map((key) => {
            const on = draft.conditions.includes(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(key)}
                className={cn(
                  'min-h-10 rounded-full border px-4 text-sm cursor-pointer',
                  on
                    ? 'border-seagreen bg-seagreen-soft font-medium text-seagreen-ink'
                    : 'border-line text-ink hover:bg-surface-muted',
                )}
              >
                {t(`surprise.packing.conditions.${key}`)}
              </button>
            );
          })}
        </div>
        <Field label={t('surprise.packing.extras')}>
          <Textarea
            value={draft.extras}
            placeholder={t('surprise.packing.extrasPlaceholder')}
            onChange={(e) => setDraft({ ...draft, extras: e.target.value })}
          />
        </Field>
        <Field label={t('surprise.packing.releaseOn')} error={error}>
          <Input
            type="date"
            value={draft.releaseOn}
            min={dossier.clueWindowStart!}
            max={dossier.startDate!}
            onChange={(e) => setDraft({ ...draft, releaseOn: e.target.value })}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>
            {t('common.save')}
          </Button>
          {!packing.released && dossier.today >= dossier.clueWindowStart! && (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void save(true)}
              data-testid="packing-release"
            >
              {t('surprise.packing.releaseNow')}
            </Button>
          )}
        </div>
      </form>
    </Section>
  );
}
