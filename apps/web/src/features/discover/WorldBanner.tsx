import { Globe2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { projectToWorld } from '@bordo/core';
import type { CountryIndexEntry } from './catalog';
import { loadCountryShapes, shapeIdsOfGuides, type CountryShapes } from './worldShapes';

const WIDTH = 1000;
/** Começa logo acima da Escandinávia: sem o polo, a faixa fica baixa e os países, maiores */
const TOP = projectToWorld({ lat: 66, lng: 0 })[1];
const BOTTOM = projectToWorld({ lat: -56, lng: 0 })[1];
const HEIGHT = Math.round((BOTTOM - TOP) * WIDTH);

function toPath(shapes: CountryShapes['features']): string {
  let path = '';
  for (const { geometry } of shapes) {
    for (const polygon of geometry.coordinates) {
      let last = '';
      let count = 0;
      let ring = '';
      for (const [lng, lat] of polygon[0]!) {
        const [x, y] = projectToWorld({ lat, lng });
        const point = `${Math.round(x * WIDTH)} ${Math.round((y - TOP) * WIDTH)}`;
        // Num desenho deste tamanho, pontos vizinhos caem no mesmo pixel
        if (point === last) continue;
        ring += `${count === 0 ? 'M' : 'L'}${point}`;
        last = point;
        count += 1;
      }
      if (count > 2) path += `${ring}Z`;
    }
  }
  return path;
}

/** Entrada do mapa-múndi: o próprio mapa, desenhado, com os países que já têm guia acesos. */
export function WorldBanner({
  entries,
  onOpen,
}: {
  entries: readonly CountryIndexEntry[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const [shapes, setShapes] = useState<CountryShapes | null>(null);
  useEffect(() => {
    let active = true;
    loadCountryShapes()
      .then((loaded) => active && setShapes(loaded))
      // Sem o desenho, a faixa continua sendo um botão que funciona
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const { land, guides } = useMemo(() => {
    if (!shapes) return { land: '', guides: '' };
    const ids = shapeIdsOfGuides(
      shapes,
      entries.map((entry) => ({
        code: entry.code,
        cities: (entry.cities ?? []).map(([, lat, lng]) => ({ lat, lng })),
      })),
    );
    return {
      land: toPath(shapes.features.filter((shape) => !ids.has(shape.properties.id))),
      guides: toPath(shapes.features.filter((shape) => ids.has(shape.properties.id))),
    };
  }, [shapes, entries]);

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="discover-open-world-map"
      className="group relative flex h-56 w-full cursor-pointer items-end overflow-hidden rounded-3xl bg-[#a6ccd1] text-left sm:h-80 dark:bg-[#0a2129]"
    >
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMin slice"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full origin-[52%_20%] transition-transform duration-700 group-hover:scale-110"
      >
        <path d={land} className="fill-[#f6f1e7] dark:fill-[#1b414c]" />
        <path d={guides} className="fill-[#d9643a] dark:fill-[#e6744c]" />
      </svg>
      <span className="relative m-3 inline-flex max-w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-ink shadow-[var(--shadow-paper-md)] sm:m-5">
        <Globe2 className="h-6 w-6 shrink-0 text-terracotta" />
        <span className="min-w-0">
          <span className="block font-serif text-lg font-semibold leading-tight">
            {t('discover.map.bannerTitle')}
          </span>
          <span className="block text-sm text-ink-muted">{t('discover.map.bannerText')}</span>
        </span>
      </span>
    </button>
  );
}
