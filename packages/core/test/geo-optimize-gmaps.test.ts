import { describe, expect, it } from 'vitest';
import {
  computeBboxWithMargin,
  estimateTravelBetween,
  haversineKm,
  isPointInBbox,
  optimizeDayOrder,
  parseGoogleMapsUrl,
} from '../src/index.js';

describe('geo, otimização de rota e parser do Google Maps', () => {
  it('calcula distância Haversine e tempos estimados a pé e de carro', () => {
    // Parlamento da Hungria até Bastião dos Pescadores (~1.1 km em linha reta)
    const a = { lat: 47.5071, lng: 19.0457 };
    const b = { lat: 47.5022, lng: 19.0348 };
    const dist = haversineKm(a, b);
    expect(dist).toBeGreaterThan(0.8);
    expect(dist).toBeLessThan(1.3);

    const est = estimateTravelBetween(a, b);
    // ~1.0 km * 1.3 / 4.5 km/h * 60 ~= 17 min
    expect(est.walkingMinutes).toBeGreaterThanOrEqual(14);
    expect(est.walkingMinutes).toBeLessThanOrEqual(22);
    expect(est.recommendedMode).toBe('walk');
  });

  it('calcula bbox com margem de 3 km contendo todos os pontos', () => {
    const pts = [
      { lat: 47.5071, lng: 19.0457 },
      { lat: 47.487, lng: 19.0585 },
    ];
    const bbox = computeBboxWithMargin(pts, 3);
    for (const p of pts) {
      expect(isPointInBbox(p, bbox)).toBe(true);
    }
    expect(bbox[2] - bbox[0]).toBeGreaterThan(0.05);
  });

  it('otimiza a ordem do dia mantendo fixos os itens com horário marcado', () => {
    // Linha reta ao longo da latitude: A(0), C(2), B(1), D(3, fixo 15:00), F(5), E(4)
    const result = optimizeDayOrder([
      { id: 'A', coordinates: { lat: 47.0, lng: 19.0 }, startTime: null },
      { id: 'C', coordinates: { lat: 47.2, lng: 19.0 }, startTime: null },
      { id: 'B', coordinates: { lat: 47.1, lng: 19.0 }, startTime: null },
      { id: 'D', coordinates: { lat: 47.3, lng: 19.0 }, startTime: '15:00' },
      { id: 'F', coordinates: { lat: 47.5, lng: 19.0 }, startTime: null },
      { id: 'E', coordinates: { lat: 47.4, lng: 19.0 }, startTime: null },
    ]);

    expect(result.changed).toBe(true);
    expect(result.optimizedOrderIds[3]).toBe('D'); // D continua no índice 3!
    expect(result.optimizedOrderIds).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(result.optimizedDistanceKm).toBeLessThan(result.originalDistanceKm);
  });

  it('extrai nome e coordenadas de links do Google Maps em diferentes formatos', () => {
    const placeUrl = parseGoogleMapsUrl(
      'https://www.google.com/maps/place/Parlamento+da+Hungria/@47.5071,19.0457,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d47.507121!4d19.045669',
    );
    expect(placeUrl?.isShortLink).toBe(false);
    expect(placeUrl?.name).toBe('Parlamento da Hungria');
    expect(placeUrl?.lat).toBeCloseTo(47.507121, 5);
    expect(placeUrl?.lng).toBeCloseTo(19.045669, 5);

    const queryUrl = parseGoogleMapsUrl('https://maps.google.com/?q=43.8597,18.4313');
    expect(queryUrl?.lat).toBeCloseTo(43.8597, 4);
    expect(queryUrl?.lng).toBeCloseTo(18.4313, 4);

    const shortUrl = parseGoogleMapsUrl('https://maps.app.goo.gl/abc123XYZ');
    expect(shortUrl?.isShortLink).toBe(true);

    expect(parseGoogleMapsUrl('https://example.com/not-a-map')).toBeNull();
  });
});
