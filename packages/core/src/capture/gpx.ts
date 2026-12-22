import { toLocalIsoString } from '../intl/time.js';

export interface ImportedTrackPoint {
  recordedAt: string;
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  altitudeMeters: number | null;
  speedMps: number | null;
}

function parseNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseGpxXml(xml: string): ImportedTrackPoint[] {
  const points: ImportedTrackPoint[] = [];
  const trkptRegex = /<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/gi;
  let match: RegExpExecArray | null;
  const fallbackBaseMs = Date.now();
  let index = 0;

  while ((match = trkptRegex.exec(xml)) !== null) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const latMatch = attrs.match(/\blat=["']([^"']+)["']/i);
    const lonMatch = attrs.match(/\blon=["']([^"']+)["']/i);
    if (!latMatch?.[1] || !lonMatch?.[1]) continue;

    const lat = Number(latMatch[1]);
    const lng = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const timeMatch = body.match(/<time>\s*([^<]+?)\s*<\/time>/i);
    const eleMatch = body.match(/<ele>\s*([^<]+?)\s*<\/ele>/i);
    const hdopMatch = body.match(/<hdop>\s*([^<]+?)\s*<\/hdop>/i);

    const recordedAt =
      timeMatch?.[1] && !Number.isNaN(new Date(timeMatch[1]).getTime())
        ? timeMatch[1].trim()
        : new Date(fallbackBaseMs + index * 60_000).toISOString();

    points.push({
      recordedAt,
      lat,
      lng,
      altitudeMeters: parseNumberOrNull(eleMatch?.[1]),
      accuracyMeters: hdopMatch?.[1] ? parseNumberOrNull(Number(hdopMatch[1]) * 5) : null,
      speedMps: null,
    });
    index += 1;
  }

  return points;
}

function normalizeJsonArray(items: unknown[]): ImportedTrackPoint[] {
  const points: ImportedTrackPoint[] = [];
  const fallbackBaseMs = Date.now();

  for (let idx = 0; idx < items.length; idx += 1) {
    const raw = items[idx];
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const lat = parseNumberOrNull(obj['lat'] ?? obj['latitude']);
    const lng = parseNumberOrNull(obj['lng'] ?? obj['lon'] ?? obj['longitude']);
    if (lat === null || lng === null) continue;

    const timeCandidate = obj['recordedAt'] ?? obj['time'] ?? obj['timestamp'];
    let recordedAt: string;
    if (typeof timeCandidate === 'string' && !Number.isNaN(new Date(timeCandidate).getTime())) {
      recordedAt = timeCandidate;
    } else if (typeof timeCandidate === 'number' && Number.isFinite(timeCandidate)) {
      recordedAt = new Date(timeCandidate).toISOString();
    } else {
      recordedAt = new Date(fallbackBaseMs + idx * 60_000).toISOString();
    }

    points.push({
      recordedAt,
      lat,
      lng,
      accuracyMeters: parseNumberOrNull(obj['accuracyMeters'] ?? obj['accuracy']),
      altitudeMeters: parseNumberOrNull(obj['altitudeMeters'] ?? obj['altitude'] ?? obj['ele']),
      speedMps: parseNumberOrNull(obj['speedMps'] ?? obj['speed']),
    });
  }
  return points;
}

/**
 * Faz o parse 100% local de trilhas GPS nos formatos GPX (XML) ou JSON (array, `{ points: [...] }`
 * ou GeoJSON FeatureCollection/LineString).
 */
export function parseTrackImport(content: string): ImportedTrackPoint[] {
  const trimmed = content.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('<')) {
    return parseGpxXml(trimmed);
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return normalizeJsonArray(parsed);
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj['points'])) {
        return normalizeJsonArray(obj['points']);
      }
      if (Array.isArray(obj['trackPoints'])) {
        return normalizeJsonArray(obj['trackPoints']);
      }
      if (obj['type'] === 'FeatureCollection' && Array.isArray(obj['features'])) {
        const points: ImportedTrackPoint[] = [];
        const baseMs = Date.now();
        let idx = 0;
        for (const feat of obj['features']) {
          if (!feat || typeof feat !== 'object') continue;
          const f = feat as Record<string, unknown>;
          const geom = f['geometry'] as Record<string, unknown> | undefined;
          const props = (f['properties'] as Record<string, unknown> | undefined) ?? {};
          if (!geom) continue;
          if (geom['type'] === 'Point' && Array.isArray(geom['coordinates'])) {
            const [lng, lat, ele] = geom['coordinates'] as unknown[];
            const pLat = parseNumberOrNull(lat);
            const pLng = parseNumberOrNull(lng);
            if (pLat !== null && pLng !== null) {
              const tVal = props['recordedAt'] ?? props['time'];
              points.push({
                recordedAt:
                  typeof tVal === 'string' && !Number.isNaN(new Date(tVal).getTime())
                    ? tVal
                    : new Date(baseMs + idx * 60_000).toISOString(),
                lat: pLat,
                lng: pLng,
                altitudeMeters: parseNumberOrNull(ele),
                accuracyMeters: parseNumberOrNull(props['accuracyMeters']),
                speedMps: parseNumberOrNull(props['speedMps']),
              });
              idx += 1;
            }
          } else if (geom['type'] === 'LineString' && Array.isArray(geom['coordinates'])) {
            const times = Array.isArray(props['coordTimes']) ? props['coordTimes'] : [];
            for (let c = 0; c < geom['coordinates'].length; c += 1) {
              const coord = geom['coordinates'][c];
              if (!Array.isArray(coord)) continue;
              const pLng = parseNumberOrNull(coord[0]);
              const pLat = parseNumberOrNull(coord[1]);
              if (pLat === null || pLng === null) continue;
              const tVal = times[c];
              points.push({
                recordedAt:
                  typeof tVal === 'string' && !Number.isNaN(new Date(tVal).getTime())
                    ? tVal
                    : new Date(baseMs + idx * 60_000).toISOString(),
                lat: pLat,
                lng: pLng,
                altitudeMeters: parseNumberOrNull(coord[2]),
                accuracyMeters: null,
                speedMps: null,
              });
              idx += 1;
            }
          }
        }
        return points;
      }
    }
  } catch {
    return [];
  }

  return [];
}

