import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export type SheetStage = 'collapsed' | 'half' | 'full';

const STAGES: readonly SheetStage[] = ['collapsed', 'half', 'full'];
const COLLAPSED_PX = 96;
/** Barra inferior + cabeçalhos + Fita da Viagem: o painel cheio nunca os cobre */
const FULL_RESERVED_PX = 184;
const DRAG_START_PX = 6;
/** px/ms: um "peteleco" vai para a altura seguinte mesmo com pouco deslocamento */
const FLING_SPEED = 0.45;

function stageHeight(stage: SheetStage): number {
  if (stage === 'collapsed') return COLLAPSED_PX;
  if (stage === 'half') return Math.round(window.innerHeight * 0.52);
  return window.innerHeight - FULL_RESERVED_PX;
}

/** Altura em que o painel para ao soltar o dedo. `speed` positivo = para cima. */
export function resolveSheetStage(
  height: number,
  speed: number,
  heights: Record<SheetStage, number>,
): SheetStage {
  if (Math.abs(speed) >= FLING_SPEED) {
    if (speed > 0) return STAGES.find((s) => heights[s] > height) ?? 'full';
    return [...STAGES].reverse().find((s) => heights[s] < height) ?? 'collapsed';
  }
  return STAGES.reduce((best, stage) =>
    Math.abs(heights[stage] - height) < Math.abs(heights[best] - height) ? stage : best,
  );
}

/**
 * Painel deslizante do celular: arrasta pela alça com o dedo (ou mouse), e também puxando o
 * conteúdo para baixo quando ele já está no topo. O toque simples na alça continua alternando.
 */
export function useDraggableSheet(enabled: boolean): {
  stage: SheetStage;
  /** Altura em px durante o gesto; null quando o painel está parado */
  dragHeight: number | null;
  sheetRef: RefObject<HTMLElement | null>;
  handleRef: RefObject<HTMLButtonElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  onHandleClick: () => void;
} {
  const [stage, setStage] = useState<SheetStage>('half');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const suppressClickRef = useRef(false);

  const onHandleClick = useCallback(() => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setStage((prev) => (prev === 'collapsed' ? 'half' : prev === 'half' ? 'full' : 'collapsed'));
  }, []);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!enabled || !sheet) return;

    let gesture: {
      pointerId: number;
      fromHandle: boolean;
      startX: number;
      startY: number;
      startHeight: number;
      height: number;
      dragging: boolean;
      samples: Array<{ y: number; at: number }>;
    } | null = null;

    const start = (id: number, x: number, y: number, fromHandle: boolean) => {
      gesture = {
        pointerId: id,
        fromHandle,
        startX: x,
        startY: y,
        startHeight: sheet.getBoundingClientRect().height,
        height: 0,
        dragging: false,
        samples: [{ y, at: performance.now() }],
      };
    };

    /** Devolve true quando o gesto é do painel (e não rolagem ou toque). */
    const move = (x: number, y: number): boolean => {
      if (!gesture) return false;
      const dx = x - gesture.startX;
      const dy = y - gesture.startY;
      if (!gesture.dragging) {
        if (Math.abs(dy) < DRAG_START_PX && Math.abs(dx) < DRAG_START_PX) return false;
        const vertical = Math.abs(dy) > Math.abs(dx);
        const contentAtTop = (contentRef.current?.scrollTop ?? 0) <= 0;
        if (!vertical || (!gesture.fromHandle && (dy < 0 || !contentAtTop))) {
          gesture = null;
          return false;
        }
        gesture.dragging = true;
      }
      const max = stageHeight('full');
      gesture.height = Math.min(max, Math.max(COLLAPSED_PX, gesture.startHeight - dy));
      const now = performance.now();
      gesture.samples = [...gesture.samples.filter((s) => now - s.at < 100), { y, at: now }];
      setDragHeight(gesture.height);
      return true;
    };

    const end = (cancelled = false) => {
      const done = gesture;
      gesture = null;
      if (!done?.dragging) return;
      const recent = done.samples.filter((s) => performance.now() - s.at < 100);
      const first = recent[0];
      const last = recent[recent.length - 1];
      const elapsed = first && last ? last.at - first.at : 0;
      const speed = !cancelled && first && last && elapsed > 0 ? (first.y - last.y) / elapsed : 0;
      setStage(
        resolveSheetStage(done.height, speed, {
          collapsed: COLLAPSED_PX,
          half: stageHeight('half'),
          full: stageHeight('full'),
        }),
      );
      setDragHeight(null);
      if (done.fromHandle) {
        // O navegador ainda dispara um clique ao soltar: ele não pode trocar a altura de novo
        suppressClickRef.current = true;
        setTimeout(() => (suppressClickRef.current = false), 80);
      }
    };

    // Alça: eventos de ponteiro (dedo, caneta e mouse)
    const handle = handleRef.current;
    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      start(e.pointerId, e.clientX, e.clientY, true);
      handle?.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (gesture?.fromHandle && gesture.pointerId === e.pointerId) move(e.clientX, e.clientY);
    };
    const onPointerUp = () => gesture?.fromHandle && end();
    const onPointerCancel = () => gesture?.fromHandle && end(true);
    handle?.addEventListener('pointerdown', onPointerDown);
    handle?.addEventListener('pointermove', onPointerMove);
    handle?.addEventListener('pointerup', onPointerUp);
    handle?.addEventListener('pointercancel', onPointerCancel);

    // Conteúdo: só toque, e só para baixo a partir do topo; o resto continua sendo rolagem
    const onTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      if (e.touches.length !== 1) {
        if (gesture && !gesture.fromHandle) end(true);
        return;
      }
      if (
        !contentRef.current?.contains(target) ||
        // Reordenar parada, digitar e escolher têm os próprios gestos
        target.closest('[data-testid^="drag-handle-"], input, textarea, select')
      ) {
        return;
      }
      const touch = e.touches[0]!;
      start(touch.identifier, touch.clientX, touch.clientY, false);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!gesture || gesture.fromHandle) return;
      const touch = [...e.touches].find((item) => item.identifier === gesture?.pointerId);
      if (touch && move(touch.clientX, touch.clientY) && e.cancelable) e.preventDefault();
    };
    const onTouchEnd = () => gesture && !gesture.fromHandle && end();
    const onTouchCancel = () => gesture && !gesture.fromHandle && end(true);
    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    sheet.addEventListener('touchend', onTouchEnd);
    sheet.addEventListener('touchcancel', onTouchCancel);

    return () => {
      handle?.removeEventListener('pointerdown', onPointerDown);
      handle?.removeEventListener('pointermove', onPointerMove);
      handle?.removeEventListener('pointerup', onPointerUp);
      handle?.removeEventListener('pointercancel', onPointerCancel);
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
      sheet.removeEventListener('touchend', onTouchEnd);
      sheet.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [enabled]);

  return { stage, dragHeight, sheetRef, handleRef, contentRef, onHandleClick };
}
