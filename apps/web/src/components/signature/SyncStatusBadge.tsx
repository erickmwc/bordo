import { Cloud, CloudOff, HardDrive, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { syncEngine, type SyncStateSnapshot } from '@/sync/engine';

export function useSyncState(): SyncStateSnapshot {
  const [snap, setSnap] = useState<SyncStateSnapshot>(() => syncEngine.getState());
  useEffect(() => syncEngine.subscribe(setSnap), []);
  return snap;
}

export function SyncStatusBadge({ className }: { className?: string }) {
  const { t } = useTranslation();
  const snap = useSyncState();

  const iconMap = {
    saved_local: <HardDrive className="h-3.5 w-3.5 text-ink-muted" />,
    syncing: <RefreshCw className="h-3.5 w-3.5 animate-spin text-terracotta" />,
    synced: <Cloud className="h-3.5 w-3.5 text-seagreen" />,
    offline: <CloudOff className="h-3.5 w-3.5 text-amber" />,
  };

  return (
    <button
      type="button"
      onClick={() => void syncEngine.syncNow()}
      data-testid="sync-status-badge"
      data-sync-status={snap.status}
      title={snap.lastError ?? t(`sync.${snap.status}`)}
      className={cn(
        'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-muted cursor-pointer',
        className,
      )}
    >
      {iconMap[snap.status]}
      <span>{t(`sync.${snap.status}`)}</span>
      {snap.pendingOutbox > 0 && snap.isAuthenticated && (
        <span className="tabular-nums rounded-full bg-terracotta/15 px-1.5 py-0.2 text-[11px] font-semibold text-terracotta">
          {snap.pendingOutbox}
        </span>
      )}
    </button>
  );
}
