import { useCallback, useEffect, useMemo } from 'react';
import { useNavigationType, useSearchParams } from 'react-router';

export const COUNTRY_TABS = [
  'cities',
  'places',
  'calendar',
  'food',
  'media',
  'history',
  'practical',
] as const;
export type CountryTab = (typeof COUNTRY_TABS)[number];

export interface DiscoverRoute {
  /** Mapa-múndi em tela cheia */
  world: boolean;
  guide: string | null;
  region: string | null;
  city: string | null;
  tab: CountryTab;
}

/**
 * Onde a pessoa está no Descobrir (países, um país ou uma cidade) fica no endereço: o botão
 * "voltar" do celular volta uma etapa em vez de sair da tela.
 */
export function useDiscoverRoute() {
  const [params, setParams] = useSearchParams();
  const navigationType = useNavigationType();

  const route = useMemo<DiscoverRoute>(() => {
    const tab = params.get('tab') as CountryTab | null;
    return {
      world: params.get('view') === 'world',
      guide: params.get('guide')?.toUpperCase() || null,
      region: params.get('region') || null,
      city: params.get('city') || null,
      tab: tab && COUNTRY_TABS.includes(tab) ? tab : 'cities',
    };
  }, [params]);

  const go = useCallback(
    (next: Partial<DiscoverRoute>, options?: { replace?: boolean }) => {
      const query = new URLSearchParams();
      if (next.world) query.set('view', 'world');
      if (next.guide) query.set('guide', next.guide);
      if (next.region) query.set('region', next.region);
      if (next.city) query.set('city', next.city);
      if (next.tab && next.tab !== 'cities') query.set('tab', next.tab);
      setParams(query, options);
    },
    [setParams],
  );

  // Página nova começa do alto; ao voltar, o navegador devolve a pessoa aonde ela estava
  const page = `${route.world}|${route.guide}|${route.city}`;
  useEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
    // Só quando a página muda: trocar de aba não pode fazer a tela pular
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  return { route, go };
}
