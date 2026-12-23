import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate, getLocalDateFromIso } from '@bordo/core';
import { confirmAction } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BackupError, getLastBackupAt, readBackupZip, restoreBackup } from '@/db/backup';
import { protectLocalData } from '@/db/maintenance';
import { syncEngine } from '@/sync/engine';
import { createBackupFile } from './backupFile';

export function BackupCard() {
  const { t } = useTranslation();
  const lastBackupAt = useLiveQuery(getLastBackupAt);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'export' | 'restore' | null>(null);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  const formatDay = (iso: string) => {
    const date = getLocalDateFromIso(iso);
    return `${formatShortDate(date)} ${date.slice(0, 4)}`;
  };

  const handleExport = async () => {
    setBusy('export');
    setNotice(null);
    try {
      const path = await createBackupFile();
      if (path) setNotice({ text: t('settings.backup.savedAt', { path }), isError: false });
    } catch {
      setNotice({ text: t('settings.backup.exportFailed'), isError: true });
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async (file: File) => {
    setBusy('restore');
    setNotice(null);
    try {
      const backup = await readBackupZip(file);
      const accepted = await confirmAction({
        title: t('settings.backup.restoreConfirm.title'),
        description: t('settings.backup.restoreConfirm.description', {
          date: backup.exportedAt ? formatDay(backup.exportedAt) : '—',
          trips: backup.tripTitles.join(', ') || t('common.none'),
          documents: backup.documentCount,
          photos: backup.photoCount,
        }),
        confirmLabel: t('settings.backup.restoreConfirm.accept'),
      });
      if (!accepted) return;
      // Com a conta conectada, a sincronização misturaria os dados antigos aos restaurados
      if (syncEngine.getState().isAuthenticated) await syncEngine.signOut();
      await restoreBackup(backup);
      await protectLocalData();
      setNotice({ text: t('settings.backup.restored'), isError: false });
    } catch (err) {
      const reason = err instanceof BackupError ? err.reason : 'failed';
      setNotice({ text: t(`settings.backup.restoreErrors.${reason}`), isError: true });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.backup.title')}</CardTitle>
        <CardDescription>{t('settings.backup.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-ink" data-testid="last-backup">
          {lastBackupAt
            ? t('settings.backup.lastBackup', { date: formatDay(lastBackupAt) })
            : t('settings.backup.neverBackedUp')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => void handleExport()}
            disabled={busy !== null}
            data-testid="export-zip-btn"
          >
            <Download className="h-4 w-4" />
            {t(busy === 'export' ? 'settings.backup.exporting' : 'settings.backup.exportButton')}
          </Button>
          <Button
            variant="outline"
            onClick={() => fileInput.current?.click()}
            disabled={busy !== null}
          >
            <Upload className="h-4 w-4" />
            {t(busy === 'restore' ? 'settings.backup.restoring' : 'settings.backup.restoreButton')}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            hidden
            data-testid="restore-zip-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Limpar permite escolher o mesmo arquivo outra vez
              e.target.value = '';
              if (file) void handleRestore(file);
            }}
          />
        </div>
        {notice && (
          <p
            role="status"
            data-testid="backup-notice"
            className={notice.isError ? 'text-sm text-danger' : 'text-sm text-seagreen'}
          >
            {notice.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
