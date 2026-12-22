import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import type { StyleSpecification } from 'maplibre-gl';
import type { ResolvedTheme } from '@/components/theme/ThemeProvider';

export type ActiveMapProviderKind = 'protomaps' | 'openfreemap' | 'offline_pmtiles';

export interface MapProviderConfig {
  kind: ActiveMapProviderKind;
  style: StyleSpecification;
  labelKey: string;
}

function isStandalonePreview(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { __BORDO_STANDALONE__?: boolean }).__BORDO_STANDALONE__ ||
      window.location.protocol === 'file:' ||
      window.location.protocol === 'about:' ||
      window.location.protocol === 'blob:',
  );
}

function getLocalAssetOrigin(): string {
  if (typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null') {
    return window.location.origin;
  }
  return '';
}

function getLocalGlyphsUrl(): string {
  if (isStandalonePreview()) {
    return 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  }
  const base = import.meta.env.BASE_URL || '/';
  return `${getLocalAssetOrigin()}${base}map-assets/fonts/{fontstack}/{range}.pbf`;
}

function getLocalSpriteUrl(theme: ResolvedTheme): string | undefined {
  if (isStandalonePreview()) return undefined;
  const base = import.meta.env.BASE_URL || '/';
  return `${getLocalAssetOrigin()}${base}map-assets/sprites/v4/${theme}`;
}

/**
 * Tema customizado "Caderno de Bordo" aplicado ao `@protomaps/basemaps`
 * (água azul-petróleo suave, parques verde-mar desbotado, terra papel quente, ruas creme).
 */
function buildBordoProtomapsFlavor(theme: ResolvedTheme): Flavor {
  const base = namedFlavor(theme === 'dark' ? 'dark' : 'light');
  if (theme === 'dark') {
    return {
      ...base,
      background: '#0F2A33',
      earth: '#12313B',
      water: '#0A2129',
      park_a: '#173E3D',
      park_b: '#1A4542',
      wood_a: '#163B3A',
      wood_b: '#18403E',
      buildings: '#1A3F4A',
      highway: '#D9643A',
      major: '#2A5562',
      minor_a: '#1F4550',
      minor_b: '#1C3E48',
      other: '#1C3E48',
      city_label: '#F3EDE2',
      city_label_halo: '#0F2A33',
      subplace_label: '#D4CBB9',
      subplace_label_halo: '#0F2A33',
      roads_label_minor: '#B5C7CC',
      roads_label_minor_halo: '#0F2A33',
      roads_label_major: '#F3EDE2',
      roads_label_major_halo: '#0F2A33',
    };
  }

  return {
    ...base,
    background: '#F6F1E7',
    earth: '#F6F1E7',
    water: '#A6CCD1',
    park_a: '#D3E4DC',
    park_b: '#C8DDD3',
    wood_a: '#CFE1D8',
    wood_b: '#C4D9CE',
    buildings: '#ECE4D5',
    highway: '#E4A181',
    major: '#FFFDF8',
    minor_a: '#FFFDF8',
    minor_b: '#FAF5EB',
    other: '#FAF5EB',
    city_label: '#1C2A30',
    city_label_halo: '#FFFDF8',
    subplace_label: '#3A4E56',
    subplace_label_halo: '#FFFDF8',
    roads_label_minor: '#4B5D64',
    roads_label_minor_halo: '#FFFDF8',
    roads_label_major: '#1C2A30',
    roads_label_major_halo: '#FFFDF8',
  };
}

/**
 * Constrói estilo Protomaps (para fonte online com VITE_PROTOMAPS_KEY ou arquivo `.pmtiles` offline).
 */
export function buildProtomapsStyle(
  tileUrl: string,
  theme: ResolvedTheme,
  sourceType: 'tilejson' | 'pmtiles',
): StyleSpecification {
  const flavor = buildBordoProtomapsFlavor(theme);
  const mapLayers = layers('protomaps', flavor, { lang: 'pt' });

  const sprite = getLocalSpriteUrl(theme);
  return {
    version: 8,
    name: `Bordo Protomaps (${theme})`,
    glyphs: getLocalGlyphsUrl(),
    ...(sprite ? { sprite } : {}),
    sources: {
      protomaps:
        sourceType === 'pmtiles'
          ? {
              type: 'vector',
              url: tileUrl,
              attribution: '© OpenStreetMap · Protomaps (Offline)',
            }
          : {
              type: 'vector',
              url: tileUrl,
              attribution: '© OpenStreetMap · Protomaps',
            },
    },
    layers: mapLayers,
  };
}

/**
 * Estilo próprio "Caderno de Bordo" para o esquema OpenMapTiles do OpenFreeMap
 * (reserva automática sem chave, mantendo exatamente a mesma identidade visual do Protomaps).
 */
