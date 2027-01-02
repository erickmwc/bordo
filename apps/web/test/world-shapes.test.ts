import { describe, expect, it } from 'vitest';
import { cutAtAntimeridian, loadCountryShapes, shapeAt, shapeIdsOfGuides } from '@/features/discover/worldShapes';

describe('contornos do mapa-múndi', () => {
  it('deixa inteiro o anel que não cruza a linha de data', () => {
    const ring: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 0],
    ];
    expect(cutAtAntimeridian(ring)).toEqual([ring]);
  });

  it('corta em dois o anel que cruza a linha de data', () => {
    const pieces = cutAtAntimeridian([
      [170, 0],
      [-170, 0],
      [-170, 10],
      [170, 10],
      [170, 0],
    ]);
    expect(pieces).toHaveLength(2);
    const widths = pieces.map((piece) => {
      const lngs = piece.map(([lng]) => lng);
      return [Math.min(...lngs), Math.max(...lngs)];
    });
    expect(widths.sort((a, b) => a[0]! - b[0]!)).toEqual([
      [-180, -170],
      [170, 180],
    ]);
  });

  it('nenhum país atravessa o mapa de lado a lado, e cada guia acende o seu', async () => {
    const shapes = await loadCountryShapes();
    for (const { geometry } of shapes.features) {
      for (const [outer] of geometry.coordinates) {
        for (let i = 1; i < outer!.length; i += 1) {
          // Por baixo do polo a Antártida dá a volta mesmo
          if (outer![i]![1] === -90) continue;
          expect(Math.abs(outer![i]![0] - outer![i - 1]![0])).toBeLessThan(180.001);
        }
      }
    }
    // Atlântico e Pacífico são mar; a Sibéria é a mesma Rússia dos dois lados da linha
    expect(shapeAt(shapes, -35, 30)).toBeNull();
    expect(shapeAt(shapes, -150, 20)).toBeNull();
    expect(shapeAt(shapes, -175, 66.5)?.id).toBe(shapeAt(shapes, 100, 60)?.id);
    const hungary = shapeAt(shapes, 19.04, 47.5)!.id;
    const ids = shapeIdsOfGuides(shapes, [
      { code: 'HU', cities: [{ lat: 47.5, lng: 19.04 }] },
      { code: 'BR-AL', cities: [{ lat: -9.6, lng: -35.9 }] },
    ]);
    expect([...ids]).toEqual([[hungary, 'HU']]);
  });
});
