export interface ParsedGoogleMapsLink {
  name: string | null;
  lat: number | null;
  lng: number | null;
  isShortLink: boolean;
  originalUrl: string;
}

const SHORT_LINK_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
]);

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function decodePlaceName(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' ')).trim();
  } catch {
    return raw.replace(/\+/g, ' ').trim();
  }
}

/**
 * Extrai nome e coordenadas de links do Google Maps em múltiplos formatos:
 * - /place/Nome+do+Lugar/@lat,lng,zoom
 * - !3dLAT!4dLNG (coordenada exata do pino)
 * - /@lat,lng,zoom
 * - ?q=lat,lng ou ?ll=lat,lng ou ?query=lat,lng
 * - Detecta links curtos (maps.app.goo.gl / goo.gl/maps) que precisam expansão via services/tiles
 */
export function parseGoogleMapsUrl(input: string): ParsedGoogleMapsLink | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const isGoogleMapsHost =
    host === 'maps.google.com' ||
    host.endsWith('.google.com') ||
    host.includes('.google.') ||
    SHORT_LINK_HOSTS.has(host);

  if (!isGoogleMapsHost) return null;

  const isShortLink =
    host === 'maps.app.goo.gl' ||
    (host === 'goo.gl' && url.pathname.startsWith('/maps')) ||
    (host === 'g.co' && url.pathname.startsWith('/kgs'));

  if (isShortLink) {
    return {
      name: null,
      lat: null,
      lng: null,
      isShortLink: true,
      originalUrl: trimmed,
    };
  }

  let name: string | null = null;
  let lat: number | null = null;
  let lng: number | null = null;

  // 1. Nome em /place/<Nome>/
  const placeMatch = url.pathname.match(/\/place\/([^/]+)/);
  if (placeMatch?.[1]) {
    const decoded = decodePlaceName(placeMatch[1]);
    // Ignorar se o segmento /place/ for apenas coordenadas
    if (!/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(decoded)) {
      name = decoded;
    }
  }

  // 2. Preferir !3dLAT!4dLNG (coordenada precisa do lugar, mais exata que o centro da câmera /@)
  const bangMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (bangMatch?.[1] && bangMatch?.[2]) {
    const pLat = Number(bangMatch[1]);
    const pLng = Number(bangMatch[2]);
    if (isValidLatLng(pLat, pLng)) {
      lat = pLat;
      lng = pLng;
    }
  }

  // 3. Fallback: /@lat,lng,zoom
  if (lat === null || lng === null) {
    const atMatch = trimmed.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,[\d.]+[a-z]?)?/i);
    if (atMatch?.[1] && atMatch?.[2]) {
      const pLat = Number(atMatch[1]);
      const pLng = Number(atMatch[2]);
      if (isValidLatLng(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
      }
    }
  }

  // 4. Fallback: ?q=lat,lng ou ?ll=lat,lng ou ?query=lat,lng ou ?destination=lat,lng
  const queryKeys = ['q', 'll', 'query', 'destination', 'center'];
  for (const key of queryKeys) {
    const val = url.searchParams.get(key);
    if (!val) continue;
    const coordMatch = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch?.[1] && coordMatch?.[2]) {
      const pLat = Number(coordMatch[1]);
      const pLng = Number(coordMatch[2]);
      if (isValidLatLng(pLat, pLng) && (lat === null || lng === null)) {
        lat = pLat;
        lng = pLng;
      }
    } else if (!name && key === 'q') {
      // ?q=Nome+do+Lugar
      const cleaned = decodePlaceName(val);
      if (cleaned) name = cleaned;
    }
  }

  if (lat === null && lng === null && name === null) {
    return null;
  }

  return {
    name,
    lat,
    lng,
    isShortLink: false,
    originalUrl: trimmed,
  };
}
