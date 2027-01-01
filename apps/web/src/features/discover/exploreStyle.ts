import type {
  GeoJSONSourceSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import type { ResolvedTheme } from '@/components/theme/ThemeProvider';
import { resolveMapProvider } from '@/map/styles';
import type { CountryShapes } from './worldShapes';

/** Daqui para perto, as ruas da internet entram por cima do contorno guardado no app */
const TILES_MIN_ZOOM = 5;
export const GROUND_LAYER = 'ground';

const COLORS = {
  light: {
    water: '#a6ccd1',
    land: '#f6f1e7',
    border: '#d8cdb8',
    guide: '#e9b49c',
    guideBorder: '#c9552c',
  },
  dark: {
    water: '#0a2129',
    land: '#1b414c',
    border: '#345e6b',
    guide: '#8a4a34',
    guideBorder: '#e6744c',
  },
} as const;

/**
 * Fundo do mapa-múndi: contornos que vêm com o app e, com internet, o mapa detalhado. Sem sinal
 * os contornos continuam ali, e as cidades e atividades dos guias aparecem do mesmo jeito.
 */
export function buildExploreStyle(
  theme: ResolvedTheme,
  shapes: CountryShapes | null,
  guideShapeIds: number[],
): StyleSpecification {
  const colors = COLORS[theme];
  const detailed = resolveMapProvider({ theme, isOnline: true }).style;
  const ground = detailed.layers.find((layer) => layer.type === 'background');
  const groundColor =
    ground?.type === 'background' ? ground.paint?.['background-color'] : undefined;
  const detailedLayers = detailed.layers
    // Os nomes dos países são os nossos, e este fundo taparia os contornos
    .filter((layer) => layer.type !== 'background' && layer.id !== 'place-country')
    .map(
      (layer): LayerSpecification => ({
        ...layer,
        minzoom: Math.max(layer.minzoom ?? 0, TILES_MIN_ZOOM),
      }),
    );

  return {
    ...detailed,
    name: `Bordo Mapa-múndi (${theme})`,
    sources: {
      ...detailed.sources,
      shapes: {
        type: 'geojson',
        data: (shapes ?? { type: 'FeatureCollection', features: [] }) as GeoJSONSourceSpecification['data'],
        tolerance: 0.3,
      },
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': colors.water } },
      {
        id: 'land',
        type: 'fill',
        source: 'shapes',
        paint: { 'fill-color': colors.land, 'fill-antialias': true },
      },
      // Só aparece quando as ruas chegam: sem elas, o mar e a terra seriam uma cor só
      {
        id: GROUND_LAYER,
        type: 'background',
        minzoom: TILES_MIN_ZOOM,
        layout: { visibility: 'none' },
        paint: { 'background-color': groundColor ?? colors.land },
      },
      {
        id: 'guide-land',
        type: 'fill',
        source: 'shapes',
        maxzoom: 9,
        filter: ['in', ['get', 'id'], ['literal', guideShapeIds]],
        paint: {
          'fill-color': colors.guide,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0.95, 5, 0.45, 7, 0.25, 9, 0],
        },
      },
      {
        id: 'borders',
        type: 'line',
        source: 'shapes',
        paint: {
          'line-color': colors.border,
          'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.4, 5, 1.2],
        },
      },
      {
        id: 'guide-borders',
        type: 'line',
        source: 'shapes',
        maxzoom: 7,
        filter: ['in', ['get', 'id'], ['literal', guideShapeIds]],
        paint: {
          'line-color': colors.guideBorder,
          'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.6, 5, 1.4],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 7, 0],
        },
      },
      ...detailedLayers,
    ],
  };
}
