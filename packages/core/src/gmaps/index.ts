export interface ParsedGoogleMapsLink {
  name: string | null;
  lat: number | null;
  lng: number | null;
  isShortLink: boolean;
  originalUrl: string;
}

const SHORT_LINK_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl', 'g.co']);

/** `google.com`, `google.com.br`, `google.co.uk`... e subdomínios; nunca `google.algo-falso.com`. */
const GOOGLE_HOST = /^(?:[a-z0-9-]+\.)*google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/;

/**
 * Primeiro endereço http(s) de um texto. Ao compartilhar pelo celular, Maps e Airbnb mandam o nome
 * do lugar junto com o link.
 */
export function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"]+/i)?.[0].replace(/[).,;]+$/, '');
  if (!match) return null;
  try {
    return new URL(match).toString();
  } catch {
    return null;
  }
}

/** Nome do país em inglês, que o Google entende em qualquer idioma ("Malta", "Czechia"). */
function countryNameForMaps(countryCode: string | null | undefined): string | null {
  if (!countryCode || !/^[a-z]{2}$/i.test(countryCode)) return null;
  const code = countryCode.toUpperCase();
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
}

/** Acrescenta região e país, a não ser que já sejam uma das partes: "Malta" em "Malta Maritime Museum" não é o país. */
function appendArea(query: string, areas: ReadonlyArray<string | null | undefined>): string {
  const parts = query.split(',').map((p) => p.trim());
  for (const area of areas) {
    const text = area?.trim();
    if (text && !parts.some((p) => p.toLowerCase() === text.toLowerCase())) parts.push(text);
  }
  return parts.join(', ');
}

/**
 * Link que abre a ficha do lugar no Google Maps. Buscar por nome + endereço + cidade + país cai no
 * lugar certo ("Rabat" sozinho abre a capital do Marrocos); só as coordenadas abririam um pino solto, e
 * as dos guias podem ser aproximadas. `mapsArea` é a região, só onde a cidade tem homônima no país.
 *
 * Devolve `null` quando a posição está fora da cerca da cidade (`outsideFence`, decidido ao compilar o
 * guia): melhor nenhum link que um errado. O link colado pelo viajante vale sempre.
 */
export function buildGoogleMapsPlaceUrl(place: {
  name: string;
  localName?: string | null;
  address?: string | null;
  city?: string | null;
  lat: number;
  lng: number;
  source?: string;
  website?: string | null;
  mapsUrl?: string | null;
  countryCode?: string | null;
  mapsArea?: string | null;
  outsideFence?: boolean;
}): string | null {
  const saved = place.mapsUrl ?? (place.source === 'google_link' ? place.website : null);
  if (saved && parseGoogleMapsUrl(saved)) return saved;

  if (place.outsideFence) return null;

  // Ponto marcado à mão no mapa: o nome foi inventado pelo viajante, só a posição vale
  const query =
    place.address || place.city
      ? appendArea(joinAddress([place.localName || place.name, place.address, place.city]), [
          place.mapsArea,
          countryNameForMaps(place.countryCode),
        ])
      : `${place.lat},${place.lng}`;
  return buildGoogleMapsSearchUrl(query);
}

export function buildGoogleMapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Junta as partes com vírgula, sem repetir a que já aparece nas anteriores. */
export function joinAddress(parts: ReadonlyArray<string | null | undefined>): string {
  return parts.reduce<string>((acc, part) => {
    const text = part?.trim();
    if (!text || acc.toLowerCase().includes(text.toLowerCase())) return acc;
    return acc ? `${acc}, ${text}` : text;
  }, '');
}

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
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!GOOGLE_HOST.test(host) && !SHORT_LINK_HOSTS.has(host)) return null;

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
