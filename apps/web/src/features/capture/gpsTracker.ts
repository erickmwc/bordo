import { Capacitor } from '@capacitor/core';
import { BackgroundGeolocation, type Location } from '@capgo/background-geolocation';
import {
  haversineKm,
  type ImportedTrackPoint,
  type TrackPoint,
  type TrackPointSource,
} from '@bordo/core';
import { db } from '@/db/database';
import { createRecord } from '@/db/mutations';

export interface GpsTrackerSnapshot {
  active: boolean;
  tripId: string | null;
  mode: 'idle' | 'native' | 'web';
  distanceFilterMeters: number;
  pointsRecordedInSession: number;
  lastPosition: {
    lat: number;
    lng: number;
    accuracyMeters: number | null;
    recordedAt: string;
  } | null;
  error: string | null;
}

type TrackerListener = (snapshot: GpsTrackerSnapshot) => void;

const DEFAULT_DISTANCE_FILTER_METERS = 50;
const ACTIVE_TRACKING_META_KEY = 'gps_tracking_active_trip';
const LAST_NATIVE_LOG_ID_KEY = 'gps_native_last_log_id';

class TripGpsTracker {
  private listeners = new Set<TrackerListener>();
  private webWatchId: number | null = null;
  private lastSavedCoords: { lat: number; lng: number } | null = null;
  private state: GpsTrackerSnapshot = {
    active: false,
    tripId: null,
    mode: 'idle',
    distanceFilterMeters: DEFAULT_DISTANCE_FILTER_METERS,
    pointsRecordedInSession: 0,
    lastPosition: null,
    error: null,
  };

  getState(): GpsTrackerSnapshot {
    return this.state;
  }

  subscribe(listener: TrackerListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private updateState(partial: Partial<GpsTrackerSnapshot>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private async persistTrackPoint(
    tripId: string,
    point: {
      lat: number;
      lng: number;
      recordedAt: string;
      accuracyMeters: number | null;
      altitudeMeters: number | null;
      speedMps: number | null;
    },
    source: TrackPointSource,
    enforceDistanceFilter: boolean,
  ): Promise<TrackPoint | null> {
    if (enforceDistanceFilter && this.lastSavedCoords) {
      const movedMeters = haversineKm(this.lastSavedCoords, point) * 1000;
      if (movedMeters < this.state.distanceFilterMeters) {
        // Ainda assim atualizamos a última posição conhecida para cálculo de distância na tela Hoje
        this.updateState({
          lastPosition: {
            lat: point.lat,
            lng: point.lng,
            accuracyMeters: point.accuracyMeters,
            recordedAt: point.recordedAt,
          },
        });
        return null;
      }
    }

    const saved = await createRecord('track_points', {
      tripId,
      recordedAt: point.recordedAt,
      lat: Number(point.lat.toFixed(6)),
      lng: Number(point.lng.toFixed(6)),
      accuracyMeters: point.accuracyMeters !== null ? Math.round(point.accuracyMeters) : null,
      altitudeMeters: point.altitudeMeters !== null ? Math.round(point.altitudeMeters) : null,
      speedMps: point.speedMps !== null ? Number(point.speedMps.toFixed(2)) : null,
      source,
    });

    this.lastSavedCoords = { lat: saved.lat, lng: saved.lng };
    this.updateState({
      pointsRecordedInSession: this.state.pointsRecordedInSession + 1,
      lastPosition: {
        lat: saved.lat,
        lng: saved.lng,
        accuracyMeters: saved.accuracyMeters,
        recordedAt: saved.recordedAt,
      },
      error: null,
    });
    return saved;
  }

  /**
   * No Android, recolhe pontos gravados no log nativo enquanto o WebView estava suspenso.
   */
  async drainNativeLocationLog(tripId: string): Promise<number> {
    if (!Capacitor.isNativePlatform()) return 0;
    try {
      const meta = await db.sync_meta.get(LAST_NATIVE_LOG_ID_KEY);
      const afterId = meta?.value ? Number(meta.value) : 0;
      const { entries } = await BackgroundGeolocation.getLocationLog({
        afterId: Number.isFinite(afterId) ? afterId : 0,
        limit: 2000,
      });
      if (!entries || entries.length === 0) return 0;

      let imported = 0;
      let maxId = afterId;
      for (const entry of entries) {
        if (entry.id > maxId) maxId = entry.id;
        const recordedAt = entry.time
          ? new Date(entry.time).toISOString()
          : new Date().toISOString();
        const saved = await this.persistTrackPoint(
          tripId,
          {
            lat: entry.latitude,
            lng: entry.longitude,
            recordedAt,
            accuracyMeters: typeof entry.accuracy === 'number' ? entry.accuracy : null,
            altitudeMeters: entry.altitude ?? null,
            speedMps: entry.speed ?? null,
          },
          'gps',
          true,
        );
        if (saved) imported += 1;
      }

      if (maxId > afterId) {
        await db.sync_meta.put({ key: LAST_NATIVE_LOG_ID_KEY, value: String(maxId) });
        await BackgroundGeolocation.clearLocationLog({ upToId: maxId });
      }
      return imported;
    } catch {
      return 0;
    }
  }

  async start(
    tripId: string,
    options?: {
      distanceFilterMeters?: number;
      notificationTitle?: string;
      notificationMessage?: string;
    },
  ): Promise<boolean> {
    if (this.state.active && this.state.tripId === tripId) {
      return true;
    }
    if (this.state.active) {
      await this.stop();
    }

    const distanceFilterMeters = options?.distanceFilterMeters ?? DEFAULT_DISTANCE_FILTER_METERS;
    this.lastSavedCoords = null;

    if (Capacitor.isNativePlatform()) {
      try {
        await BackgroundGeolocation.start(
          {
            backgroundTitle: options?.notificationTitle ?? 'Bordo · Rastreio da viagem',
            backgroundMessage:
              options?.notificationMessage ??
              'Gravando sua trilha de forma econômica (filtro de 50 m). Toque para abrir.',
            requestPermissions: true,
            stale: false,
            distanceFilter: distanceFilterMeters,
            networkFallback: true,
            locationLog: true,
          },
          (location?: Location, error?: { message?: string; code?: string }) => {
            if (error) {
              this.updateState({
                error: error.message || 'Não foi possível obter a localização no aparelho.',
              });
              return;
            }
            if (!location) return;
            const recordedAt = location.time
              ? new Date(location.time).toISOString()
              : new Date().toISOString();
            void this.persistTrackPoint(
              tripId,
              {
                lat: location.latitude,
                lng: location.longitude,
                recordedAt,
                accuracyMeters: typeof location.accuracy === 'number' ? location.accuracy : null,
                altitudeMeters: location.altitude ?? null,
                speedMps: location.speed ?? null,
              },
              'gps',
              false,
            );
          },
        );

        await db.sync_meta.put({ key: ACTIVE_TRACKING_META_KEY, value: tripId });
        this.updateState({
          active: true,
          tripId,
          mode: 'native',
          distanceFilterMeters,
          pointsRecordedInSession: 0,
          error: null,
        });
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Erro ao iniciar rastreio GPS em segundo plano.';
        this.updateState({ active: false, mode: 'idle', error: msg });
        return false;
      }
    }

    // Fallback Web / PWA usando Geolocation API do navegador
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.updateState({
        active: false,
        mode: 'idle',
        error: 'Este navegador não disponibiliza GPS. Use a simulação ou importe um arquivo GPX/JSON.',
      });
      return false;
    }

    this.webWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const recordedAt = pos.timestamp
          ? new Date(pos.timestamp).toISOString()
          : new Date().toISOString();
        void this.persistTrackPoint(
          tripId,
          {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            recordedAt,
            accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
            altitudeMeters: pos.coords.altitude ?? null,
            speedMps: pos.coords.speed ?? null,
          },
          'gps',
          true,
        );
      },
      (geoErr) => {
        this.updateState({
          error:
            geoErr.code === geoErr.PERMISSION_DENIED
              ? 'Permissão de localização recusada no navegador.'
              : 'Aguardando sinal de localização do navegador.',
        });
      },
      {
        enableHighAccuracy: true,
        maximumAge: 15_000,
        timeout: 20_000,
      },
    );

