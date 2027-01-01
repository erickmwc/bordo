import { ArrowDownToLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { Cover, GuideCity } from './covers';
import { CoverImage } from './CoverImage';

/** Cartão de país: a foto é o botão, e só o nome e uma linha ficam escritos. */
export function CountryCard({
  code,
  name,
  cover,
  detail,
  needsDownload = false,
  large = false,
  onOpen,
  testId,
}: {
  code: string;
  name: string;
  cover: Cover | null;
  detail: string;
  /** Guia que ainda não está no aparelho */
  needsDownload?: boolean;
  /** Os países da viagem, com a legenda por cima da foto */
  large?: boolean;
  onOpen: (code: string) => void;
  testId?: string;
}) {
  const { t } = useTranslation();

  if (large) {
    return (
      <button
        type="button"
        onClick={() => onOpen(code)}
        data-testid={testId}
        className="group relative aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-2xl text-left sm:aspect-[4/3]"
      >
        <CoverImage
          url={cover?.url}
          name={name}
          eager
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
        <span className="absolute inset-x-0 bottom-0 flex flex-col p-4 text-white">
          <span className="font-serif text-2xl font-semibold leading-tight">{name}</span>
          <span className="mt-1 line-clamp-2 text-sm text-white/90">{detail}</span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(code)}
      data-testid={testId}
      className="group flex w-full cursor-pointer flex-col text-left"
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-surface-muted">
        <CoverImage
          url={cover?.url}
          name={name}
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
        {needsDownload && (
          <span
            title={t('discover.home.needsDownload')}
            className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface/95 text-ink shadow-[var(--shadow-paper-sm)]"
          >
            <ArrowDownToLine className="h-4 w-4" />
            <span className="sr-only">{t('discover.home.needsDownload')}</span>
          </span>
        )}
      </span>
      <span className="mt-2.5 font-serif text-lg font-semibold leading-tight text-ink">{name}</span>
      <span className="mt-0.5 text-sm text-ink-muted">{detail}</span>
    </button>
  );
}

export function CityCard({
  city,
  onOpen,
  className,
}: {
  city: GuideCity;
  onOpen: (city: GuideCity) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => onOpen(city)}
      data-testid={`discover-city-${city.name}`}
      className={cn('group flex cursor-pointer flex-col text-left', className)}
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-surface-muted">
        <CoverImage
          url={city.cover?.url}
          name={city.name}
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </span>
      <span className="mt-2 text-base font-semibold leading-tight text-ink">{city.name}</span>
      <span className="mt-0.5 text-sm text-ink-muted">
        {t('discover.placesCount', { count: city.count })}
      </span>
    </button>
  );
}
