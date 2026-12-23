import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  downloadCountryPack,
  formatCountryNamePt,
  formatPackSize,
  isStoragePersistent,
  removeCountryPack,
  type CountryIndexEntry,
  type DownloadedPackMeta,
} from './catalog';

export function OfflineGuidesModal({
  open,
  onOpenChange,
  indexEntries,
  downloadedMetas,
  tripCountryCodes,
  tripStopsByCountry,
  onPacksChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  indexEntries: readonly CountryIndexEntry[];
  downloadedMetas: Map<string, DownloadedPackMeta>;
  tripCountryCodes: readonly string[];
  tripStopsByCountry: Map<string, number>;
  onPacksChanged: () => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [removeMessage, setRemoveMessage] = useState<string | null>(null);
  const [persistent, setPersistent] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setRemoveMessage(null);
    void isStoragePersistent().then(setPersistent);
  }, [open]);

  const indexMap = useMemo(
    () => new Map(indexEntries.map((e) => [e.code, e])),
    [indexEntries],
  );

  const tripCodeSet = useMemo(() => new Set(tripCountryCodes), [tripCountryCodes]);

  const tripAvailableEntries = useMemo(
    () =>
      tripCountryCodes
        .map((cc) => indexMap.get(cc))
        .filter((e): e is CountryIndexEntry => Boolean(e)),
    [tripCountryCodes, indexMap],
  );

  const unsupportedTripCountries = useMemo(
    () => tripCountryCodes.filter((cc) => !indexMap.has(cc)),
    [tripCountryCodes, indexMap],
  );

  const missingOrOutdatedTripEntries = useMemo(
    () =>
      tripAvailableEntries.filter((e) => {
        const meta = downloadedMetas.get(e.code);
        return !meta || meta.contentHash !== e.contentHash;
      }),
    [tripAvailableEntries, downloadedMetas],
  );

  const totalDownloadedBytes = useMemo(() => {
    let sum = 0;
    for (const meta of downloadedMetas.values()) sum += meta.sizeBytes;
    return sum;
  }, [downloadedMetas]);

  const allTripReady =
    tripAvailableEntries.length > 0 && missingOrOutdatedTripEntries.length === 0;

  const handleDownloadOne = async (entry: CountryIndexEntry) => {
    setErrorMsg(null);
    setRemoveMessage(null);
    setBusyCode(entry.code);
    try {
      await downloadCountryPack(entry.code, entry);
      await onPacksChanged();
      setPersistent(await isStoragePersistent());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('discover.offlinePacks.downloadError'));
    } finally {
      setBusyCode(null);
    }
  };

  const handleDownloadAllTrip = async () => {
    if (missingOrOutdatedTripEntries.length === 0) return;
    setErrorMsg(null);
    setRemoveMessage(null);
    setBusyAll(true);
    try {
      for (const entry of missingOrOutdatedTripEntries) {
        await downloadCountryPack(entry.code, entry);
      }
      await onPacksChanged();
      setPersistent(await isStoragePersistent());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('discover.offlinePacks.downloadError'));
    } finally {
      setBusyAll(false);
    }
  };

  const handleRemoveOne = async (entry: CountryIndexEntry) => {
    setErrorMsg(null);
    setBusyCode(entry.code);
    try {
      const meta = downloadedMetas.get(entry.code);
      const freedLabel = formatPackSize(meta?.sizeBytes ?? entry.sizeBytes);
      const stopsCount = tripStopsByCountry.get(entry.code) ?? 0;
      await removeCountryPack(entry.code);
      await onPacksChanged();
      setRemoveMessage(
        stopsCount > 0
          ? t('discover.offlinePacks.removedWithStops', {
              size: freedLabel,
              count: stopsCount,
            })
          : t('discover.offlinePacks.removedNoStops', { size: freedLabel }),
      );
    } finally {
      setBusyCode(null);
    }
  };

  const missingTripSizeBytes = missingOrOutdatedTripEntries.reduce((acc, e) => acc + e.sizeBytes, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('discover.offlinePacks.title')}
        description={t('discover.offlinePacks.subtitle')}
        className="max-w-2xl max-h-[88vh] overflow-y-auto"
      >
        <div className="space-y-4" data-testid="offline-guides-modal">
          {/* Selo único de prontidão offline da viagem */}
          {allTripReady ? (
            <div
              className="rounded-2xl border border-seagreen/40 bg-seagreen-soft/60 p-3.5 flex items-start gap-2.5"
              data-testid="offline-guides-ready-banner"
            >
              <CheckCircle2 className="h-5 w-5 text-seagreen shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-ink">
                  {t('discover.offlinePacks.readyBanner', {
                    countries: tripAvailableEntries.map((e) => e.name).join(', '),
                  })}
                </p>
                <p className="text-ink-muted">
                  {t('discover.offlinePacks.totalSaved', {
                    size: formatPackSize(totalDownloadedBytes),
                  })}
                  {persistent === true ? ` · ${t('discover.offlinePacks.persistentYes')}` : ''}
                </p>
              </div>
            </div>
          ) : missingOrOutdatedTripEntries.length > 0 ? (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-ink flex items-center gap-1.5">
                  <WifiOff className="h-4 w-4 text-terracotta" />
                  {t('discover.offlinePacks.missingTripTitle', {
                    count: missingOrOutdatedTripEntries.length,
                  })}
                </p>
                <p className="text-ink-muted">
                  {missingOrOutdatedTripEntries.map((e) => e.name).join(', ')} (
                  {formatPackSize(missingTripSizeBytes)})
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={busyAll || busyCode !== null}
                onClick={() => void handleDownloadAllTrip()}
                data-testid="offline-guides-download-trip-btn"
              >
                <Download className="h-3.5 w-3.5" />
                {busyAll
                  ? t('discover.offlinePacks.downloading')
                  : t('discover.offlinePacks.downloadTripBtn', {
                      size: formatPackSize(missingTripSizeBytes),
                    })}
              </Button>
            </div>
          ) : null}

          {/* Países da viagem que ainda não têm guia */}
          {unsupportedTripCountries.length > 0 && (
            <div className="rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-xs text-ink-muted">
              {t('discover.offlinePacks.unsupportedNotice', {
                countries: unsupportedTripCountries.map(formatCountryNamePt).join(', '),
              })}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {removeMessage && (
            <div
              className="rounded-xl border border-seagreen/35 bg-seagreen-soft/50 px-3.5 py-2.5 text-xs text-ink flex items-center gap-2"
              data-testid="offline-guides-removed-notice"
            >
              <ShieldCheck className="h-4 w-4 text-seagreen shrink-0" />
              <span>{removeMessage}</span>
            </div>
          )}

          {/* Lista de pacotes de países */}
          <div className="space-y-2">
            {indexEntries.map((entry) => {
              const meta = downloadedMetas.get(entry.code);
              const isDownloaded = Boolean(meta);
              const hasUpdate = Boolean(meta && meta.contentHash !== entry.contentHash);
              const isInTrip = tripCodeSet.has(entry.code);
              const stopsCount = tripStopsByCountry.get(entry.code) ?? 0;
              const isBusy = busyCode === entry.code || busyAll;

              return (
                <div
                  key={entry.code}
                  data-testid={`offline-pack-row-${entry.code}`}
                  className="rounded-2xl border border-line bg-paper/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-serif text-sm font-bold text-ink">{entry.name}</span>
                      {isInTrip && (
                        <Badge variant="terracotta" className="text-[10px]">
                          {t('discover.offlinePacks.inTripBadge')}
                        </Badge>
                      )}
                      {isDownloaded && !hasUpdate && (
                        <Badge variant="seagreen" className="text-[10px]">
                          <CheckCircle2 className="h-3 w-3" />
                          {t('discover.offlinePacks.savedBadge')}
                        </Badge>
                      )}
                      {hasUpdate && (
                        <Badge variant="amber" className="text-[10px]">
                          {t('discover.offlinePacks.updateBadge')}
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-ink-muted">
                      {t('discover.offlinePacks.placesCount', { count: entry.placesCount })}
                      {entry.regionsCount > 0 ? ` · ${t('discover.offlinePacks.regionsCount', { count: entry.regionsCount })}` : ''}
                      {entry.mediaCount > 0 ? ` · ${t('discover.offlinePacks.mediaCount', { count: entry.mediaCount })}` : ''} ·{' '}
                      <span className="font-medium text-ink">{formatPackSize(entry.sizeBytes)}</span>
                    </p>

                    {isDownloaded && stopsCount > 0 && (
                      <p className="text-[11px] text-ink-muted">
                        {t('discover.offlinePacks.stopsSafeHint', { count: stopsCount })}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isDownloaded ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleDownloadOne(entry)}
                        data-testid={`offline-pack-download-${entry.code}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {isBusy
                          ? t('discover.offlinePacks.downloading')
                          : t('discover.offlinePacks.downloadBtn')}
                      </Button>
                    ) : (
                      <>
                        {hasUpdate && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleDownloadOne(entry)}
                            data-testid={`offline-pack-update-${entry.code}`}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            {t('discover.offlinePacks.updateBtn')}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => void handleRemoveOne(entry)}
                          data-testid={`offline-pack-remove-${entry.code}`}
                          className="text-ink-muted hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t('discover.offlinePacks.removeBtn')}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-ink-muted flex items-center gap-1.5 pt-1 border-t border-line">
            <HardDrive className="h-3.5 w-3.5 shrink-0" />
            {t('discover.offlinePacks.integrityFooter')}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
