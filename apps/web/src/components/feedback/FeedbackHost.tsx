import { Undo2, X } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { undoManager } from '@/db/mutations';
import { answerConfirm, dismissToast, getFeedbackState, subscribeFeedback } from './feedback';

const TOAST_DURATION_MS = 8000;

/** Diálogo de confirmação e aviso com "Desfazer", montados uma única vez na raiz do app. */
export function FeedbackHost() {
  const { t } = useTranslation();
  const { confirm, toast } = useSyncExternalStore(subscribeFeedback, getFeedbackState);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismissToast, TOAST_DURATION_MS);
    // Outra ação por cima tornaria o "Desfazer" deste aviso enganoso
    const unsubscribe = undoManager.subscribe(() => {
      if (toast.undoId && undoManager.peekUndoId() !== toast.undoId) dismissToast();
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [toast]);

  return (
    <>
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && answerConfirm(false)}>
        {confirm && (
          <DialogContent
            title={confirm.title}
            description={confirm.description}
            className="max-w-md"
            data-testid="confirm-dialog"
          >
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => answerConfirm(false)}
                data-testid="confirm-cancel-btn"
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                onClick={() => answerConfirm(true)}
                data-testid="confirm-accept-btn"
              >
                {confirm.confirmLabel}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {toast && (
        <div
          role="status"
          data-testid="toast"
          className="fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-line bg-surface-elevated px-4 py-2.5 text-sm text-ink shadow-[var(--shadow-paper-lg)] lg:bottom-6"
        >
          <span className="min-w-0">{toast.text}</span>
          <div className="flex shrink-0 items-center gap-1">
            {toast.undoId && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  dismissToast();
                  void undoManager.undo();
                }}
                data-testid="toast-undo-btn"
              >
                <Undo2 className="h-3.5 w-3.5" />
                {t('common.undo')}
              </Button>
            )}
            {toast.action && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  dismissToast();
                  toast.action?.run();
                }}
                data-testid="toast-action-btn"
              >
                {toast.action.label}
              </Button>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label={t('common.close')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
