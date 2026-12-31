#!/usr/bin/env node
/**
 * Define as cercas de um país ANTES da pesquisa: baixa os limites oficiais das cidades (Overture Maps,
 * feita com o OpenStreetMap) e grava `data/cercas/<CC>.json`. Depois dela, `coleta:identidade`,
 * `coleta:posicoes` e `country:build` negam o que cair fora.
 *
 * Uso: pnpm coleta:cercas <CC> [--so-conferir] [--pasta <pasta de ensaio>]
 *
 * As cidades vêm de `regioes.json` (`cidades` e `cidadeBase` de cada região), de `candidatos.json`
 * (`city`) e do guia pronto em `data/countries/<CC>/`. País novo só precisa do primeiro.
 *
 * `ajustes`, `liberados` e `nomeNoMapa` são escritos à mão no arquivo e nunca são apagados. No fim, a
 * lista de conferência vai para `data/cercas/conferencia/<CC>.json`. `--so-conferir` não baixa nada.
 */
import fs from 'node:fs';
import path from 'node:path';
import { areaDoGuia, contornoDoPais, retanguloDoPais } from './area.mjs';
import {
  arquivoDasCercas,
  cercarCidades,
  chaveDaCidade,
  criarCerca,
  lerCercas,
} from './cercas.mjs';
import { ErroDeUso, ROOT, executar, gravarJson, lerArgumentos, lerJson } from './comum.mjs';
import { CREDITO_DO_OSM } from './openstreetmap.mjs';
import { arquivosDoTipo, lerArquivo, nomesDaLinha, versaoMaisNova } from './overture.mjs';

const COLUNAS_DO_CONTORNO = ['bbox', 'names', 'subtype', 'country', 'division_id'];
const COLUNAS_DO_PONTO = ['id', 'bbox', 'names', 'subtype', 'country', 'hierarchies', 'population'];
/** País inteiro e praça não são cidade */
const NAO_E_CIDADE = new Set(['country', 'dependency', 'microhood']);

const lerSeExistir = (arquivo) => (fs.existsSync(arquivo) ? lerJson(arquivo) : null);

/** Lugares do guia já montado, com cidade, região e posição. */
export function lugaresDoGuia(pais) {
  const pasta = path.join(ROOT, 'data/countries', pais);
  const compilado = path.join(ROOT, 'apps/web/public/recommendations', `${pais}.json`);
  if (!fs.existsSync(pasta) || !fs.existsSync(compilado)) return [];
  return lerJson(compilado).places;
}

/** `{ regionId: [[cidade, cidade-base]] }`, em ordem alfabética para o arquivo não mudar à toa. */
function juntarCidades({ regioes, candidatos, guia }) {
  const porRegiao = new Map();
  const por = (regionId, nome, base) => {
    if (!regionId || !nome) return;
    if (!porRegiao.has(regionId)) porRegiao.set(regionId, new Map());
    porRegiao.get(regionId).set(chaveDaCidade(nome, base), [nome, base ?? null]);
  };
  for (const l of [...guia, ...candidatos]) por(l.regionId, l.city, l.baseCity);
  for (const r of regioes) {
    for (const c of [r.cidadeBase, ...(r.cidades ?? [])]) por(r.regionId, c, r.cidadeBase);
  }
  return Object.fromEntries(
    [...porRegiao].map(([id, pares]) => [
      id,
      [...pares].sort(([a], [b]) => a.localeCompare(b)).map(([, par]) => par),
    ]),
  );
}

async function baixarLimites(pais, area) {
  const versao = await versaoMaisNova();
  const [contornos, pontos] = await Promise.all(
    ['division_area', 'division'].map((t) => arquivosDoTipo(versao, `theme=divisions/type=${t}`)),
  );
  const doPais = (l) => l.country === pais.slice(0, 2) && !NAO_E_CIDADE.has(l.subtype) && l.bbox;
  const resumir = (contorno) => (linhas) =>
    linhas.filter(doPais).map((l) => ({
      id: l.division_id ?? l.id,
      nomes: nomesDaLinha(l),
      tipo: l.subtype,
      caixa: [l.bbox.ymin, l.bbox.xmin, l.bbox.ymax, l.bbox.xmax],
      contorno,
      populacao: Number(l.population ?? 0),
      divisao: (l.hierarchies?.[0] ?? []).find((h) => h.subtype === 'region')?.name ?? null,
    }));
  const ler = (arquivos, colunas, contorno) =>
    Promise.all(arquivos.map((a) => lerArquivo(a, area, colunas, resumir(contorno))));
  const [comContorno, soPonto] = (
    await Promise.all([
      ler(contornos, COLUNAS_DO_CONTORNO, true),
      ler(pontos, COLUNAS_DO_PONTO, false),
    ])
  ).map((lista) => lista.flat());
  const divisoes = new Map(soPonto.map((l) => [l.id, l.divisao]));
  const naArea = ({ caixa: [sul, oeste, norte, leste] }) =>
    sul <= area.north && norte >= area.south && oeste <= area.east && leste >= area.west;
  return {
    versao,
    limites: [
      ...comContorno.map((l) => ({ ...l, divisao: divisoes.get(l.id) ?? null })),
      ...soPonto,
    ].filter(naArea),
  };
}

