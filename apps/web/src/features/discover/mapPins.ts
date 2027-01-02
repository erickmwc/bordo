import type { PlaceKind } from './placeKinds';

/** Desenhos de 24 × 24 do lucide, os mesmos ícones do resto do app. */
const KIND_ICONS: Record<PlaceKind, string> = {
  sights:
    'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  museums: 'M3 22h18 M6 18v-7 M10 18v-7 M14 18v-7 M18 18v-7 M12 2l8 5H4z',
  nature: 'M12 22v-3 M12 2l5 7h-3l4 5h-3l3 5H6l3-5H6l4-5H7z',
  food: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2 M7 2v20 M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7',
  experiences:
    'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z M13 5v2 M13 17v2 M13 11v2',
};

export const KIND_COLORS: Record<PlaceKind, string> = {
  sights: '#c9552c',
  museums: '#3b6ea5',
  nature: '#23877b',
  food: '#a66a0c',
  experiences: '#8c4a6b',
};

export const CITY_COLOR = '#1c2a30';
export const TRIP_COLOR = '#c9552c';

const PIXEL_RATIO = 2;

interface PinImage {
  data: ImageData;
  pixelRatio: number;
}

function drawDisc(size: number, color: string, icon?: string): PinImage | null {
  const canvas = document.createElement('canvas');
  canvas.width = size * PIXEL_RATIO;
  canvas.height = size * PIXEL_RATIO;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);

  const center = size / 2;
  const border = icon ? 2 : 2.5;
  ctx.shadowColor = 'rgba(28, 42, 48, 0.35)';
  ctx.shadowBlur = 3 * PIXEL_RATIO;
  ctx.shadowOffsetY = PIXEL_RATIO;
  ctx.fillStyle = '#fffdf8';
  ctx.beginPath();
  ctx.arc(center, center, center - 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(center, center, center - 3 - border, 0, Math.PI * 2);
  ctx.fill();

  if (icon) {
    const scale = (size * 0.44) / 24;
    ctx.translate(center - 12 * scale, center - 12 * scale);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#fffdf8';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(icon));
  }
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: PIXEL_RATIO };
}

/** Imagem de um marcador pelo nome que os estilos do mapa usam ("pin-food", "city-trip"…). */
export function createPinImage(id: string): PinImage | null {
  if (id === 'city') return drawDisc(18, CITY_COLOR);
  if (id === 'city-trip') return drawDisc(22, TRIP_COLOR);
  const match = /^pin-([a-z]+)(-selected)?$/.exec(id);
  const kind = match?.[1] as PlaceKind | undefined;
  if (!kind || !(kind in KIND_ICONS)) return null;
  return drawDisc(match?.[2] ? 52 : 36, KIND_COLORS[kind], KIND_ICONS[kind]);
}
