import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { formatShortDate } from '@bordo/core';
import { showToast } from '@/components/feedback/feedback';
import { SurpriseError } from './api';
import { noteFolderClosed } from './surpriseStore';

export function errorText(t: TFunction, err: unknown): string {
  if (!(err instanceof SurpriseError)) {
    console.error('[bordo] viagem surpresa', err);
    return t('surprise.errors.falhaNoServidor');
  }
  const details = { ...err.details };
  if (typeof details['from'] === 'string') details['from'] = formatShortDate(details['from']);
  const count = Number(details['left'] ?? details['minutes'] ?? 0);
  return t([`surprise.errors.${err.code}`, 'surprise.errors.pedidoInvalido'], {
    ...details,
    count,
  });
}

/**
 * Botões que falam com o serviço: um pedido por vez, e o erro vira aviso. `run` devolve `true` só
 * quando deu certo, para a tela saber se pode fechar o formulário.
 */
export function useAction() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (work: () => Promise<unknown>, { inline = false } = {}): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        await work();
        return true;
      } catch (err) {
        if (err instanceof SurpriseError && err.code === 'pastaTrancada') noteFolderClosed();
        const message = errorText(t, err);
        if (inline) setError(message);
        else showToast(message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [t],
  );
  return { busy, error, run };
}
