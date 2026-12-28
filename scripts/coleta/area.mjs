/** Retângulo que cobre o país, tirado dos contornos do `world-atlas` que o app já usa. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { ErroDeUso, ROOT, lerJson, semAcento } from './comum.mjs';

const MARGEM_GRAUS = 0.1;
const AREA_GRANDE_GRAUS = 30;
/** Nomes que o contorno escreve de outro jeito */
const NOMES_NO_ATLAS = {
  CD: 'Dem. Rep. Congo',
  CG: 'Congo',
  CI: "Côte d'Ivoire",
  CV: 'Cabo Verde',
  MM: 'Myanmar',
  PS: 'Palestine',
  SZ: 'eSwatini',
  TR: 'Turkey',
  US: 'United States of America',
  HK: 'Hong Kong',
  MO: 'Macao',
  MK: 'Macedonia',
  FO: 'Faeroe Is.',
};

function palavras(nome) {
  return (
    semAcento(nome)
      .replace(/&/g, ' and ')
      .replace(/\bst\b\.?/g, 'saint')
      .match(/[a-z]+\.?/g) ?? []
  );
}

/** "Bosnia and Herz." é "Bosnia & Herzegovina" */
function mesmoNome(doAtlas, completo) {
  const a = palavras(doAtlas);
  const b = palavras(completo);
  return (
    a.length === b.length &&
    a.every((p, i) => (p.endsWith('.') ? b[i].startsWith(p.slice(0, -1)) : p === b[i]))
  );
}

function retanguloDoPais(codigo) {
  const daWeb = createRequire(path.join(ROOT, 'apps/web/package.json'));
  const mundo = lerJson(daWeb.resolve('world-atlas/countries-10m.json'));
  const nome =
    NOMES_NO_ATLAS[codigo] ?? new Intl.DisplayNames(['en'], { type: 'region' }).of(codigo);
  const formas = mundo.objects.countries.geometries.filter((g) =>
    mesmoNome(g.properties.name, nome),
  );
  if (formas.length === 0) return null;

  const { scale, translate } = mundo.transform;
  const area = { south: 90, west: 180, north: -90, east: -180 };
  const arcos = new Set(
    formas.flatMap((g) => (g.arcs ?? []).flat(Infinity)).map((i) => (i < 0 ? ~i : i)),
  );
  for (const i of arcos) {
    let x = 0;
    let y = 0;
    for (const [dx, dy] of mundo.arcs[i]) {
      x += dx;
      y += dy;
      const lng = x * scale[0] + translate[0];
      const lat = y * scale[1] + translate[1];
      area.south = Math.min(area.south, lat);
      area.north = Math.max(area.north, lat);
      area.west = Math.min(area.west, lng);
      area.east = Math.max(area.east, lng);
    }
  }
  return {
    south: area.south - MARGEM_GRAUS,
    west: area.west - MARGEM_GRAUS,
    north: area.north + MARGEM_GRAUS,
    east: area.east + MARGEM_GRAUS,
  };
}

/** `area` em candidatos.json vale mais; sem ela, o retângulo do país. */
export function areaDoGuia(pais, informada) {
  const exemplo = '"area": { "south": 41.8, "west": 18.4, "north": 43.6, "east": 20.4 }';
  if (informada) {
    const { south, west, north, east } = informada;
    if (![south, west, north, east].every(Number.isFinite) || south >= north || west >= east) {
      throw new ErroDeUso(`"area" inválida em candidatos.json. Exemplo: ${exemplo}`);
    }
    return { south, west, north, east };
  }
  const area = pais.includes('-') ? null : retanguloDoPais(pais);
  if (!area) {
    throw new ErroDeUso(`Não sei a área de "${pais}". Acrescente em candidatos.json: ${exemplo}`);
  }
  if (area.east - area.west > AREA_GRANDE_GRAUS || area.north - area.south > AREA_GRANDE_GRAUS) {
    throw new ErroDeUso(
      `"${pais}" cobre uma área grande demais. Limite-a em candidatos.json: ${exemplo}`,
    );
  }
  return area;
}

export const dentroDaArea = ({ lat, lng }, area) =>
  lat >= area.south && lat <= area.north && lng >= area.west && lng <= area.east;
