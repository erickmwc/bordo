import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { request } from './api';
import { errorText } from './useAction';

/** Lê uma parte do serviço ao abrir a aba; `setData` recebe a resposta das mudanças. */
export function useLoad<T>(path: string) {
  const { t } = useTranslation();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      setData(await request<T>('GET', path));
    } catch (err) {
      setError(errorText(t, err));
    }
  }, [path, t]);
  useEffect(() => void reload(), [reload]);
  return { data, error, reload, setData };
}
