import {
  isPointInBbox,
  type CityMapView,
  type Coordinates,
  type OfflinePack,
} from '@bordo/core';
import { db } from '@/db/database';
import { buildProtomapsStyle, resolveMapProvider } from '@/map/styles';
import { mountLocalPMTilesArchive } from '@/storage/offlineFiles';

const RENDER_TIMEOUT_MS = 25_000;

type MapStyle = ReturnType<typeof buildProtomapsStyle>;

export interface StreetMapImage {
  blob: Blob;
  /** Crédito exigido por quem fornece o mapa */
  credit: string;
}

/** Os ícones de lojas e pontos de ônibus disputariam atenção com os lugares da viagem. */
function withoutShops(style: MapStyle): MapStyle {
  return {
    ...style,
    layers: style.layers.filter((l) => !('source-layer' in l && l['source-layer'] === 'pois')),
  };
}

/** Desenha o mapa fora da tela e devolve a imagem. Falha se faltar qualquer pedaço. */
async function drawMap(
  style: MapStyle,
  view: CityMapView,
  pixelRatio: number,
  signal: AbortSignal,
): Promise<Blob> {
  const { Map: MapLibreMap } = await import('maplibre-gl');
  signal.throwIfAborted();
  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  container.style.cssText = `position:fixed;top:0;left:-10000px;width:${view.width}px;height:${view.height}px`;
  document.body.append(container);
  let map: InstanceType<typeof MapLibreMap> | null = null;
  try {
    map = new MapLibreMap({
      container,
      style,
      center: [view.center.lng, view.center.lat],
      zoom: view.zoom,
      pixelRatio,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      trackResize: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    const drawing = map;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('O mapa demorou demais')),
        RENDER_TIMEOUT_MS,
      );
      signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      drawing.on('error', (event) => {
        // Ícone ou letra que falta não estraga o mapa; um pedaço de rua, sim
        if ('sourceId' in event || 'tile' in event) reject(event.error);
      });
      drawing.once('idle', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const blob = await new Promise<Blob | null>((resolve) =>
      drawing.getCanvas().toBlob(resolve, 'image/jpeg', 0.88),
    );
    if (!blob) throw new Error('Não foi possível gravar o mapa');
    return blob;
  } finally {
    map?.remove();
    container.remove();
  }
}

/**
 * Ruas de uma cidade para o livro: primeiro o mapa já baixado, que não gasta internet, se cobrir a
 * imagem toda; depois o da internet; por fim, um baixado que cubra os lugares mas deixe borda vazia.
 * Nulo quando nenhum está disponível.
 */
export async function renderStreetMap(
  view: CityMapView,
  pixelRatio: number,
  signal: AbortSignal,
): Promise<StreetMapImage | null> {
  const attempt = async (style: MapStyle, credit: string): Promise<StreetMapImage | null> => {
    try {
      return { blob: await drawMap(withoutShops(style), view, pixelRatio, signal), credit };
    } catch (err) {
      signal.throwIfAborted();
      console.warn('[bordo] mapa de ruas não abriu para o livro', err);
      return null;
    }
  };
  const fromPacks = async (packs: readonly OfflinePack[]): Promise<StreetMapImage | null> => {
    for (const { localPath } of packs) {
      const url = localPath ? await mountLocalPMTilesArchive(localPath).catch(() => null) : null;
      const image =
        url &&
        (await attempt(buildProtomapsStyle(url, 'light', 'pmtiles'), '© OpenStreetMap · Protomaps'));
      if (image) return image;
    }
    return null;
  };
  const fromInternet = async (): Promise<StreetMapImage | null> => {
    if (!navigator.onLine) return null;
    const { kind, style } = resolveMapProvider({ theme: 'light', isOnline: true });
    return attempt(
      style,
      kind === 'protomaps'
        ? '© OpenStreetMap · Protomaps'
        : '© OpenStreetMap · OpenMapTiles · OpenFreeMap',
    );
  };

  const covers = (pack: OfflinePack, points: readonly Coordinates[]) =>
    points.every((point) => isPointInBbox(point, pack.bbox));
  const packs = await db.offline_packs
    .filter(
      (p) => !p.deletedAt && p.status === 'ready' && !p.isWorldBase && covers(p, view.places),
    )
    .toArray();
  const complete = packs.filter((p) => covers(p, view.corners));
  return (
    (await fromPacks(complete)) ??
    (await fromInternet()) ??
    (await fromPacks(packs.filter((p) => !complete.includes(p))))
  );
}
