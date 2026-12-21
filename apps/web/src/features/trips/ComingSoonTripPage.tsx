import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/signature/EmptyState';
import { Button } from '@/components/ui/button';
import { db } from '@/db/database';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';

export function ComingSoonTripPage({ section }: { section: 'discover' | 'expenses' }) {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();
  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);

  return (
    <TripShellLayout tripId={tripId} tripTitle={trip?.title ?? 'Viagem'}>
      <div className="mx-auto w-full max-w-2xl p-6">
        <EmptyState
          title={`${t(`nav.${section}`)} — ${t('common.comingSoonPhase3')}`}
          description={t('common.comingSoonDesc')}
          illustration="compass"
          action={
            <Button asChild>
              <Link to={`/trips/${tripId}`}>{t('nav.itinerary')}</Link>
            </Button>
          }
        />
      </div>
    </TripShellLayout>
  );
}
