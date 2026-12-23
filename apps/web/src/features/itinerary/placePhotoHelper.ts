import { haversineKm, newId, nowIso, type Place } from '@bordo/core';
import { db } from '@/db/database';
import i18n from '@/i18n';
import { updateRecord } from '@/db/mutations';
import { loadAllRecommendations } from '@/features/discover/catalog';

export interface FoundPlacePhoto {
  photoUrl: string;
  photoAuthor: string | null;
  photoLicense: string | null;
  wikipediaSummary: string | null;
  website: string | null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Salva uma foto enviada pelo aparelho em `file_blobs` (100% offline) e vincula ao lugar.
 */
export async function saveLocalPlacePhoto(placeId: string, file: File): Promise<string> {
  const blobId = newId();
  await db.file_blobs.put({
    id: blobId,
    mimeType: file.type || 'image/jpeg',
    fileName: file.name,
    size: file.size,
    data: file,
    localOnly: false,
    createdAt: nowIso(),
  });

  const blobPhotoUrl = `blob:${blobId}`;
  await updateRecord('places', placeId, {
    photoUrl: blobPhotoUrl,
    photoAuthor: i18n.t('capture.travelerPhoto'),
    photoLicense: null,
  });
  return blobPhotoUrl;
}

/**
 * Remove a foto vinculada a um lugar (limpando também o blob local se for foto própria).
 */
export async function clearPlacePhoto(place: Place): Promise<void> {
  if (place.photoUrl?.startsWith('blob:')) {
    const blobId = place.photoUrl.slice('blob:'.length);
    await db.file_blobs.delete(blobId);
  }
  await updateRecord('places', place.id, {
    photoUrl: null,
    photoAuthor: null,
    photoLicense: null,
  });
}

async function queryWikipediaSummary(
  lang: 'pt' | 'en',
  query: string,
): Promise<FoundPlacePhoto | null> {
  try {
    const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=3&format=json&origin=*`;
    const searchRes = await fetch(searchUrl);
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const candidates = searchData.query?.search ?? [];

    for (const cand of candidates) {
      if (!cand.title) continue;
      const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        cand.title.replace(/ /g, '_'),
      )}`;
      const sumRes = await fetch(summaryUrl);
      if (!sumRes.ok) continue;
      const sumData = (await sumRes.json()) as {
        thumbnail?: { source?: string };
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      const thumb = sumData.thumbnail?.source;
      if (thumb && !thumb.toLowerCase().endsWith('.svg.png')) {
        const rawExtract = sumData.extract?.trim() ?? '';
        let summary: string | null = null;
        if (rawExtract) {
          if (rawExtract.length <= 240) {
            summary = rawExtract;
          } else {
            const cut = rawExtract.slice(0, 240);
            const lastDot = cut.lastIndexOf('. ');
            summary =
              lastDot >= 100
                ? cut.slice(0, lastDot + 1)
                : `${cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : 240)}…`;
          }
        }
        return {
          photoUrl: thumb,
          photoAuthor: 'Wikimedia Commons',
          photoLicense: 'CC BY-SA',
          wikipediaSummary: summary,
          website: sumData.content_urls?.desktop?.page ?? null,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Tenta encontrar a foto de um lugar primeiro no catálogo offline de Descobrir
 * (por nome + proximidade <= 500 m) e depois na API pública gratuita da Wikipedia (PT -> EN).
 */
export async function findAndAttachPlacePhoto(place: Place): Promise<FoundPlacePhoto | null> {
  // 1. Tentar catálogo offline (100% sem internet)
  try {
    const catalogs = await loadAllRecommendations();
    const normPlace = normalizeText(place.name);
    for (const cat of catalogs) {
      for (const rec of cat.places) {
        if (!rec.photoUrl) continue;
        const distKm = haversineKm({ lat: place.lat, lng: place.lng }, { lat: rec.lat, lng: rec.lng });
        const normRec = normalizeText(rec.name);
        const nameMatch =
          normPlace.length >= 4 &&
          (normRec.includes(normPlace) || normPlace.includes(normRec));
        if ((distKm <= 0.15 && nameMatch) || (distKm <= 0.5 && normRec === normPlace)) {
          const found: FoundPlacePhoto = {
            photoUrl: rec.photoUrl,
            photoAuthor: rec.photoAuthor,
            photoLicense: rec.photoLicense,
            wikipediaSummary: rec.summary,
            website: rec.wikipediaUrl,
          };
          await updateRecord('places', place.id, {
            photoUrl: found.photoUrl,
            photoAuthor: found.photoAuthor,
            photoLicense: found.photoLicense,
            wikipediaSummary: place.wikipediaSummary ?? found.wikipediaSummary,
            website: place.website ?? found.website,
          });
          return found;
        }
      }
    }
  } catch {
    // Segue para Wikipedia online
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  // 2. Busca gratuita na Wikipedia (PT primeiro, depois EN)
  const searchQuery = place.city ? `${place.name} ${place.city}` : place.name;
  const found =
    (await queryWikipediaSummary('pt', searchQuery)) ??
    (await queryWikipediaSummary('en', searchQuery)) ??
    (await queryWikipediaSummary('en', place.name));

  if (!found) return null;

  await updateRecord('places', place.id, {
    photoUrl: found.photoUrl,
    photoAuthor: found.photoAuthor,
    photoLicense: found.photoLicense,
    wikipediaSummary: place.wikipediaSummary ?? found.wikipediaSummary,
    website: place.website ?? found.website,
  });

  return found;
}
