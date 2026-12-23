import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  APP_CONFIG,
  createSyncMetadata,
  extractFirstUrl,
  nowIso,
  parseGoogleMapsUrl,
  type Place,
  type PlaceCategory,
} from '@bordo/core';
import { TILES_SERVICE_URL } from '@/config/services';
import { db, getCurrentActorId } from '@/db/database';
import { createRecord } from '@/db/mutations';

export interface GeocodingResult {
  id?: string;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  city: string | null;
  countryCode: string | null;
  category: PlaceCategory;
  source: Place['source'];
  osmId: string | null;
  fromCache: boolean;
}

const APP_CONTACT = import.meta.env.VITE_APP_CONTACT?.trim() || 'contato@bordo.local';

// Controle global de taxa: no máximo 1 requisição externa por segundo (política Nominatim/Photon)
let lastExternalRequestAt = 0;

export async function throttleOnePerSecond(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastExternalRequestAt;
  if (elapsed < 1050) {
    await new Promise((resolve) => setTimeout(resolve, 1050 - elapsed));
  }
  lastExternalRequestAt = Date.now();
}

export function normalizeQuery(q: string): string {
  return q
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function mapOsmToCategory(osmKey?: string, osmValue?: string): PlaceCategory {
  if (osmValue === 'museum') return 'museum';
  if (osmValue === 'monument' || osmValue === 'castle' || osmValue === 'memorial') return 'monument';
  if (osmValue === 'park' || osmValue === 'garden') return 'park';
  if (osmValue === 'viewpoint') return 'viewpoint';
  if (osmValue === 'place_of_worship' || osmValue === 'church' || osmValue === 'cathedral')
    return 'church';
  if (osmValue === 'restaurant' || osmValue === 'fast_food') return 'restaurant';
  if (osmValue === 'cafe' || osmValue === 'bakery') return 'cafe';
  if (osmValue === 'hotel' || osmValue === 'hostel' || osmValue === 'guest_house') return 'lodging';
  if (osmKey === 'railway' || osmValue === 'station' || osmValue === 'bus_station' || osmValue === 'aerodrome')
    return 'transport';
  return 'attraction';
}

/**
 * Busca lugares primeiro no cache permanente local (`places` no Dexie).
 * Só vai à rede (Photon -> fallback Nominatim) se houver internet e o termo ainda não tiver cache suficiente.
 */
export async function searchPlaces(
  query: string,
  options?: { biasLat?: number; biasLng?: number; limit?: number },
): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const norm = normalizeQuery(trimmed);
  const limit = options?.limit ?? 8;

  // 1. Consulta local permanente no Dexie (nunca vai à rede se já houve consulta igual ou match local forte)
  const allLocal = await db.places.filter((p) => !p.deletedAt).toArray();
  const exactCacheHits = allLocal.filter(
    (p) =>
      p.searchKeys.includes(norm) ||
      normalizeQuery(p.name).includes(norm) ||
      normalizeQuery(p.city ?? '').includes(norm),
  );

  // Se já existe um hit exato de query anterior em cache OU estamos offline, retornar sem chamar a rede
  const hasExactQueryCached = exactCacheHits.some((p) => p.searchKeys.includes(`q:${norm}`));
  if (hasExactQueryCached || !navigator.onLine) {
    return exactCacheHits.slice(0, limit).map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      address: p.address,
      city: p.city,
      countryCode: p.countryCode,
      category: p.category,
      source: p.source,
      osmId: p.osmId,
      fromCache: true,
    }));
  }

  // 2. Rede: Photon primário, Nominatim como reserva, respeitando 1 req/s
  let remoteResults: GeocodingResult[] = [];
  try {
    await throttleOnePerSecond();
    remoteResults = await searchPhoton(trimmed, options?.biasLat, options?.biasLng, limit);
  } catch {
    try {
      await throttleOnePerSecond();
      remoteResults = await searchNominatim(trimmed, limit);
    } catch {
      remoteResults = [];
    }
  }

  // 3. Persistir permanentemente no cache `places`
  const actorId = await getCurrentActorId();
  const ts = nowIso();
  const persisted: GeocodingResult[] = [];

  for (const res of remoteResults) {
    const existing = res.osmId
      ? await db.places.where('osmId').equals(res.osmId).first()
      : undefined;

    const searchKeys = Array.from(
      new Set([
        ...(existing?.searchKeys ?? []),
        `q:${norm}`,
        normalizeQuery(res.name),
        ...(res.city ? [normalizeQuery(res.city)] : []),
      ]),
    );

    if (existing) {
      await db.places.update(existing.id, { searchKeys, updatedAt: ts });
      persisted.push({ ...res, id: existing.id, fromCache: false });
    } else {
      const place: Place = {
        ...createSyncMetadata(actorId, ['name', 'lat', 'lng', 'source'], ts),
        name: res.name,
        lat: res.lat,
        lng: res.lng,
        address: res.address,
        city: res.city,
        countryCode: res.countryCode,
        category: res.category,
        source: res.source,
        osmId: res.osmId,
        wikidataId: null,
        openingHours: null,
        website: null,
        wikipediaSummary: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
        popularity: 0,
        searchKeys,
      };
      await db.places.put(place);
      persisted.push({ ...res, id: place.id, fromCache: false });
    }
  }

  // Combinar cache local + novos resultados remotos sem duplicar
  const seen = new Set(persisted.map((r) => r.id));
  for (const local of exactCacheHits) {
    if (!seen.has(local.id)) {
      persisted.push({
        id: local.id,
        name: local.name,
        lat: local.lat,
        lng: local.lng,
        address: local.address,
        city: local.city,
        countryCode: local.countryCode,
        category: local.category,
        source: local.source,
        osmId: local.osmId,
        fromCache: true,
      });
    }
  }

  return persisted.slice(0, limit);
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    city?: string;
    street?: string;
    housenumber?: string;
    country?: string;
    countrycode?: string;
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
  };
}

