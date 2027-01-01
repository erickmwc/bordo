import { useTranslation } from 'react-i18next';
import { Outlet, useParams } from 'react-router';
import { PageContainer } from '@/components/layout/AppShell';
import { Skeleton } from '@/components/ui/skeleton';
import { useSurpriseStore } from './surpriseStore';
import { UnlockForm } from './UnlockForm';
import { useSealedTripId } from './useTripSeal';

/** A viagem ligada a uma surpresa só abre com o PIN, em qualquer uma das telas dela. */
export function SealedTripGate() {
  const { t } = useTranslation();
  const { tripId } = useParams();
  const sealedTripId = useSealedTripId();
  const { unlocked } = useSurpriseStore();
  if (sealedTripId === undefined) {
    return (
      <PageContainer>
        <Skeleton className="h-96" />
      </PageContainer>
    );
  }
  if (sealedTripId === tripId && !unlocked) {
    return (
      <PageContainer>
        <UnlockForm title={t('surprise.sealed.title')} hint={t('surprise.sealed.hint')} />
      </PageContainer>
    );
  }
  return <Outlet />;
}
