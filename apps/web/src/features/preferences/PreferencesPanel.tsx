import { Ban, Gem, Heart, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyPartyPreset,
  countActivePreferences,
  cycleThemePreference,
  DEFAULT_TRAVELER_PREFERENCES,
  PLACE_THEME_GROUPS,
  type PlaceTheme,
  type TravelerPreferences,
} from '@bordo/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Update = (
  change: (current: TravelerPreferences) => TravelerPreferences,
) => void | Promise<void>;

const PARTIES = ['solo', 'couple', 'seniors', 'familyKids'] as const;
const CHOICES = [
  { key: 'effort', options: ['any', 'easy', 'moderate'] },
  { key: 'duration', options: ['any', 'quick', 'half_day'] },
  { key: 'budget', options: ['any', 'free', 'low'] },
  { key: 'setting', options: ['any', 'indoor', 'outdoor'] },
] as const;
const TOGGLES = [
  'hideCarOnly',
  'accessibleOnly',
  'avoidCrowds',
  'inSeasonOnly',
  'unescoOnly',
] as const;

/** Botões de escolha única, com alvo de toque confortável no celular. */
function Segmented<T extends string>({
  value,
  options,
  labelFor,
  onChange,
  label,
  testId,
}: {
  value: T;
  options: readonly T[];
  labelFor: (option: T) => string;
  onChange: (option: T) => void;
  label: string;
  testId: string;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            data-testid={`${testId}-${option}`}
            className={cn(
              'min-h-9 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer',
              value === option
                ? 'border-seagreen bg-seagreen-soft text-seagreen font-semibold'
                : 'border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong',
            )}
          >
            {labelFor(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Filtros de quem viaja: com quem, o que quer ver, o que não quer e os limites práticos.
 * O mesmo painel (e o mesmo registro) serve ao Descobrir e ao Autoplanejar.
 */
export function PreferencesPanel({
  prefs,
  onUpdate,
  themeCounts,
}: {
  prefs: TravelerPreferences;
  onUpdate: Update;
  /** Quantos lugares há de cada tema com os outros filtros aplicados */
  themeCounts?: ReadonlyMap<PlaceTheme, number>;
}) {
  const { t } = useTranslation();
  const [showLimits, setShowLimits] = useState(false);
  const active = countActivePreferences(prefs);
  const limitCount =
    CHOICES.filter(({ key }) => prefs[key] !== 'any').length +
    TOGGLES.filter((key) => prefs[key]).length;

  return (
    <div className="space-y-4" data-testid="preferences-panel">
      <Segmented
        label={t('preferences.partyLabel')}
        value={prefs.party}
        options={PARTIES}
        labelFor={(party) => t(`preferences.party.${party}`)}
        onChange={(party) => void onUpdate((current) => applyPartyPreset(current, party))}
        testId="pref-party"
      />

      <Segmented
        label={t('preferences.popularityLabel')}
        value={prefs.popularity}
        options={['any', 'classics', 'hidden_gems']}
        labelFor={(option) => t(`preferences.popularity.${option}`)}
        onChange={(popularity) => void onUpdate((current) => ({ ...current, popularity }))}
        testId="pref-popularity"
      />
      {prefs.popularity === 'hidden_gems' && (
        <p className="-mt-2 text-xs text-ink-muted" data-testid="pref-gems-note">
          {t('preferences.gemsNote')}
        </p>
      )}

      <div className="space-y-2.5">
        <div>
          <p className="text-xs font-medium text-ink-muted">{t('preferences.themesLabel')}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3 w-3 fill-current text-seagreen" />
              {t('preferences.legendLike')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Ban className="h-3 w-3 text-danger" />
              {t('preferences.legendAvoid')}
            </span>
            <span>{t('preferences.legendNeutral')}</span>
          </p>
        </div>

        <div className="grid gap-x-5 gap-y-2.5 md:grid-cols-2">
          {PLACE_THEME_GROUPS.map((group) => (
            <div key={group.id} className="space-y-1">
              <p className="text-[11px] font-semibold text-ink">
                {t(`preferences.groups.${group.id}`)}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {group.themes.map((theme) => {
                  const state = prefs.liked.includes(theme)
                    ? 'liked'
                    : prefs.avoided.includes(theme)
                      ? 'avoided'
                      : 'neutral';
                  const count = themeCounts?.get(theme) ?? 0;
                  return (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => void onUpdate((c) => cycleThemePreference(c, theme))}
                      data-testid={`pref-theme-${theme}`}
                      data-state={state}
                      aria-label={`${t(`preferences.themes.${theme}`)}: ${t(`preferences.states.${state}`)}`}
                      className={cn(
                        'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer',
                        state === 'liked' && 'border-seagreen bg-seagreen text-white',
                        state === 'avoided' &&
                          'border-danger/50 bg-danger-soft text-danger line-through',
                        state === 'neutral' &&
                          'border-line bg-surface text-ink hover:border-line-strong',
                      )}
                    >
                      {state === 'liked' && <Heart className="h-3 w-3 fill-current" />}
                      {state === 'avoided' && <Ban className="h-3 w-3" />}
                      {t(`preferences.themes.${theme}`)}
                      {themeCounts && state !== 'avoided' && (
                        <span
                          className={cn(
                            'tabular-nums text-[10px]',
                            state === 'liked' ? 'text-white/85' : 'text-ink-muted',
                          )}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-expanded={showLimits}
          onClick={() => setShowLimits((v) => !v)}
          data-testid="pref-limits-toggle"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {t(showLimits ? 'preferences.hideLimits' : 'preferences.showLimits')}
          {limitCount > 0 && <Badge className="px-1.5 py-0 text-[10px]">{limitCount}</Badge>}
        </Button>
        {(active > 0 || prefs.party !== DEFAULT_TRAVELER_PREFERENCES.party) && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void onUpdate(() => DEFAULT_TRAVELER_PREFERENCES)}
            data-testid="pref-reset"
          >
            <X className="h-3.5 w-3.5" />
            {t('preferences.reset')}
          </Button>
        )}
      </div>

      {showLimits && (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            {CHOICES.map(({ key, options }) => (
              <Segmented<string>
                key={key}
                label={t(`preferences.${key}Label`)}
                value={prefs[key]}
                options={options}
                labelFor={(option) => t(`preferences.${key}.${option}`)}
                onChange={(option) =>
                  void onUpdate((c) => ({ ...c, [key]: option }) as TravelerPreferences)
                }
                testId={`pref-${key}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TOGGLES.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={prefs[key]}
                onClick={() => void onUpdate((c) => ({ ...c, [key]: !c[key] }))}
                data-testid={`pref-${key}`}
                className={cn(
                  'min-h-9 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer',
                  prefs[key]
                    ? 'border-seagreen bg-seagreen text-white'
                    : 'border-line bg-surface text-ink hover:border-line-strong',
                )}
              >
                {t(`preferences.${key}`)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Resumo em uma linha do que está filtrado, para o painel poder ficar fechado. */
export function PreferencesSummary({ prefs }: { prefs: TravelerPreferences }) {
  const { t } = useTranslation();
  const limits = [
    ...CHOICES.filter(({ key }) => prefs[key] !== 'any').map(({ key }) =>
      t(`preferences.${key}.${prefs[key]}`),
    ),
    ...TOGGLES.filter((key) => prefs[key]).map((key) => t(`preferences.${key}`)),
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="preferences-summary">
      <Badge>{t(`preferences.party.${prefs.party}`)}</Badge>
      {prefs.popularity !== 'any' && (
        <Badge variant="amber">
          {prefs.popularity === 'hidden_gems' && <Gem className="h-3 w-3" />}
          {t(`preferences.popularity.${prefs.popularity}`)}
        </Badge>
      )}
      {prefs.liked.map((theme) => (
        <Badge key={theme} variant="seagreen">
          <Heart className="h-3 w-3 fill-current" />
          {t(`preferences.themes.${theme}`)}
        </Badge>
      ))}
      {prefs.avoided.map((theme) => (
        <Badge key={theme} variant="danger">
          <Ban className="h-3 w-3" />
          {t(`preferences.themes.${theme}`)}
        </Badge>
      ))}
      {limits.map((label) => (
        <Badge key={label}>{label}</Badge>
      ))}
    </div>
  );
}
