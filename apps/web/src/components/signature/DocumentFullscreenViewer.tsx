import { Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TripDocument } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { db } from '@/db/database';
import { enableMaxScreenBrightness, restoreScreenBrightness } from '@/native/brightness';

export function DocumentFullscreenViewer({
  document: viewerDoc,
  initialBoardingMode = false,
  onClose,
}: {
  document: TripDocument | null;
  initialBoardingMode?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [boardingMode, setBoardingMode] = useState(initialBoardingMode);
  const [nativeBrightnessActive, setNativeBrightnessActive] = useState(false);

  useEffect(() => {
    setBoardingMode(initialBoardingMode);
  }, [viewerDoc?.id, initialBoardingMode]);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!viewerDoc) {
      setViewerUrl(null);
      return;
    }

    void (async () => {
      const entry = await db.file_blobs.get(viewerDoc.blobId);
      if (entry) {
        activeUrl = URL.createObjectURL(entry.data);
        setViewerUrl(activeUrl);
      }
    })();

    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [viewerDoc]);

  useEffect(() => {
    let cancelled = false;
    if (viewerDoc && boardingMode) {
      void (async () => {
        const applied = await enableMaxScreenBrightness();
        if (!cancelled) setNativeBrightnessActive(applied);
      })();
    } else {
      setNativeBrightnessActive(false);
      void restoreScreenBrightness();
    }

    return () => {
      cancelled = true;
      void restoreScreenBrightness();
    };
  }, [viewerDoc, boardingMode]);

  if (!viewerDoc) return null;

  return (
    <div
      data-testid="document-fullscreen-viewer"
      className={`fixed inset-0 z-50 flex flex-col ${
        boardingMode ? 'bg-white text-black' : 'bg-paper text-ink'
      }`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 text-ink">
        <div className="min-w-0">
          <h3 className="font-serif text-base font-bold truncate">{viewerDoc.title}</h3>
          <p className="text-xs text-ink-muted truncate">{viewerDoc.fileName}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={boardingMode ? 'primary' : 'secondary'}
            onClick={() => setBoardingMode((v) => !v)}
            data-testid="toggle-boarding-brightness-btn"
          >
            <Sun className="h-4 w-4" />
            <span className="hidden sm:inline">{t('documents.boardingBrightness')}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={onClose}
            data-testid="close-doc-viewer"
          >
            <X className="h-4 w-4" />
            {t('common.close')}
          </Button>
        </div>
      </div>

      {boardingMode && (
        <div
          data-testid="boarding-brightness-banner"
          className="bg-amber-soft px-4 py-1.5 text-center text-xs font-medium text-ink"
        >
          {nativeBrightnessActive
            ? t('documents.brightnessNativeActive')
            : t('documents.brightnessWebNote')}
        </div>
      )}

      <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-auto">
        {!viewerUrl ? (
          <p className="text-sm text-ink-muted">{t('common.loading')}</p>
        ) : viewerDoc.mimeType.includes('pdf') ? (
          <iframe
            src={viewerUrl}
            title={viewerDoc.title}
            data-testid="offline-pdf-iframe"
            className="h-full w-full rounded-xl border border-line bg-white"
          />
        ) : (
          <img
            src={viewerUrl}
            alt={viewerDoc.title}
            className="max-h-full max-w-full rounded-xl object-contain shadow-md"
          />
        )}
      </div>
    </div>
  );
}
