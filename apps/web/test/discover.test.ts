import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type {
  CountriesIndexDocument,
  CountryRecommendationCatalog,
} from '@/features/discover/catalog';
import { citiesOfGuide, pickCover } from '@/features/discover/covers';
import { researched, splitGuideNotes } from '@/features/discover/guideNotesText';
import { searchPlaces } from '@/features/discover/searchPlaces';

const load = <T>(file: string) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../public/recommendations/${file}.json`, import.meta.url)),
      'utf8',
    ),
  ) as T;
const index = load<CountriesIndexDocument>('countries-index');
const hungary = load<CountryRecommendationCatalog>('HU');

describe('textos longos dos guias', () => {
  it('separa os rótulos em maiúsculas sem perder nenhuma palavra', () => {
    const text = 'A moeda é o forint. SAQUE: prefira caixas de bancos. DCC: recuse sempre.';
    const blocks = splitGuideNotes(text);
    expect(blocks.map((b) => b.label)).toEqual([null, 'Saque', 'DCC']);
    expect(blocks.flatMap((b) => b.paragraphs)).toEqual([
      'A moeda é o forint.',
      'prefira caixas de bancos.',
      'recuse sempre.',
    ]);
  });

  it('esconde o que o guia ainda não pesquisou', () => {
    expect(researched('não pesquisado')).toBeNull();
    expect(researched('  ')).toBeNull();
    expect(researched('Tomada tipo F')).toBe('Tomada tipo F');
  });
});

describe('busca do Descobrir', () => {
  it('ignora acentos e maiúsculas', () => {
    const names = searchPlaces(hungary.places, 'SZECHENYI').map((p) => p.wikidataId);
    expect(names).toContain('budapeste-banhos-szechenyi');
    expect(searchPlaces(hungary.places, '')).toHaveLength(hungary.places.length);
  });
});

describe('capas e cidades', () => {
  it('todo guia publicado tem capa e cidades no índice, e a soma bate com os lugares', () => {
    for (const country of index.countries) {
      expect(country.cover?.url, country.code).toMatch(/^https:/);
      const total = (country.cities ?? []).reduce((sum, [, , , count]) => sum + count, 0);
      expect(total, country.code).toBe(country.placesCount);
    }
  });

  it('memorial e restaurante nunca são capa', () => {
    const [place] = hungary.places.filter((p) => p.photoUrl);
    expect(pickCover([{ ...place!, category: 'memorial' }])).toBeNull();
    expect(pickCover([{ ...place!, category: 'restaurant' }])).toBeNull();
    expect(pickCover([place!])?.url).toBe(place!.photoUrl);
  });

  it('as cidades do guia somam todos os lugares, da maior para a menor', () => {
    const cities = citiesOfGuide(hungary);
    expect(cities[0]!.name).toBe('Budapeste');
    expect(cities.reduce((sum, city) => sum + city.count, 0)).toBe(hungary.places.length);
  });
});