/**
 * Gera uma trilha GPS simulada realista em torno de um ponto-alvo (para ensaios no navegador
 * antes da viagem): caminhada de aproximação, permanência de ~45 minutos dentro de 150 m
 * (garantindo detecção de Passo) e deslocamento de saída.
 */
export function generateSimulatedStayTrack(params: {
  date: string;
  targetLat: number;
  targetLng: number;
  startHour?: number;
  stayMinutes?: number;
  tzOffset?: string;
}): ImportedTrackPoint[] {
  const {
    date,
    targetLat,
    targetLng,
    startHour = 10,
    stayMinutes = 45,
    tzOffset = '+02:00',
  } = params;

  const hh = String(startHour).padStart(2, '0');
  const baseMs = new Date(`${date}T${hh}:00:00${tzOffset}`).getTime();
  const [, sign, offsetHours, offsetMins] = tzOffset.match(/^([+-])(\d{2}):(\d{2})$/) ?? [];
  const tzMinutes =
    (sign === '-' ? -1 : 1) * (Number(offsetHours ?? 0) * 60 + Number(offsetMins ?? 0));
  const formatAt = (offsetMinutes: number) =>
    toLocalIsoString(new Date(baseMs + offsetMinutes * 60_000), tzMinutes);

  // 1. Aproximação (3 pontos a ~400m -> 220m de distância)
  const points: ImportedTrackPoint[] = [
    {
      recordedAt: formatAt(-18),
      lat: Number((targetLat - 0.0036).toFixed(6)),
      lng: Number((targetLng + 0.0028).toFixed(6)),
      accuracyMeters: 12,
      altitudeMeters: 108,
      speedMps: 1.3,
    },
    {
      recordedAt: formatAt(-10),
      lat: Number((targetLat - 0.0021).toFixed(6)),
      lng: Number((targetLng + 0.0014).toFixed(6)),
      accuracyMeters: 10,
      altitudeMeters: 109,
      speedMps: 1.2,
    },
  ];

  // 2. Permanência no local (6 pontos ao longo de `stayMinutes`, todos dentro de ~45m do centro)
  const stayOffsets: Array<[number, number]> = [
    [0.0, 0.0],
    [0.00018, 0.00012],
    [-0.00014, 0.00021],
    [0.00009, -0.00019],
    [-0.00011, -0.00008],
    [0.00005, 0.00015],
  ];
  const stepInterval = stayMinutes / (stayOffsets.length - 1);
  for (let idx = 0; idx < stayOffsets.length; idx += 1) {
    const [dLat, dLng] = stayOffsets[idx]!;
    points.push({
      recordedAt: formatAt(Math.round(idx * stepInterval)),
      lat: Number((targetLat + dLat).toFixed(6)),
      lng: Number((targetLng + dLng).toFixed(6)),
      accuracyMeters: 8,
      altitudeMeters: 110,
      speedMps: 0.2,
    });
  }

  // 3. Saída caminhando (> 350 m de distância)
  points.push(
    {
      recordedAt: formatAt(stayMinutes + 12),
      lat: Number((targetLat - 0.0028).toFixed(6)),
      lng: Number((targetLng - 0.0032).toFixed(6)),
      accuracyMeters: 11,
      altitudeMeters: 107,
      speedMps: 1.4,
    },
    {
      recordedAt: formatAt(stayMinutes + 22),
      lat: Number((targetLat - 0.0049).toFixed(6)),
      lng: Number((targetLng - 0.0055).toFixed(6)),
      accuracyMeters: 9,
      altitudeMeters: 106,
      speedMps: 1.3,
    },
  );

  return points;
}