export async function searchPhoton(
  query: string,
  biasLat?: number,
  biasLng?: number,
  limit = 8,
  osmTags: readonly string[] = [],
): Promise<GeocodingResult[]> {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(limit));
  for (const tag of osmTags) url.searchParams.append('osm_tag', tag);
  if (biasLat !== undefined && biasLng !== undefined) {
    url.searchParams.set('lat', String(biasLat));
    url.searchParams.set('lon', String(biasLng));
  }

  const res = await fetch(url.toString(), {
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
  const data = (await res.json()) as { features?: PhotonFeature[] };

  return (data.features ?? [])
    .filter((f) => f.geometry?.coordinates?.length === 2)
    .map((f) => {
      const [lng, lat] = f.geometry.coordinates;
      const p = f.properties;
      const addrParts = [p.street, p.housenumber, p.city, p.country].filter(Boolean);
      return {
        name: p.name || p.city || p.street || query,
        lat,
        lng,
        address: addrParts.length > 0 ? addrParts.join(', ') : null,
        city: p.city ?? null,
        countryCode: p.countrycode ? p.countrycode.toUpperCase().slice(0, 2) : null,
        category: mapOsmToCategory(p.osm_key, p.osm_value),
        source: 'photon' as const,
        osmId: p.osm_id ? `${p.osm_type ?? 'N'}${p.osm_id}` : null,
        fromCache: false,
      };
    });
}

interface NominatimItem {
  osm_id?: number;
  osm_type?: string;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  class?: string;
  type?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    country_code?: string;
  };
}