export function buildOpenFreeMapStyle(theme: ResolvedTheme): StyleSpecification {
  const isDark = theme === 'dark';
  const c = isDark
    ? {
        bg: '#12313B',
        water: '#0A2129',
        park: '#173E3D',
        building: '#1A3F4A',
        boundary: '#345E6B',
        roadMinor: '#1F4550',
        roadMajor: '#2C5966',
        highway: '#C76846',
        roadCasing: '#0F2A33',
        textPrimary: '#F3EDE2',
        textMuted: '#B5C7CC',
        halo: '#0F2A33',
      }
    : {
        bg: '#F6F1E7',
        water: '#A6CCD1',
        park: '#D3E4DC',
        building: '#EAE1D0',
        boundary: '#CFC4AE',
        roadMinor: '#FFFDF8',
        roadMajor: '#FFFDF8',
        highway: '#E4A181',
        roadCasing: '#DFD5C2',
        textPrimary: '#1C2A30',
        textMuted: '#4B5D64',
        halo: '#FFFDF8',
      };

  const sprite = getLocalSpriteUrl(theme);
  return {
    version: 8,
    name: `Bordo OpenFreeMap (${theme})`,
    glyphs: getLocalGlyphsUrl(),
    ...(sprite ? { sprite } : {}),
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '© OpenStreetMap · OpenFreeMap',
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': c.bg },
      },
      {
        id: 'landcover-park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', 'class', 'wood', 'grass', 'park'],
        paint: { 'fill-color': c.park, 'fill-opacity': 0.85 },
      },
      {
        id: 'park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        paint: { 'fill-color': c.park, 'fill-opacity': 0.9 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: { 'fill-color': c.water },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        paint: { 'line-color': c.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 14, 3] },
      },
      {
        id: 'building',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13,
        paint: { 'fill-color': c.building, 'fill-opacity': 0.8 },
      },
      {
        id: 'boundary-country',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        filter: ['==', 'admin_level', 2],
        paint: { 'line-color': c.boundary, 'line-width': 1.2, 'line-dasharray': [3, 2] },
      },
      {
        id: 'road-minor-casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 12,
        filter: ['in', 'class', 'minor', 'service', 'tertiary', 'secondary'],
        paint: {
          'line-color': c.roadCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 16, 7],
        },
      },
      {
        id: 'road-minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 12,
        filter: ['in', 'class', 'minor', 'service', 'tertiary'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': c.roadMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.9, 16, 5.2],
        },
      },
      {
        id: 'road-major',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 8,
        filter: ['in', 'class', 'primary', 'secondary', 'trunk'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': c.roadMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 15, 6.5],
        },
      },
      {
        id: 'road-motorway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 6,
        filter: ['==', 'class', 'motorway'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': c.highway,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.8, 14, 5],
        },
      },
      {
        id: 'road-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 13,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: {
          'text-color': c.textMuted,
          'text-halo-color': c.halo,
          'text-halo-width': 1.5,
        },
      },
      {
        id: 'place-city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['in', 'class', 'city', 'town', 'village', 'suburb', 'neighbourhood'],
        layout: {
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name:latin'], ['get', 'name']],
          'text-font': ['Noto Sans Medium'],
          'text-size': [
            'match',
            ['get', 'class'],
            'city',
            14,
            'town',
            12,
            10.5,
          ],
        },
        paint: {
          'text-color': c.textPrimary,
          'text-halo-color': c.halo,
          'text-halo-width': 1.8,
        },
      },
      {
        id: 'place-country',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        maxzoom: 7,
        filter: ['==', 'class', 'country'],
        layout: {
          'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name:latin'], ['get', 'name']],
          'text-font': ['Noto Sans Medium'],
          'text-size': 12,
          'text-transform': 'uppercase',
        },
        paint: {
          'text-color': c.textMuted,
          'text-halo-color': c.halo,
          'text-halo-width': 1.5,
        },
      },
    ],
  };
}

/**
 * Seleciona automaticamente o MapProvider ativo:
 * 1. Se offline e houver pacote `.pmtiles` local montado -> Protomaps offline
 * 2. Se houver `VITE_PROTOMAPS_KEY` -> Protomaps online
 * 3. Caso contrário -> OpenFreeMap online com o mesmo estilo Caderno de Bordo
 */
export function resolveMapProvider(options: {
  theme: ResolvedTheme;
  isOnline: boolean;
  offlinePmtilesUrl?: string | null;
}): MapProviderConfig {
  if (!options.isOnline && options.offlinePmtilesUrl) {
    return {
      kind: 'offline_pmtiles',
      style: buildProtomapsStyle(options.offlinePmtilesUrl, options.theme, 'pmtiles'),
      labelKey: 'map.providerOffline',
    };
  }

  const protomapsKey = import.meta.env.VITE_PROTOMAPS_KEY?.trim();
  if (protomapsKey) {
    return {
      kind: 'protomaps',
      style: buildProtomapsStyle(
        `https://api.protomaps.com/tiles/v4.json?key=${encodeURIComponent(protomapsKey)}`,
        options.theme,
        'tilejson',
      ),
      labelKey: 'map.providerProtomaps',
    };
  }

  // Se estiver sem internet e sem pacote offline específico, ainda assim o estilo aponta para OpenFreeMap (com fallback de fundo papel limpo)
  return {
    kind: 'openfreemap',
    style: buildOpenFreeMapStyle(options.theme),
    labelKey: 'map.providerOpenFreeMap',
  };
}
