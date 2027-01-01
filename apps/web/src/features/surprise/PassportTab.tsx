import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { formatCents } from './amounts';
import type { PassportPage } from './api';
import { ReportView } from './Homecoming';
import { LoadState } from './LoadState';
import { GuessList } from './PassengerHome';
import { SecretPhoto } from './SecretPhoto';
import { useLoad } from './useLoad';
import { flightOf, PassportStamp, Section, tiltOf } from './visuals';

/** Passaporte do casal: uma página por viagem surpresa que já voltou. */
export function PassportTab({ currency }: { currency: string }) {
  const { t } = useTranslation();
  const { data, error, reload } = useLoad<{ names: string[]; pages: PassportPage[] }>(
    '/passaporte',
  );
  if (!data) return <LoadState error={error} onRetry={reload} />;
  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-[#1f3a5f] px-6 py-8 text-center text-[#ecd9a6] shadow-[var(--shadow-paper-md)]">
        <h2 className="font-serif text-2xl font-semibold text-[#ecd9a6]">
          {t('surprise.passport.title')}
        </h2>
        <p className="mt-1">{data.names.join(' & ')}</p>
      </header>
      {data.pages.length === 0 ? (
        <EmptyState
          title={t('surprise.passport.empty')}
          description={t('surprise.passport.emptyHint')}
          illustration="tickets"
        />
      ) : (
        [...data.pages].reverse().map((page) => (
          <Section
            key={page.number}
            title={page.destination}
            hint={`${flightOf(page.number)} · ${formatShortDate(page.start)} ${page.start.slice(0, 4)} — ${formatShortDate(page.end)} ${page.end.slice(0, 4)}`}
            testId="passport-page"
          >
            <div className="grid gap-6 md:grid-cols-[11rem_minmax(0,1fr)]">
              <div className="space-y-3 text-center text-sm text-ink-muted">
                <PassportStamp stamp={page.stamp} className="mx-auto h-44 w-44" />
                <p>{t('surprise.passport.plannedBy', { name: page.host })}</p>
                <p>
                  {t('surprise.passport.leftover', {
                    amount: formatCents(page.leftover, currency),
                  })}
                </p>
              </div>
              <div className="min-w-0 space-y-6">
                {page.photos.length > 0 && (
                  <div className="grid grid-cols-3 gap-3">
                    {page.photos.map((photo) => (
                      <figure
                        key={photo.id}
                        className="bg-white p-1.5 pb-4 shadow-[var(--shadow-paper-sm)]"
                        style={{ transform: `rotate(${tiltOf(photo.id, 2.5)}deg)` }}
                      >
                        <SecretPhoto
                          id={photo.id}
                          alt={t('surprise.photos.alt')}
                          className="aspect-square w-full object-cover"
                        />
                      </figure>
                    ))}
                  </div>
                )}
                {page.report && (
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      {t('surprise.report.of', { name: page.passenger })}
                    </h3>
                    <ReportView report={page.report} />
                  </div>
                )}
                {page.guesses.length > 0 && (
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      {t('surprise.guesses.of', { name: page.passenger })}
                    </h3>
                    <GuessList guesses={page.guesses} />
                  </div>
                )}
              </div>
            </div>
          </Section>
        ))
      )}
    </div>
  );
}
