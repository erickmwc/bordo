/** Retângulo e contorno do país, tirados dos contornos do `world-atlas` que o app já usa. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { ErroDeUso, ROOT, lerJson, semAcento } from './comum.mjs';

const METROS_POR_GRAU = 111_195;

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

/** Anéis (ilhas, continente, enclaves) do país, como listas de `[lng, lat]`; vazio se não achar. */
export function contornoDoPais(codigo) {
  if (codigo.includes('-')) return [];
  const daWeb = createRequire(path.join(ROOT, 'apps/web/package.json'));
  const mundo = lerJson(daWeb.resolve('world-atlas/countries-10m.json'));
  const nome =
    NOMES_NO_ATLAS[codigo] ?? new Intl.DisplayNames(['en'], { type: 'region' }).of(codigo);
  const { scale, translate } = mundo.transform;
  const arco = (i) => {
    let x = 0;
    let y = 0;
    const pontos = mundo.arcs[i < 0 ? ~i : i].map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
    return i < 0 ? pontos.reverse() : pontos;
  };
  return mundo.objects.countries.geometries
    .filter((g) => mesmoNome(g.properties.name, nome))
    .flatMap((g) => (g.type === 'Polygon' ? [g.arcs] : (g.arcs ?? [])).flat())
    .map((anel) => anel.flatMap(arco));
}

function retanguloDoPais(codigo) {
  const pontos = contornoDoPais(codigo).flat();
  if (pontos.length === 0) return null;
  const area = { south: 90, west: 180, north: -90, east: -180 };
  for (const [lng, lat] of pontos) {
    area.south = Math.min(area.south, lat);
    area.north = Math.max(area.north, lat);
    area.west = Math.min(area.west, lng);
    area.east = Math.max(area.east, lng);
  }
  return {
    south: area.south - MARGEM_GRAUS,
    west: area.west - MARGEM_GRAUS,
    north: area.north + MARGEM_GRAUS,
    east: area.east + MARGEM_GRAUS,
  };
}

/** Metros do ponto até o país: 0 dentro dele, `null` quando não há contorno. */
export function distanciaDoContornoM({ lat, lng }, aneis) {
  if (aneis.length === 0) return null;
  const larguraDoGrau = METROS_POR_GRAU * Math.cos((lat * Math.PI) / 180);
  let dentro = false;
  let menor = Infinity;
  for (const anel of aneis) {
    for (let i = 1; i < anel.length; i++) {
      const [ax, ay] = anel[i - 1];
      const [bx, by] = anel[i];
      if (ay > lat !== by > lat && lng < ((bx - ax) * (lat - ay)) / (by - ay) + ax) {
        dentro = !dentro;
      }
      const x1 = (ax - lng) * larguraDoGrau;
      const y1 = (ay - lat) * METROS_POR_GRAU;
      const dx = (bx - ax) * larguraDoGrau;
      const dy = (by - ay) * METROS_POR_GRAU;
      const tamanho = dx * dx + dy * dy;
      const t = tamanho === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / tamanho));
      menor = Math.min(menor, Math.hypot(x1 + t * dx, y1 + t * dy));
    }
  }
  return dentro ? 0 : Math.round(menor);
}

/** O contorno é simplificado: praia, ilhota e porto podem cair um pouco para fora dele. */
export const FOLGA_DO_CONTORNO_M = 3000;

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
  const area = retanguloDoPais(pais);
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
