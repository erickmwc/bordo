#!/usr/bin/env node
/**
 * Mostra em que município cada lugar do guia está, pelo contorno oficial (Overture/OpenStreetMap), quando
 * ele não combina com a cidade escrita. Só mostra: quem decide é quem pesquisa, porque a porta de entrada
 * de um parque às vezes é a cidade vizinha.
 *
 * Uso: pnpm coleta:cidades <CC>            lista as diferenças
 *      pnpm coleta:cidades <CC> --bases    reparte os lugares entre as cidades-base, pela distância
 *
 * `--bases` regrava `baseCity`, `isOutsideBaseCity` e `distanceFromBaseKm` em `data/countries/<CC>/regions/`
 * e `baseCities` no `overview.json`. `conferirCidades` é a trava do `country:build` para guia básico.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chaveDaCidade, chaveDoNome, distanciaDaCaixaKm, lerCercas } from './cercas.mjs';
import { ErroDeUso, ROOT, distanciaM, executar, lerArgumentos, lerJson } from './comum.mjs';
import { regravar } from './tirar.mjs';
import { arquivosDoTipo, lerArquivo, nomesDaLinha, versaoMaisNova } from './overture.mjs';

/** Mais longe que isto da própria cidade, ou a cidade ou a posição está errada */
const LONGE_DEMAIS_KM = 150;
/** Posição trocada: longe da cidade, com o mesmo nome achado dentro dela por outra base */
const TROCADA_KM = 20;
/** Cidade mais perto que isto da base é passeio a partir dela, não outra base */
const VIZINHA_KM = 40;
const SOZINHA_KM = 80;
const MINIMO_DE_LUGARES = 3;

function caixasDaCidade(cercas, { regionId, city, baseCity }) {
  const ajuste = cercas.ajustes?.[`${regionId}|${city}`];
  if (ajuste) return [ajuste];
  const cidades = cercas.regioes?.[regionId]?.cidades ?? {};
  return (cidades[chaveDaCidade(city, baseCity)] ?? cidades[city])?.caixas ?? null;
}

const ateAsCaixas = (ponto, caixas) =>
  Math.min(...caixas.map((caixa) => distanciaDaCaixaKm(ponto, caixa)));

/** `[{ slug, name, motivo }]` dos lugares com a cidade ou a posição errada. */
export function conferirCidades(lugares, { cercas, foraDaCerca, opcoes = new Map() }) {
  if (!cercas) return [];
  return lugares.flatMap((lugar) => {
    const erro = (motivo) => [{ slug: lugar.slug, name: lugar.name, motivo }];
    if (foraDaCerca(lugar)) return erro(`fica fora de "${lugar.city}"`);
    const caixas = caixasDaCidade(cercas, lugar);
    if (!caixas) return [];
    const km = ateAsCaixas(lugar, caixas);
    if (km > LONGE_DEMAIS_KM) return erro(`está a ${Math.round(km)} km de "${lugar.city}"`);
    const nomes = new Set([lugar.name, lugar.localName].filter(Boolean).map(chaveDoNome));
    const outra =
      km > TROCADA_KM &&
      (opcoes.get(lugar.slug) ?? []).find(
        (o) =>
          // Na Overture, a agência que vende o passeio leva o nome dele
          !o.origem?.startsWith('overture') &&
          nomes.has(chaveDoNome(o.nome)) &&
          ateAsCaixas(o, caixas) <= TROCADA_KM,
      );
    return outra
      ? erro(
          `posição longe de "${lugar.city}"; ${outra.origem} o põe em ${outra.lat}, ${outra.lng}`,
        )
      : [];
  });
}

/** Opções de posição de cada candidato, para `conferirCidades`. */
export function opcoesDosCandidatos(pais) {
  const arquivo = path.join(ROOT, 'data/coleta', pais, 'candidatos.json');
  if (!fs.existsSync(arquivo)) return new Map();
  return new Map(lerJson(arquivo).lugares.map((l) => [l.slug, l.opcoesDePosicao ?? []]));
}

const mediana = (numeros) => [...numeros].sort((a, b) => a - b)[Math.floor(numeros.length / 2)];

/**
 * Cidades-base de uma região, só entre as `cidades` que a pesquisa escolheu: a principal e as que ficam
 * longe dela e têm vários lugares, ou ficam sozinhas. Devolve `{ bases, lugares }`, sem mexer no que recebeu.
 */
