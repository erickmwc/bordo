import 'maplibre-gl/dist/maplibre-gl.css';
import type {
  ExpressionSpecification,
  GeoJSONSourceSpecification,
  LayerSpecification,
} from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MapGL, {
  Layer,
  NavigationControl,
  Source,
  useMap,
  type MapLayerMouseEvent,
  type MapRef,
} from 'react-map-gl/maplibre';
import { useTheme } from '@/components/theme/ThemeProvider';
import type { RecommendationPlace } from './catalog';
import { buildExploreStyle, GROUND_LAYER } from './exploreStyle';
import { boundsOf, type Bounds } from './mapBounds';
import { createPinImage } from './mapPins';
import { kindOf } from './placeKinds';
import { loadCountryShapes, shapeIdsOfGuides, type CountryShapes } from './worldShapes';

export interface MapCity {
  name: string;
  guideCode: string;
  lat: number;
  lng: number;
  count: number;
  inTrip: boolean;
}

export interface MapGuide {
  code: string;
  name: string;
  cities: MapCity[];
}

/** O que a pessoa vê na distância atual */
export type MapLevel = 'countries' | 'cities' | 'places';

export interface MapView {
  level: MapLevel;
  zoom: number;
  lat: number;
  lng: number;
  /** Movido com a mão, e não por um botão do app que levou até ali */
  byUser: boolean;
}

export type MapTarget =
  | { kind: 'bounds'; bounds: Bounds; maxZoom?: number }
  | { kind: 'point'; lat: number; lng: number; zoom: number };

const CITIES_FROM = 3.6;
const PLACES_FROM = 7.6;
const PLACE_NAMES_FROM = 11.5;
const PADDING = 56;

function levelAt(zoom: number): MapLevel {
  return zoom < CITIES_FROM ? 'countries' : zoom < PLACES_FROM ? 'cities' : 'places';
}

type PointFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: Record<string, string | number | boolean>;
};

function points<T extends { lat: number; lng: number }>(
  items: readonly T[],
  propertiesOf: (item: T) => PointFeature['properties'],
): GeoJSONSourceSpecification['data'] {
  return {
    type: 'FeatureCollection',
    features: items.map(
      (item): PointFeature => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [item.lng, item.lat] },
        properties: propertiesOf(item),
      }),
    ),
  };
}

/** Zoom em que o globo inteiro quase enche a tela, no celular ou no computador. */
function globeZoom(): number {
  const diameter = Math.min(window.innerWidth * 1.15, (window.innerHeight - 110) * 0.94);
  return Math.log2((diameter * Math.PI) / 512);
}

/** Centro do guia, para escrever o nome: a cidade do meio, e não o mar entre Lisboa e os Açores. */
function centerOf(cities: readonly MapCity[]): { lat: number; lng: number } | null {
  if (cities.length === 0) return null;
  const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
  return { lng: middle(cities.map((c) => c.lng)), lat: middle(cities.map((c) => c.lat)) };
}

/**
 * Mapa dos guias. Com `guides` é o mapa-múndi: de longe os países, depois as cidades e, de perto,
 * as atividades, das mais famosas para as menos. Sem `guides`, só os lugares recebidos.
 */
