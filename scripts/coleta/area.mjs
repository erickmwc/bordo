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

export function retanguloDoPais(codigo) {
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

/** Quanto, em graus (perto de 2 km), o ponto pode passar da caixa que cerca uma ilha. */
const MARGEM_DA_ILHA = 0.02;

/**
 * Ilha pequena (Capri, Tremiti) não está no contorno. A caixa de cidade (`[sul, oeste, norte,
 * leste]`) cujo meio cai longe dele cerca uma ilha destas.
 */
export function caixasDeIlha(caixas, contorno) {
  return caixas.filter(([sul, oeste, norte, leste]) => {
    const meio = { lat: (sul + norte) / 2, lng: (oeste + leste) / 2 };
    return (distanciaDoContornoM(meio, contorno) ?? 0) > FOLGA_DO_CONTORNO_M;
  });
}

/** Como `distanciaDoContornoM`, mas o que está numa ilha cercada (`caixasDeIlha`) é do país. */
export function longeDoContornoM(ponto, contorno, ilhas = []) {
  const longe = distanciaDoContornoM(ponto, contorno);
  if (longe === null || longe <= FOLGA_DO_CONTORNO_M) return longe;
  const { lat, lng } = ponto;
  const naIlha = ilhas.some(
    ([sul, oeste, norte, leste]) =>
      lat >= sul - MARGEM_DA_ILHA &&
      lat <= norte + MARGEM_DA_ILHA &&
      lng >= oeste - MARGEM_DA_ILHA &&
      lng <= leste + MARGEM_DA_ILHA,
  );
  return naIlha ? 0 : longe;
}

/** `area` em candidatos.json vale mais; sem ela, o retângulo do país. */
export function areaDoGuia(pais, informada, { qualquerTamanho = false } = {}) {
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
  const grande =
    area.east - area.west > AREA_GRANDE_GRAUS || area.north - area.south > AREA_GRANDE_GRAUS;
  if (grande && !qualquerTamanho) {
    throw new ErroDeUso(
      `"${pais}" cobre uma área grande demais. Escreva as cidades de cada região em regioes.json e rode coleta:cercas`,
    );
  }
  return area;
}

export const dentroDaArea = ({ lat, lng }, area) =>
  lat >= area.south && lat <= area.north && lng >= area.west && lng <= area.east;

/** País cujo retângulo passa disto, em graus quadrados, é consultado em volta das cidades */
export const AREA_PARA_DIVIDIR = 6;
/** Retângulos juntados não passam deste tamanho, em graus quadrados */
const MAIOR_AREA_JUNTA = 4;

export const tamanhoEmGraus = ({ south, west, north, east }) => (north - south) * (east - west);

export const dentroDeAlguma = (ponto, areas) => areas.some((area) => dentroDaArea(ponto, area));

/** Cerca cada caixa `[sul, oeste, norte, leste]` com `margem` em graus e junta as que se cruzam. */
export function juntarCaixas(caixas, margem) {
  const areas = caixas.map(([south, west, north, east]) => ({
    south: south - margem,
    west: west - margem,
    north: north + margem,
    east: east + margem,
  }));
  for (let i = 0; i < areas.length; i++) {
    for (let j = i + 1; j < areas.length; j++) {
      const [a, b] = [areas[i], areas[j]];
      if (a.south > b.north || b.south > a.north || a.west > b.east || b.west > a.east) continue;
      const junta = {
        south: Math.min(a.south, b.south),
        west: Math.min(a.west, b.west),
        north: Math.max(a.north, b.north),
        east: Math.max(a.east, b.east),
      };
      if (tamanhoEmGraus(junta) > MAIOR_AREA_JUNTA) continue;
      areas[i] = junta;
      areas.splice(j, 1);
      // A área cresceu: compara de novo com todas
      j = i;
    }
  }
  return areas;
}
