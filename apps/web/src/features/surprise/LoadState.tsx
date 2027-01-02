import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function LoadState({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const { t } = useTranslation();
  if (!error) return <Skeleton className="h-72" />;
  return (
    <div className="rounded-2xl border border-line bg-surface p-8 text-center">
      <p className="text-ink">{error}</p>
      <Button variant="secondary" className="mt-4" onClick={onRetry}>
        {t('surprise.retry')}
      </Button>
    </div>
  );
}