export function ExploreMap({
  places,
  guides,
  selectedPlaceId,
  onSelectPlace,
  onSelectCity,
  onSelectGuide,
  onViewChange,
  target,
}: {
  places: readonly RecommendationPlace[];
  guides?: readonly MapGuide[];
  selectedPlaceId: string | null;
  onSelectPlace: (place: RecommendationPlace | null) => void;
  onSelectCity?: (city: MapCity) => void;
  onSelectGuide?: (code: string) => void;
  onViewChange?: (view: MapView) => void;
  /** Para onde levar o mapa; um objeto novo a cada pedido */
  target?: MapTarget | null;
}) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const mapRef = useRef<MapRef | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [shapes, setShapes] = useState<CountryShapes | null>(null);
  const [cursor, setCursor] = useState('');
  const [level, setLevel] = useState<MapLevel>(guides ? 'countries' : 'places');
  const isWorld = guides !== undefined;

  useEffect(() => {
    let active = true;
    loadCountryShapes()
      .then((loadedShapes) => active && setShapes(loadedShapes))
      // Sem os contornos ainda há o mapa da internet e os pontos dos guias
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const guideByShape = useMemo(
    () => (shapes && guides ? shapeIdsOfGuides(shapes, guides) : new Map<number, string>()),
    [shapes, guides],
  );
  const mapStyle = useMemo(
    () => buildExploreStyle(resolvedTheme, shapes, [...guideByShape.keys()]),
    [resolvedTheme, shapes, guideByShape],
  );

  const cities = useMemo(() => (guides ?? []).flatMap((guide) => guide.cities), [guides]);
  const guideData = useMemo(
    () =>
      points(
        (guides ?? []).flatMap((guide) => {
          const center = centerOf(guide.cities);
          const size = guide.cities.reduce((sum, city) => sum + city.count, 0);
          return center ? [{ ...center, code: guide.code, name: guide.name, size }] : [];
        }),
        ({ code, name, size }) => ({ code, name, size }),
      ),
    [guides],
  );
  const cityData = useMemo(
    () =>
      points(cities, (city) => ({
        name: city.name,
        guideCode: city.guideCode,
        count: city.count,
        icon: city.inTrip ? 'city-trip' : 'city',
        // As da viagem vêm antes de qualquer outra quando falta espaço
        order: city.inTrip ? -100_000 - city.count : -city.count,
      })),
    [cities],
  );
  const placeData = useMemo(
    () =>
      points(places, (place) => ({
        id: place.wikidataId,
        name: place.name,
        icon: `pin-${kindOf(place)}`,
        order: -place.fameScore,
      })),
    [places],
  );
  const placeById = useMemo(
    () => new Map(places.map((place) => [place.wikidataId, place])),
    [places],
  );

  const moveTo = useCallback((next: MapTarget, duration: number) => {
    const map = mapRef.current;
    if (!map) return;
    if (next.kind === 'point') {
      map.flyTo({ center: [next.lng, next.lat], zoom: next.zoom, duration });
      return;
    }
    const [west, south, east, north] = next.bounds;
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: PADDING, maxZoom: next.maxZoom ?? 14, duration },
    );
  }, []);

  useEffect(() => {
    if (loaded && target) moveTo(target, 1400);
  }, [loaded, target, moveTo]);

  // Fora do mapa-múndi, o quadro acompanha a lista filtrada
  useEffect(() => {
    if (!loaded || isWorld) return;
    const bounds = boundsOf(places);
    if (bounds) moveTo({ kind: 'bounds', bounds }, 500);
  }, [loaded, isWorld, places, moveTo]);

  const reportView = useCallback((byUser: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    const zoom = map.getZoom();
    const { lat, lng } = map.getCenter();
    setLevel(isWorld ? levelAt(zoom) : 'places');
    onViewChange?.({ level: levelAt(zoom), zoom, lat, lng, byUser });
  }, [isWorld, onViewChange]);

  const handleClick = (event: MapLayerMouseEvent) => {
    const feature = event.features?.[0];
    const properties = (feature?.properties ?? {}) as Record<string, unknown>;
    switch (feature?.layer.id) {
      case 'places':
      case 'place-selected':
      case 'place-dots':
        onSelectPlace(placeById.get(String(properties.id)) ?? null);
        return;
      case 'cities': {
        const city = cities.find(
          (c) => c.name === properties.name && c.guideCode === properties.guideCode,
        );
        if (city) onSelectCity?.(city);
        return;
      }
      case 'guides':
        onSelectGuide?.(String(properties.code));
        return;
      case 'guide-land': {
        const code = guideByShape.get(Number(properties.id));
        if (code) onSelectGuide?.(code);
        return;
      }
      default:
        onSelectPlace(null);
    }
  };

  const isDark = resolvedTheme === 'dark';
  const label = {
    'text-color': isDark ? '#f3ede2' : '#1c2a30',
    'text-halo-color': isDark ? '#0f2a33' : '#fffdf8',
    'text-halo-width': 1.8,
  };
  const placesMinZoom = isWorld ? PLACES_FROM : 0;
  const notSelected: ExpressionSpecification = ['!=', ['get', 'id'], selectedPlaceId ?? ''];

  return (
    <div
      className="h-full w-full bg-[#dfeaea] dark:bg-[#071a20]"
      data-testid="discover-map-container"
      data-level={level}
    >
      <MapGL
        ref={mapRef}
        initialViewState={{ longitude: 8, latitude: 30, zoom: isWorld ? globeZoom() : 4 }}
        minZoom={0.6}
        maxZoom={18}
        projection={isWorld ? 'globe' : 'mercator'}
        mapStyle={mapStyle}
        style={{ width: '100%', height: '100%' }}
        cursor={cursor}
        attributionControl={{ compact: true }}
        interactiveLayerIds={[
          'places',
          'place-selected',
          'place-dots',
          ...(isWorld ? ['cities', 'guides', 'guide-land'] : []),
        ]}
        onLoad={() => {
          setLoaded(true);
          reportView(false);
        }}
        onData={(event) => {
          const { target: map } = event;
          if (!('sourceId' in event) || !['openmaptiles', 'protomaps'].includes(String(event.sourceId)))
            return;
          // O chão detalhado só entra depois do primeiro pedaço de mapa que chegar de verdade
          if (!('tile' in event) || !event.tile || !map.getLayer(GROUND_LAYER)) return;
          if (map.getLayoutProperty(GROUND_LAYER, 'visibility') !== 'visible') {
            map.setLayoutProperty(GROUND_LAYER, 'visibility', 'visible');
          }
        }}
        onMoveEnd={(event) => reportView(Boolean(event.originalEvent))}
        onClick={handleClick}
        onMouseEnter={() => setCursor('pointer')}
        onMouseLeave={() => setCursor('')}
      >
        <MapPins />
        <NavigationControl position="top-right" showCompass={false} />

        {isWorld && (
          <Source id="guides" type="geojson" data={guideData}>
            <Layer
              {...({
                id: 'guides',
                type: 'symbol',
                source: 'guides',
                maxzoom: CITIES_FROM + 1,
                layout: {
                  'text-field': ['get', 'name'],
                  'text-font': ['Noto Sans Medium'],
                  'text-size': ['interpolate', ['linear'], ['zoom'], 1, 13, 4, 19],
                  'text-max-width': 7,
                  'text-padding': 4,
                  'symbol-sort-key': ['-', 0, ['get', 'size']],
                },
                paint: {
                  ...label,
                  'text-opacity': ['interpolate', ['linear'], ['zoom'], CITIES_FROM, 1, CITIES_FROM + 1, 0],
                },
              } satisfies LayerSpecification)}
            />
          </Source>
        )}

        <Source id="places" type="geojson" data={placeData}>
          {/* Um pontinho para o que não coube: mostra que ali há mais, se aproximar */}
          <Layer
            {...({
              id: 'place-dots',
              type: 'circle',
              source: 'places',
              minzoom: isWorld ? PLACES_FROM + 1 : 0,
              paint: {
                'circle-radius': 3.5,
                'circle-color': isDark ? '#f3ede2' : '#4b5d64',
                'circle-stroke-color': isDark ? '#0f2a33' : '#fffdf8',
                'circle-stroke-width': 1.2,
              },
            } satisfies LayerSpecification)}
          />
          <Layer
            {...({
              id: 'places',
              type: 'symbol',
              source: 'places',
              minzoom: placesMinZoom,
              filter: notSelected,
              layout: {
                'icon-image': ['get', 'icon'],
                'icon-padding': 1,
                'symbol-sort-key': ['get', 'order'],
                'text-field': ['step', ['zoom'], '', PLACE_NAMES_FROM, ['get', 'name']],
                'text-font': ['Noto Sans Medium'],
                'text-size': 12.5,
                'text-anchor': 'top',
                'text-offset': [0, 1.45],
                'text-max-width': 9,
                'text-optional': true,
              },
              paint: label,
            } satisfies LayerSpecification)}
          />
          <Layer
            {...({
              id: 'place-selected',
              type: 'symbol',
              source: 'places',
              filter: ['==', ['get', 'id'], selectedPlaceId ?? ''],
              layout: {
                'icon-image': ['concat', ['get', 'icon'], '-selected'],
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
              },
            } satisfies LayerSpecification)}
          />
        </Source>

        {isWorld && (
          <Source id="cities" type="geojson" data={cityData}>
            <Layer
              {...({
                id: 'cities',
                type: 'symbol',
                source: 'cities',
                minzoom: CITIES_FROM,
                maxzoom: 11,
                layout: {
                  'icon-image': ['get', 'icon'],
                  'symbol-sort-key': ['get', 'order'],
                  'text-field': ['get', 'name'],
                  'text-font': ['Noto Sans Medium'],
                  'text-size': ['interpolate', ['linear'], ['get', 'count'], 5, 12.5, 150, 17],
                  'text-anchor': 'left',
                  'text-offset': [0.75, 0],
                  'text-max-width': 10,
                },
                paint: label,
              } satisfies LayerSpecification)}
            />
          </Source>
        )}
      </MapGL>
      <span className="sr-only" aria-live="polite">
        {isWorld ? t(`discover.map.levels.${level}`) : ''}
      </span>
    </div>
  );
}

/** Desenha cada marcador na primeira vez que o mapa pede por ele, e de novo ao trocar o tema. */
function MapPins() {
  const { current: mapRef } = useMap();
  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map) return;
    const addPin = ({ id }: { id: string }) => {
      const image = map.hasImage(id) ? null : createPinImage(id);
      if (image) map.addImage(id, image.data, { pixelRatio: image.pixelRatio });
    };
    map.on('styleimagemissing', addPin);
    return () => {
      map.off('styleimagemissing', addPin);
    };
  }, [mapRef]);
  return null;
}