    await db.sync_meta.put({ key: ACTIVE_TRACKING_META_KEY, value: tripId });
    this.updateState({
      active: true,
      tripId,
      mode: 'web',
      distanceFilterMeters,
      pointsRecordedInSession: 0,
      error: null,
    });
    return true;
  }

  async stop(): Promise<void> {
    const activeTripId = this.state.tripId;
    if (this.state.mode === 'native' && Capacitor.isNativePlatform()) {
      try {
        await BackgroundGeolocation.stop();
        if (activeTripId) {
          await this.drainNativeLocationLog(activeTripId);
        }
      } catch {
        // Ignorar erro caso já esteja parado
      }
    } else if (this.webWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.webWatchId);
      this.webWatchId = null;
    }

    await db.sync_meta.delete(ACTIVE_TRACKING_META_KEY);
    this.updateState({
      active: false,
      tripId: null,
      mode: 'idle',
      error: null,
    });
  }
}

export const gpsTracker = new TripGpsTracker();

/**
 * Grava em lote pontos de trilha importados (GPX/JSON) ou simulados no Dexie local.
 */
export async function saveImportedTrackPoints(
  tripId: string,
  points: readonly ImportedTrackPoint[],
  source: TrackPointSource = 'imported',
): Promise<TrackPoint[]> {
  const saved: TrackPoint[] = [];
  for (const pt of points) {
    const record = await createRecord('track_points', {
      tripId,
      recordedAt: pt.recordedAt,
      lat: Number(pt.lat.toFixed(6)),
      lng: Number(pt.lng.toFixed(6)),
      accuracyMeters: pt.accuracyMeters,
      altitudeMeters: pt.altitudeMeters,
      speedMps: pt.speedMps,
      source,
    });
    saved.push(record);
  }
  return saved;
}