/** O que se sabe do país antes de pesquisar: regiões, candidatos e, se houver, o guia pronto. */
function reunir({ pais, pasta }) {
  const lista = lerSeExistir(path.join(pasta, 'candidatos.json'));
  return {
    regioes: lerSeExistir(path.join(pasta, 'regioes.json'))?.regioes ?? [],
    lista,
    candidatos: lista?.lugares ?? [],
    guia: lugaresDoGuia(pais),
  };
}

/** Baixa os limites e grava as cercas, sem tocar no que foi escrito à mão. */
async function definirCercas({ pais, regioes, lista, candidatos, guia }) {
  const cidades = juntarCidades({ regioes, candidatos, guia });
  if (Object.keys(cidades).length === 0) {
    throw new ErroDeUso(
      `Não sei quais são as cidades de "${pais}". Escreva-as em regioes.json, em cada região: "cidades": ["Mdina", "Rabat"]`,
    );
  }
  const nomes = Object.fromEntries([
    ...guia.map((l) => [l.regionId, l.regionName]),
    ...regioes.map((r) => [r.regionId, r.nome]),
  ]);
  // Os limites das cidades são do país inteiro: ler só a "area" deixava cidades "sem cerca".
  // País espalhado pelo mundo (ilhas, territórios) continua pela "area".
  const inteiro = retanguloDoPais(pais);
  const area =
    inteiro && inteiro.east - inteiro.west <= 60
      ? inteiro
      : areaDoGuia(pais, lista?.area ?? areaDosLugares(pais, guia));
  const { versao, limites } = await baixarLimites(pais, area);
  const anterior = lerCercas(pais);
  const dados = {
    pais,
    versao,
    credito: CREDITO_DO_OSM,
    ajustes: anterior?.ajustes ?? {},
    liberados: anterior?.liberados ?? {},
    nomeNoMapa: anterior?.nomeNoMapa ?? {},
    regioes: cercarCidades(cidades, limites, nomes),
  };
  gravarJson(arquivoDasCercas(pais), dados);
  return dados;
}

/** Para a pesquisa nunca começar sem cerca: faz as que faltam e devolve o juiz. */
export async function garantirCercas({ pais, pasta }) {
  const tudo = reunir({ pais, pasta });
  let dados = lerCercas(pais);
  const conhecida = ({ regionId, city, baseCity }) => {
    const daRegiao = dados?.regioes[regionId];
    return daRegiao?.semCerca.includes(city) || daRegiao?.cidades[chaveDaCidade(city, baseCity)];
  };
  if (!dados || tudo.candidatos.some((l) => l.city && l.regionId && !conhecida(l))) {
    dados = await definirCercas({ pais, ...tudo });
  }
  return criarCerca(dados, contornoDoPais(pais));
}

async function main(argv) {
  const { pais, pasta, opcoes } = lerArgumentos(argv, {
    'so-conferir': { type: 'boolean', default: false },
  });
  const tudo = reunir({ pais, pasta });
  const { guia } = tudo;
  const dados = opcoes['so-conferir'] ? lerCercas(pais) : await definirCercas({ pais, ...tudo });
  if (!dados)
    throw new ErroDeUso(`Ainda não há cercas de "${pais}". Rode: pnpm coleta:cercas ${pais}`);
  for (const [id, r] of Object.entries(dados.regioes)) {
    const semCerca = r.semCerca.filter((c) => !dados.ajustes[`${id}|${c}`]);
    console.log(
      `${id}: ${Object.keys(r.cidades).length} cidade(s) com cerca` +
        (semCerca.length > 0 ? `; sem cerca: ${semCerca.join(', ')}` : ''),
    );
  }

  const julgar = criarCerca(dados, contornoDoPais(pais));
  const julgados = guia.map((l) => ({ lugar: l, ...julgar(l) }));
  const separar = (situacao) =>
    julgados
      .filter((j) => j.situacao === situacao)
      .map(({ lugar, nivel, km, motivo }) => ({
        slug: lugar.slug,
        nome: lugar.name,
        cidade: lugar.city,
        regiao: lugar.regionId,
        ...(nivel ? { nivel, km } : {}),
        motivo,
      }));
  const negados = separar('fora');
  const conferir = separar('conferir');
  if (guia.length > 0) {
    gravarJson(path.join(ROOT, 'data/cercas/conferencia', `${pais}.json`), {
      pais,
      negados,
      conferir,
    });
  }
  for (const n of negados) console.log(`NEGADO   ${n.slug} | ${n.motivo}`);
  console.log(
    `\n${pais}: ${guia.length} lugar(es) no guia, ${negados.length} negado(s), ${conferir.length} para conferir.`,
  );
}

/** Guia de um estado não tem contorno próprio: a área sai dos lugares dele. */
function areaDosLugares(pais, lugares) {
  if (!pais.includes('-') || lugares.length === 0) return undefined;
  const lats = lugares.map((l) => l.lat);
  const lngs = lugares.map((l) => l.lng);
  return {
    south: Math.min(...lats) - 0.3,
    west: Math.min(...lngs) - 0.3,
    north: Math.max(...lats) + 0.3,
    east: Math.max(...lngs) + 0.3,
  };
}

executar(import.meta.url, main, { internet: true });
