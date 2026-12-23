import { Download, RefreshCw } from 'lucide-react';
import { Component, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { createBackupFile } from '@/features/settings/backupFile';

/** Tela de último caso: explica o que houve e sempre oferece salvar os dados do aparelho. */
export function CrashScreen() {
  const { t } = useTranslation();
  const [message, setMessage] = useState<string | null>(null);

  const handleBackup = async () => {
    try {
      const folder = await createBackupFile();
      setMessage(folder ? t('settings.backup.savedAt', { path: folder }) : null);
    } catch {
      setMessage(t('settings.backup.exportFailed'));
    }
  };

  return (
    <div
      role="alert"
      data-testid="crash-screen"
      className="flex min-h-screen items-center justify-center bg-paper p-6 text-ink"
    >
      <div className="max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6">
        <h1 className="font-serif text-xl font-bold">{t('crash.title')}</h1>
        <p className="text-sm text-ink-muted">{t('crash.description')}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => window.location.assign(import.meta.env.BASE_URL)}>
            <RefreshCw className="h-4 w-4" />
            {t('crash.reopen')}
          </Button>
          <Button variant="secondary" onClick={() => void handleBackup()}>
            <Download className="h-4 w-4" />
            {t('crash.backup')}
          </Button>
        </div>
        {message && <p className="text-xs text-ink-muted">{message}</p>}
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? <CrashScreen /> : this.props.children;
  }
}
