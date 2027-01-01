import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlaceScoreResult } from '@bordo/core';
import { Button } from '@/components/ui/button';
import type { RecommendationPlace } from './catalog';
import { CoverImage } from './CoverImage';
import type { PlaceActions } from './PlaceCard';
import { placeFacts } from './placeFormat';

/** Cartão sobre o mapa: rodapé no celular, canto no computador. */
export function MapPreview({
  coverUrl,
  name,
  detail,
  children,
  onClose,
  testId,
}: {
  coverUrl: string | null | undefined;
  name: string;
  detail: string;
  children: ReactNode;
  onClose: () => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      data-testid={testId}
      className="absolute inset-x-3 bottom-3 z-10 flex gap-3 rounded-2xl bg-surface p-3 text-ink shadow-[var(--shadow-paper-lg)] sm:left-4 sm:right-auto sm:bottom-4 sm:w-[26rem]"
    >
      <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl">
        <CoverImage url={coverUrl} name={name} eager />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="line-clamp-2 pr-9 font-serif text-lg font-semibold leading-tight">{name}</p>
        <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{detail}</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-2">{children}</div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common.close')}
        className="absolute right-1 top-1 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:text-ink"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

export function PlacePreview({
  place,
  score,
  actions,
  onClose,
}: {
  place: RecommendationPlace;
  score: PlaceScoreResult;
  actions: PlaceActions;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <MapPreview
      coverUrl={place.photoUrl}
      name={place.name}
      detail={placeFacts(place, t, { showCity: true })}
      onClose={onClose}
      testId="map-place-preview"
    >
      <Button
        type="button"
        size="sm"
        onClick={() => actions.onOpen(place, score)}
        data-testid="map-place-open"
      >
        {t('discover.map.openPlace')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={actions.saving}
        onClick={() => actions.onAddToItinerary(place)}
      >
        {t('discover.map.addPlace')}
      </Button>
    </MapPreview>
  );
}
