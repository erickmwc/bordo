import { isPointInBbox, type CityMapView } from '@bordo/core';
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
 * Ruas de uma cidade para o livro: primeiro o mapa já baixado, que não gasta internet; sem ele, o
 * mapa da internet. Nulo quando nenhum dos dois está disponível.
 */
export async function renderStreetMap(
  view: CityMapView,
  pixelRatio: number,
  signal: AbortSignal,
): Promise<StreetMapImage | null> {
  const packs = await db.offline_packs
    .filter(
      (p) =>
        !p.deletedAt &&
        p.status === 'ready' &&
        !p.isWorldBase &&
        view.places.every((place) => isPointInBbox(place, p.bbox)),
    )
    .toArray();
  for (const { localPath } of packs) {
    try {
      const url = localPath ? await mountLocalPMTilesArchive(localPath) : null;
      if (!url) continue;
      const blob = await drawMap(withoutShops(buildProtomapsStyle(url, 'light', 'pmtiles')), view, pixelRatio, signal);
      return { blob, credit: '© OpenStreetMap · Protomaps' };
    } catch (err) {
      signal.throwIfAborted();
      console.warn('[bordo] mapa baixado não abriu para o livro', err);
    }
  }
  if (!navigator.onLine) return null;
  try {
    const provider = resolveMapProvider({ theme: 'light', isOnline: true });
    const blob = await drawMap(withoutShops(provider.style), view, pixelRatio, signal);
    return {
      blob,
      credit:
        provider.kind === 'protomaps'
          ? '© OpenStreetMap · Protomaps'
          : '© OpenStreetMap · OpenMapTiles · OpenFreeMap',
    };
  } catch (err) {
    signal.throwIfAborted();
    console.warn('[bordo] mapa da internet não abriu para o livro', err);
    return null;
  }
}
