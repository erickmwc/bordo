import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Cover } from './covers';
import { CoverImage } from './CoverImage';

export interface Crumb {
  label: string;
  onClick: () => void;
  testId?: string;
}

/** Abertura de país e de cidade: caminho de volta, foto e nome. */
export function DestinationHero({
  title,
  subtitle,
  cover,
  crumbs,
  aside,
}: {
  title: string;
  subtitle: string | null;
  cover: Cover | null;
  crumbs: Crumb[];
  aside?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header>
      <nav aria-label={t('discover.breadcrumb')} className="mb-2">
        <ol className="flex flex-wrap items-center text-sm">
          {crumbs.map((crumb) => (
            <li key={crumb.label} className="flex items-center">
              <button
                type="button"
                onClick={crumb.onClick}
                data-testid={crumb.testId}
                className="inline-flex min-h-11 cursor-pointer items-center font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
              >
                {crumb.label}
              </button>
              <ChevronRight aria-hidden="true" className="mx-1 h-4 w-4 text-ink-muted/70" />
            </li>
          ))}
          <li aria-current="page" className="font-medium text-ink">
            {title}
          </li>
        </ol>
      </nav>

      <div className="relative -mx-4 h-64 overflow-hidden sm:mx-0 sm:h-80 sm:rounded-3xl">
        <CoverImage url={cover?.url} name={title} eager />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 p-4 text-white sm:p-7">
          <div className="min-w-0">
            <h2 className="font-serif text-4xl font-semibold leading-none sm:text-6xl">{title}</h2>
            {subtitle && <p className="mt-2 text-sm text-white/90 sm:text-base">{subtitle}</p>}
          </div>
          {aside}
        </div>
      </div>
      {cover && (cover.author || cover.license) && (
        <p className="mt-1.5 truncate text-xs text-ink-muted">
          {cover.place}.{' '}
          {t('discover.attribution.photoCredit', {
            author: cover.author ?? t('discover.attribution.unknownAuthor'),
            license: cover.license ?? '',
          })}
        </p>
      )}
    </header>
  );
}
