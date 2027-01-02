import { useTranslation } from 'react-i18next';
import type { DossierTabProps } from './DossierHome';
import { WishList } from './PassengerHome';
import { Section } from './visuals';

function CheckRow({
  label,
  checked,
  disabled,
  onChange,
  testId,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 shrink-0 accent-[var(--color-seagreen)]"
      />
      {label}
    </label>
  );
}

export function DossierPrepare({ dossier, change, busy }: DossierTabProps) {
  const { t } = useTranslation();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Section
        title={t('surprise.preferences.of', { name: dossier.passenger })}
        hint={t('surprise.guesses.waiting', { count: dossier.sealedGuesses })}
      >
        <WishList vetoes={dossier.vetoes} wishes={dossier.wishes} />
      </Section>
      <Section
        title={t('surprise.mission.title')}
        hint={t('surprise.mission.hostHint', { name: dossier.passenger })}
      >
        <div className="divide-y divide-line">
          {dossier.mission.map(({ key, done }) => (
            <CheckRow
              key={key}
              label={t(`surprise.mission.steps.${key}`)}
              checked={done}
              disabled={busy}
              testId={`mission-${key}`}
              onChange={(next) => void change('PUT', '/dossie/missao', { key, done: next })}
            />
          ))}
        </div>
      </Section>
      <Section
        title={t('surprise.antiSpoiler.title')}
        hint={t('surprise.antiSpoiler.hint')}
        className="lg:col-span-2"
      >
        <div className="grid gap-x-8 md:grid-cols-2">
          {dossier.antiSpoiler.map(({ key, done }) => (
            <CheckRow
              key={key}
              label={t(`surprise.antiSpoiler.steps.${key}`, { name: dossier.passenger })}
              checked={done}
              disabled={busy}
              onChange={(next) => void change('PUT', '/dossie/sem-spoiler', { key, done: next })}
            />
          ))}
          <CheckRow
            label={t('surprise.antiSpoiler.visa')}
            checked={dossier.visa === 'yes'}
            disabled={busy}
            onChange={(next) =>
              void change('PUT', '/dossie/sem-spoiler', { visa: next ? 'yes' : null })
            }
          />
        </div>
        {dossier.visa === 'yes' && (
          <p className="mt-3 rounded-xl bg-amber-soft p-4 text-sm text-ink">
            {t('surprise.antiSpoiler.visaWarning', { name: dossier.passenger })}
          </p>
        )}
      </Section>
    </div>
  );
}
