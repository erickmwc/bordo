import exifr from 'exifr';
import {
  matchPhotoToStep,
  newId,
  nowIso,
  toLocalIsoString,
  type PhotoExifSource,
  type TripPhoto,
  type TripStep,
} from '@bordo/core';
import { db } from '@/db/database';
import { createRecord } from '@/db/mutations';

export interface ParsedPhotoExif {
  takenAt: string;
  lat: number | null;
  lng: number | null;
  exifSource: PhotoExifSource;
}

/**
 * O EXIF guarda a hora que o relógio da câmera mostrava. O fuso só vem em celulares mais novos
 * (`OffsetTimeOriginal`); sem ele, vale o fuso deste aparelho, mas a hora de parede é preservada.
 */
export function normalizeExifDate(raw: unknown, offset: unknown): string | null {
  const parsed =
    raw instanceof Date
      ? raw
      : new Date(String(raw ?? '').trim().replace(/^(\d{4}):(\d{2}):(\d{2})[ T]/, '$1-$2-$3T'));
  if (Number.isNaN(parsed.getTime())) return null;
  const local = toLocalIsoString(parsed);
  return typeof offset === 'string' && /^[+-]\d{2}:\d{2}$/.test(offset.trim())
    ? `${local.slice(0, 23)}${offset.trim()}`
    : local;
}

function middayOf(date: string): string {
  return toLocalIsoString(new Date(`${date}T12:00:00`));
}

/**
 * Lê metadados EXIF (data/hora e GPS) 100% localmente no aparelho usando `exifr`,
 * sem enviar a imagem para nenhum servidor.
 */
export async function readPhotoExifLocally(
  file: File,
  fallbackDate?: string,
): Promise<ParsedPhotoExif> {
  try {
    const parsed = (await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      translateValues: false,
      reviveValues: true,
    })) as Record<string, unknown> | null | undefined;

    let lat: number | null =
      typeof parsed?.['latitude'] === 'number' && Number.isFinite(parsed['latitude'])
        ? Number(parsed['latitude'].toFixed(6))
        : null;
    let lng: number | null =
      typeof parsed?.['longitude'] === 'number' && Number.isFinite(parsed['longitude'])
        ? Number(parsed['longitude'].toFixed(6))
        : null;

    if (lat === null || lng === null) {
      try {
        const gpsOnly = await exifr.gps(file);
        if (
          gpsOnly &&
          typeof gpsOnly.latitude === 'number' &&
          typeof gpsOnly.longitude === 'number' &&
          Number.isFinite(gpsOnly.latitude) &&
          Number.isFinite(gpsOnly.longitude)
        ) {
          lat = Number(gpsOnly.latitude.toFixed(6));
          lng = Number(gpsOnly.longitude.toFixed(6));
        }
      } catch {
        // Sem bloco GPS no EXIF
      }
    }

    const exifIso =
      normalizeExifDate(parsed?.['DateTimeOriginal'], parsed?.['OffsetTimeOriginal']) ??
      normalizeExifDate(parsed?.['CreateDate'], parsed?.['OffsetTimeDigitized']) ??
      normalizeExifDate(parsed?.['ModifyDate'], parsed?.['OffsetTime']);

    if (exifIso || (lat !== null && lng !== null)) {
      const takenAt =
        exifIso ??
        (fallbackDate
          ? middayOf(fallbackDate)
          : file.lastModified
            ? toLocalIsoString(new Date(file.lastModified))
            : toLocalIsoString(new Date()));
      return {
        takenAt,
        lat,
        lng,
        exifSource: 'exif',
      };
    }
  } catch {
    // Arquivo sem EXIF legível — cai para fallback seguro
  }

  const takenAt = fallbackDate
    ? middayOf(fallbackDate)
    : file.lastModified
      ? toLocalIsoString(new Date(file.lastModified))
      : toLocalIsoString(new Date());

  return {
    takenAt,
    lat: null,
    lng: null,
    exifSource: 'file_mtime',
  };
}

/**
 * Importa uma ou mais fotos localmente (100% offline), grava os arquivos em `file_blobs`,
 * lê os metadados EXIF e encaixa automaticamente nos Passos da viagem.
 */
export async function importPhotosWithExif(params: {
  tripId: string;
  files: readonly File[];
  steps: readonly TripStep[];
  fallbackDate?: string;
}): Promise<Array<{ photo: TripPhoto; matchedStepId: string | null }>> {
  const { tripId, files, steps, fallbackDate } = params;
  const results: Array<{ photo: TripPhoto; matchedStepId: string | null }> = [];

  for (const file of files) {
    const exif = await readPhotoExifLocally(file, fallbackDate);
    const match = matchPhotoToStep(
      { takenAt: exif.takenAt, lat: exif.lat, lng: exif.lng },
      steps,
    );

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

    const photo = await createRecord('photos', {
      tripId,
      stepId: match?.stepId ?? null,
      takenAt: exif.takenAt,
      lat: exif.lat,
      lng: exif.lng,
      blobId,
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      fileSize: file.size,
      localPath: '',
      remoteFile: null,
      caption: '',
      exifSource: exif.exifSource,
    });

    results.push({ photo, matchedStepId: match?.stepId ?? null });
  }

  return results;
}