async function searchNominatim(query: string, limit = 6): Promise<GeocodingResult[]> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', String(limit));
  // Identificação conforme política do Nominatim (browser bloqueia header User-Agent customizado, então incluímos email de contato)
  url.searchParams.set('email', APP_CONTACT);

  const res = await fetch(url.toString(), {
    headers: {
      Accept: 'application/json',
      'Accept-Language': APP_CONFIG.defaultLocale,
    },
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const items = (await res.json()) as NominatimItem[];

  return items.map((item) => ({
    name: item.name || item.display_name.split(',')[0] || query,
    lat: Number(item.lat),
    lng: Number(item.lon),
    address: item.display_name,
    city: item.address?.city ?? item.address?.town ?? item.address?.village ?? null,
    countryCode: item.address?.country_code
      ? item.address.country_code.toUpperCase().slice(0, 2)
      : null,
    category: mapOsmToCategory(item.class, item.type),
    source: 'nominatim' as const,
    osmId: item.osm_id ? `${item.osm_type ?? 'node'}:${item.osm_id}` : null,
    fromCache: false,
  }));
}

/** Link curto (`maps.app.goo.gl`) que não deu para abrir: o navegador não deixa o app segui-lo. */
export class ShortLinkError extends Error {}

/** Link do Google Maps contido no texto, ou `null` se não houver. */
export function readGoogleMapsLink(text: string): string | null {
  const url = extractFirstUrl(text);
  return url && parseGoogleMapsUrl(url) ? url : null;
}

/** Link final de um link curto, ou `null` se não der para segui-lo neste aparelho. */
async function followShortLink(url: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    // No app Android a requisição é nativa: não há a trava do navegador
    const res = await CapacitorHttp.get({ url }).catch(() => null);
    if (!res?.url) return null;
    // Na Europa o Google pode interpor a tela de cookies, com o destino em `continue`
    return new URL(res.url).searchParams.get('continue') ?? res.url;
  }
  if (!TILES_SERVICE_URL) return null;
  const res = await fetch(`${TILES_SERVICE_URL}/resolve?url=${encodeURIComponent(url)}`).catch(
    () => null,
  );
  const json = res?.ok
    ? ((await res.json().catch(() => null)) as { resolvedUrl?: string } | null)
    : null;
  return json?.resolvedUrl ?? null;
}

/**
 * Nome e posição de um link do Google Maps, ou `null` se ele não trouxer a posição.
 * Lança `ShortLinkError` quando é um link curto que não dá para abrir aqui.
 */
export async function resolveGoogleMapsLink(
  text: string,
): Promise<{ name: string | null; lat: number; lng: number; originalUrl: string } | null> {
  const url = extractFirstUrl(text);
  let parsed = url ? parseGoogleMapsUrl(url) : null;
  if (!url || !parsed) return null;

  if (parsed.isShortLink) {
    const finalUrl = await followShortLink(url);
    parsed = finalUrl ? parseGoogleMapsUrl(finalUrl) : null;
    if (!parsed || parsed.isShortLink) throw new ShortLinkError();
  }
  if (parsed.lat === null || parsed.lng === null) return null;
  return { name: parsed.name, lat: parsed.lat, lng: parsed.lng, originalUrl: url };
}

/** Cria o lugar de um link do Google Maps e o devolve; `null` se o link não trouxer a posição. */
export async function resolveAndSaveGoogleMapsPlace(rawUrl: string): Promise<Place | null> {
  const parsed = await resolveGoogleMapsLink(rawUrl);
  if (!parsed) return null;

  const name = parsed.name || `Local (${parsed.lat.toFixed(4)}, ${parsed.lng.toFixed(4)})`;
  return createRecord('places', {
    name,
    lat: parsed.lat,
    lng: parsed.lng,
    address: null,
    city: null,
    countryCode: null,
    category: 'attraction',
    source: 'google_link',
    osmId: null,
    wikidataId: null,
    openingHours: null,
    website: parsed.originalUrl,
    wikipediaSummary: null,
    photoUrl: null,
    photoAuthor: null,
    photoLicense: null,
    popularity: 0,
    searchKeys: [normalizeQuery(name)],
  });
}
