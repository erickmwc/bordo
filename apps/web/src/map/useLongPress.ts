import type { MapLayerMouseEvent, MapLayerTouchEvent } from 'react-map-gl/maplibre';
import { useCallback, useEffect, useMemo, useRef } from 'react';

const HOLD_MS = 600;
/** O dedo parado treme alguns pixels; acima disso a pessoa está movendo o mapa */
const MOVE_TOLERANCE_PX = 10;
/** Janela em que um `contextmenu` ainda é eco do toque, e não botão direito do mouse */
const TOUCH_ECHO_MS = 1200;

/**
 * Toque longo com UM dedo parado (ou botão direito no computador) para criar uma parada.
 * Um segundo dedo, arrastar, zoom ou rotação cancelam. Antes, o segundo dedo criava outro
 * cronômetro e o primeiro ficava solto, abrindo "Adicionar ao roteiro" no meio do zoom.
 */
export function useMapLongPress(
  onLongPress: ((coords: { lat: number; lng: number }) => void) | undefined,
) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const lastTouchAt = useRef(-Infinity);
  const callback = useRef(onLongPress);
  useEffect(() => {
    callback.current = onLongPress;
  }, [onLongPress]);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  return useMemo(
    () => ({
      onContextMenu: (e: MapLayerMouseEvent) => {
        e.preventDefault();
        // No Android o toque longo também dispara `contextmenu`: o cronômetro já cuida dele
        if (performance.now() - lastTouchAt.current < TOUCH_ECHO_MS) return;
        callback.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      },
      onTouchStart: (e: MapLayerTouchEvent) => {
        cancel();
        lastTouchAt.current = performance.now();
        if (!callback.current || e.originalEvent.touches.length !== 1) return;
        // Segurar um pino não é escolher um ponto do mapa
        if ((e.originalEvent.target as HTMLElement).closest?.('.maplibregl-marker')) return;
        const { lat, lng } = e.lngLat;
        origin.current = { x: e.point.x, y: e.point.y };
        timer.current = setTimeout(() => {
          cancel();
          lastTouchAt.current = performance.now();
          callback.current?.({ lat, lng });
        }, HOLD_MS);
      },
      onTouchMove: (e: MapLayerTouchEvent) => {
        lastTouchAt.current = performance.now();
        const from = origin.current;
        if (!from) return;
        const moved = Math.hypot(e.point.x - from.x, e.point.y - from.y);
        if (e.originalEvent.touches.length !== 1 || moved > MOVE_TOLERANCE_PX) cancel();
      },
      onTouchEnd: () => {
        lastTouchAt.current = performance.now();
        cancel();
      },
      onTouchCancel: cancel,
      onZoomStart: cancel,
      onRotateStart: cancel,
      onPitchStart: cancel,
    }),
    [cancel],
  );
}