export function repartirEmBases(lugares, { cidadeBase, cidades = [] }) {
  const porCidade = Map.groupBy(lugares, (l) => l.city);
  const centro = new Map(
    [...porCidade].map(([cidade, lista]) => [
      cidade,
      { lat: mediana(lista.map((l) => l.lat)), lng: mediana(lista.map((l) => l.lng)) },
    ]),
  );
  const ordem = cidades
    .filter((c) => porCidade.has(c))
    .map((c) => [c, porCidade.get(c)])
    .sort(([, a], [, b]) => b.length - a.length);
  const bases = [centro.has(cidadeBase) ? cidadeBase : (ordem[0]?.[0] ?? lugares[0].city)];
  const maisPerto = (ponto) =>
    bases
      .map((base) => ({ base, km: distanciaM(ponto, centro.get(base)) / 1000 }))
      .sort((a, b) => a.km - b.km)[0];
  for (const minimo of [MINIMO_DE_LUGARES, 1]) {
    for (const [cidade, lista] of ordem) {
      if (bases.includes(cidade) || lista.length < minimo) continue;
      const { km } = maisPerto(centro.get(cidade));
      if (km > (minimo === 1 ? SOZINHA_KM : VIZINHA_KM)) bases.push(cidade);
    }
  }
  return {
    bases,
    lugares: lugares.map((lugar) => {
      const base = bases.includes(lugar.city) ? lugar.city : maisPerto(centro.get(lugar.city)).base;
      const km = distanciaM(lugar, centro.get(base)) / 1000;
      const fora = lugar.city !== base;
      return {
        ...lugar,
        baseCity: base,
        isOutsideBaseCity: fora,
        distanceFromBaseKm: fora ? Math.round(km) : 0,
      };
    }),
  };
}

function dentroDoAnel(anel, { lat, lng }) {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

export const dentroDoContorno = ({ type, coordinates }, ponto) =>
  (type === 'Polygon' ? [coordinates] : coordinates).some(
    ([fora, ...buracos]) =>
      dentroDoAnel(fora, ponto) && !buracos.some((buraco) => dentroDoAnel(buraco, ponto)),
  );

/** `Map(slug → [nomes de cada divisão que contém o lugar])` */
async function divisoesDosLugares(pais, lugares) {
  const lats = lugares.map((l) => l.lat);
  const lngs = lugares.map((l) => l.lng);
  const area = {
    south: Math.min(...lats),
    north: Math.max(...lats),
    west: Math.min(...lngs),
    east: Math.max(...lngs),
  };
  const arquivos = await arquivosDoTipo(
    await versaoMaisNova(),
    'theme=divisions/type=division_area',
  );
  const tratar = (linhas) =>
    linhas
      .filter((l) => l.country === pais.slice(0, 2) && l.bbox && l.class === 'land')
      .filter((l) => !['country', 'dependency', 'region'].includes(l.subtype))
      .flatMap((l) =>
        lugares
          .filter(
            (p) =>
              p.lat >= l.bbox.ymin &&
              p.lat <= l.bbox.ymax &&
              p.lng >= l.bbox.xmin &&
              p.lng <= l.bbox.xmax &&
              dentroDoContorno(l.geometry, p),
          )
          .map((p) => [p.slug, l.names.primary, nomesDaLinha(l)]),
      );
  const colunas = ['bbox', 'names', 'subtype', 'class', 'country', 'geometry'];
  const achados = await Promise.all(arquivos.map((a) => lerArquivo(a, area, colunas, tratar)));
  return Map.groupBy(achados.flat(), ([slug]) => slug);
}

async function main(argv) {
  const { pais, pasta, opcoes } = lerArgumentos(argv, {
    bases: { type: 'boolean', default: false },
  });
  const guia = path.join(ROOT, 'data/countries', pais);
  const pastaRegioes = path.join(guia, 'regions');
  if (!fs.existsSync(pastaRegioes)) throw new ErroDeUso(`"${pais}" ainda não tem regiões no guia`);
  const arquivos = fs
    .readdirSync(pastaRegioes)
    .filter((n) => n.endsWith('.json') && !n.startsWith('hidden-gems'))
    .map((n) => path.join(pastaRegioes, n));

  if (opcoes.bases) {
    const escolhidas = new Map(
      lerJson(path.join(pasta, 'regioes.json')).regioes.map((r) => [r.regionId, r]),
    );
    const basesDaRegiao = new Map();
    for (const arquivo of arquivos) {
      regravar(arquivo, (dados) => {
        if (!dados.places?.length) return;
        const { bases, lugares } = repartirEmBases(
          dados.places,
          escolhidas.get(dados.regionId) ?? {},
        );
        dados.places = lugares;
        basesDaRegiao.set(dados.regionId, bases);
        console.log(`${dados.regionId}: ${bases.join(', ')}`);
      });
    }
    regravar(path.join(guia, 'overview.json'), (overview) => {
      for (const r of overview.regions) r.baseCities = basesDaRegiao.get(r.id) ?? r.baseCities;
    });
    return;
  }

  const lugares = arquivos.flatMap((a) => lerJson(a).places ?? []);
  const divisoes = await divisoesDosLugares(pais, lugares);
  let total = 0;
  for (const lugar of lugares) {
    const achadas = divisoes.get(lugar.slug) ?? [];
    const cidade = chaveDoNome(lugar.city);
    if (achadas.some(([, , nomes]) => nomes.some((n) => chaveDoNome(n).includes(cidade)))) continue;
    total++;
    const onde =
      achadas.map(([, nome]) => nome).join(' / ') || 'fora dos contornos (mar ou divisa)';
    console.log(`${lugar.regionId} | ${lugar.slug} | escrito: ${lugar.city} | no mapa: ${onde}`);
  }
  console.log(`\n${total} de ${lugares.length} para conferir.`);
  if (!lerCercas(pais)) console.log(`Ainda não há cercas: pnpm coleta:cercas ${pais}`);
}

executar(import.meta.url, main, { internet: true });
