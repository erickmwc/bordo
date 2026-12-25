import { useEffect, useState } from 'react';
import { getTodayLocalDate, type Trip } from '@bordo/core';

/** Dia de hoje no relógio do aparelho; vira sozinho à meia-noite mesmo com o app aberto. */
export function useToday(): string {
  const [today, setToday] = useState(() => getTodayLocalDate());
  useEffect(() => {
    const refresh = () => setToday(getTodayLocalDate());
    // O celular suspende timers com a tela apagada; ao voltar, `visibilitychange` corrige
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

export function useIsTripOver(trip: Trip | null | undefined): boolean {
  const today = useToday();
  return Boolean(trip && today > trip.endDate);
}
