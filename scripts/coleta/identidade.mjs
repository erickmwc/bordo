#!/usr/bin/env node
/**
 * Procura cada candidato na Overture Maps, no OpenStreetMap e na Wikipédia, para sugerir posição e site. Grava em
 * `candidatos.json` todas as opções achadas, nunca só a escolhida.
 *
 * Uso: pnpm coleta:identidade <CC> [--regiao <id>] [--so-osm] [--pasta <pasta de ensaio>]
 *
 * `--regiao` procura só os lugares de uma região e deixa os das outras como estão.
 * `--so-osm` só atualiza as opções do OpenStreetMap e deixa as outras como estão.
 *
 * O que `coleta:descobrir` já tinha achado (`descobertos.json`, mesmo `slug`) continua como prova:
 * a Wikidata e o Wikivoyage só são consultados lá.
 *
 * Antes de procurar, garante as cercas do país, das regiões e das cidades (`coleta:cercas`). O que as
 * bases acharem fora delas é negado e vai para `fora-da-cerca.json`, para conferência.
 *
 * Em país grande, as bases são consultadas só em volta dos candidatos, uma área por vez.
 *
 * O que já foi preenchido à mão (`lat`, `lng`, `wikipediaTitle`, `paginas`) não muda. O nome é
 * comparado com `name`, `localName` e, se existir, a lista opcional `outrosNomes`. Guia que não
 * cobre o país inteiro precisa de `area` (south, west, north, east) em candidatos.json.
 */
import {
  AREA_PARA_DIVIDIR,
  areaDoGuia,
  dentroDeAlguma,
  juntarCaixas,
  retanguloDoPais,
  tamanhoEmGraus,
} from './area.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { garantirCercas } from './cercar.mjs';
import { lerCercas, opcaoNaCerca } from './cercas.mjs';
import {
  ErroDeUso,
  executar,
  gravarJson,
  lerArgumentos,
  lerCandidatos,
  lerJson,
} from './comum.mjs';
import { nomesDoLugar } from './nomes.mjs';
import {
  CREDITO_DO_OSM,
  opcoesDoOpenStreetMap,
  registrosDoOpenStreetMap,
} from './openstreetmap.mjs';
import { lugaresDaOverture } from './overture.mjs';
import {
  SEMELHANCA_MINIMA,
  confirmarPosicao,
  criarBuscaPorNome,
  criarPesos,
  melhorSemelhanca,
  organizarOpcoes,
  provasGuardadas,
} from './posicoes.mjs';
import { IdiomaIndisponivel, buscarTitulos, idiomasDoPais, pesquisar } from './wikipedia.mjs';

/** Sites que não são do próprio lugar ou que a coleta não pode usar */
const SITE_IGNORADO = /(?:^|\.)(?:tripadvisor|google|goo)\.[a-z.]+$/;

/** País pequeno: um retângulo só. Grande: em volta de cada candidato, ou da cidade dele. */
function areasDosCandidatos(pais, dados, lugares) {
  if (dados.area) return [areaDoGuia(pais, dados.area)];
  const inteiro = retanguloDoPais(pais);
  if (inteiro && tamanhoEmGraus(inteiro) <= AREA_PARA_DIVIDIR) return [areaDoGuia(pais)];
  const cercas = lerCercas(pais);
  const caixas = lugares.flatMap((l) => {
    if (Number.isFinite(l.lat) && Number.isFinite(l.lng)) return [[l.lat, l.lng, l.lat, l.lng]];
    const cidades = Object.entries(cercas?.regioes[l.regionId]?.cidades ?? {});
    return cidades
      .filter(([chave]) => chave === l.city || chave.startsWith(`${l.city} (`))
      .flatMap(([, c]) => c.caixas);
  });
  return caixas.length > 0 ? juntarCaixas(caixas, 0.1) : [areaDoGuia(pais)];
}

/** Uma área por vez, com o avanço no registro, sem repetir o que aparece em duas. */
async function porArea(nome, areas, cache, buscar) {
  const registros = new Map();
  for (const [i, area] of areas.entries()) {
    console.log(`${nome}: consultando a área ${i + 1} de ${areas.length}...`);
    const pasta = areas.length > 1 ? path.join(cache, `area-${i}`) : cache;
    for (const r of await buscar(area, pasta)) registros.set(r.id ?? r, r);
  }
  return [...registros.values()];
}

const mapaDasAreas = (areas, cache) =>
  porArea(
    'openstreetmap',
    areas,
    cache,
    async (area, pasta) => (await registrosDoOpenStreetMap(area, pasta)).registros,
  );

async function overtureDasAreas(areas, cache) {
  let versao;
  const lugares = await porArea('overture', areas, cache, async (area, pasta) => {
    const recorte = await lugaresDaOverture(area, pasta);
    ({ versao } = recorte);
    return recorte.lugares;
  });
  return { versao, lugares };
}

function opcaoDaOverture(registro, semelhanca) {
  return {
    origem: `overture:${registro.fonte}`,
    nome: registro.nomes[0] ?? null,
    lat: registro.lat,
    lng: registro.lng,
    semelhanca,
    sites: registro.sites.filter(
      (s) => URL.canParse(s) && !SITE_IGNORADO.test(new URL(s).hostname),
    ),
    localidade: registro.localidade,
    pais: registro.pais,
    categoria: registro.categoria,
    ...(registro.situacao && registro.situacao !== 'open' ? { situacao: registro.situacao } : {}),
    id: registro.id,
  };
}

function opcaoDaWikipedia(artigo, semelhanca) {
  return {
    origem: `wikipedia:${artigo.idioma}`,
    nome: artigo.titulo,
    ...artigo.posicao,
    semelhanca,
    ...(artigo.wikidata ? { id: artigo.wikidata } : {}),
  };
}

/** Artigos com posição dentro da área, por slug. Idioma que falha é avisado e não derruba o resto. */
async function procurarNaWikipedia({ lugares, idiomas, areas, peso }) {
  const porSlug = new Map(lugares.map((l) => [l.slug, []]));
  const falhas = new Map();
  for (const idioma of idiomas) {
    const guardar = (artigos, quais) => {
      for (const lugar of quais) {
        const lista = porSlug.get(lugar.slug);
        for (const artigo of artigos) {
          if (!artigo.posicao || !dentroDeAlguma(artigo.posicao, areas)) continue;
          if (lista.some((o) => o.origem === `wikipedia:${idioma}` && o.nome === artigo.titulo))
            continue;
          const indicado = lugar.wikipediaTitle === artigo.titulo && lugar.wikipediaLang === idioma;
          const semelhanca = indicado ? 1 : melhorSemelhanca(lugar, artigo, peso);
          lista.push(opcaoDaWikipedia(artigo, semelhanca));
        }
      }
    };
    try {
      const titulos = lugares.flatMap((l) => [
        ...nomesDoLugar(l),
        ...(l.wikipediaTitle && l.wikipediaLang === idioma ? [l.wikipediaTitle] : []),
      ]);
      guardar(await buscarTitulos(idioma, titulos), lugares);

      // A busca livre custa um pedido por lugar: só para quem ainda não tem artigo de mesmo nome
      const semArtigo = lugares.filter(
        (l) => !porSlug.get(l.slug).some((o) => o.semelhanca > 0.999),
      );
      const sugeridos = [];
      for (const lugar of semArtigo) {
        // Sem a cidade: "Manastir Ostrog Cetinje" traria o mosteiro de Cetinje
        sugeridos.push(...(await pesquisar(idioma, lugar.localName || lugar.name)));
      }
      if (sugeridos.length > 0) guardar(await buscarTitulos(idioma, sugeridos), semArtigo);
    } catch (erro) {
      if (!(erro instanceof IdiomaIndisponivel)) throw erro;
      falhas.set(`wikipedia:${idioma}`, erro.message);
    }
  }
  return { porSlug, falhas };
}

/** Só sugere o título quando há um único artigo com o mesmo nome e a posição não o desmente. */
function sugerirArtigo(opcoes, confirmacao) {
  const artigos = opcoes.filter((o) => o.origem.startsWith('wikipedia:') && o.nomeIgual);
  const assuntos = new Set(artigos.map((o) => o.id ?? `${o.origem} ${o.nome}`));
  if (assuntos.size !== 1) return null;
  if (!confirmacao.confirmada || !confirmacao.origens.some((o) => o.startsWith('wikipedia:')))
    return null;
  return { titulo: artigos[0].nome, idioma: artigos[0].origem.split(':')[1] };
}

function relatar(lugar, opcoes, omitidas, confirmacao, notas) {
  const iguais = opcoes.filter((o) => o.nomeIgual);
  const maior = Math.max(
    0,
    ...iguais.flatMap((a) => iguais.map((b) => a.distanciasM[opcoes.indexOf(b)])),
  );
  const sites = [
    ...new Set(
      iguais.flatMap((o) => o.sites ?? []).map((s) => new URL(s).hostname.replace(/^www\./, '')),
    ),
  ];
  console.log(`\n${lugar.slug} (${lugar.localName || lugar.name})`);
  if (confirmacao.confirmada) {
    console.log(
      `  posição CONFIRMADA: ${confirmacao.origens.join(' e ')}, a ${confirmacao.metros} m uma da outra`,
    );
  } else {
    console.log(`  posição em dúvida: ${confirmacao.motivo}`);
  }
  console.log(`  ${opcoes.length} opção(ões), ${iguais.length} com o mesmo nome`);
  if (maior > 1000) {
    console.log(
      `  ATENÇÃO: opções de mesmo nome a até ${Math.round(maior / 1000)} km uma da outra`,
    );
  }
  if (sites.length > 1) console.log(`  ATENÇÃO: sites diferentes citados: ${sites.join(', ')}`);
  else if (sites.length === 1) console.log(`  site citado: ${sites[0]}`);
  if (omitidas > 0) console.log(`  ${omitidas} opção(ões) menos parecida(s) não foram gravadas`);
  if (opcoes.length === 0) {
    console.log('  nada achado; se o lugar tem outro nome, acrescente "outrosNomes": ["..."]');
  }
  for (const nota of notas) console.log(`  ${nota}`);
}

/** Slug → opções que `coleta:descobrir` achou, se houve descoberta. */
function opcoesDaDescoberta(pasta, lugares) {
  const arquivo = path.join(pasta, 'descobertos.json');
  if (!fs.existsSync(arquivo)) return new Map();
  const slugs = new Set(lugares.map((l) => l.slug));
  return new Map(
    (lerJson(arquivo).lugares ?? [])
      .filter((l) => slugs.has(l.slug))
      .map((l) => [l.slug, l.opcoesDePosicao ?? []]),
  );
}

/** Os lugares da região pedida, ou todos. */
export function lugaresDaRegiao(lugares, regiao) {
  if (!regiao) return lugares;
  const daRegiao = lugares.filter((l) => l.regionId === regiao);
  if (daRegiao.length > 0) return daRegiao;
  const regioes = [...new Set(lugares.map((l) => l.regionId))].join(', ');
  throw new ErroDeUso(`Região desconhecida: "${regiao}". Existem: ${regioes}`);
}

const ehDoOsm = (opcao) => opcao.origem === 'openstreetmap';

/** Troca só as opções do OpenStreetMap; a situação de cada posição sai de `coleta:posicoes`. */
async function atualizarOsm({ pais, areas, cache, arquivo, dados, lugares, julgar }) {
  const registros = await mapaDasAreas(areas, cache);
  const doOsm = opcoesDoOpenStreetMap(lugares, registros, { pais });
  let achados = 0;
  for (const lugar of lugares) {
    const novas = doOsm.get(lugar.slug).filter((o) => opcaoNaCerca(julgar, lugar, o));
    if (novas.length > 0) achados++;
    const outras = (lugar.opcoesDePosicao ?? []).filter((o) => !ehDoOsm(o));
    lugar.opcoesDePosicao = organizarOpcoes([...outras, ...novas]).opcoes;
  }
  if (dados.lugares.some((l) => l.opcoesDePosicao?.some(ehDoOsm))) {
    dados.creditoDoOpenStreetMap = CREDITO_DO_OSM;
  }
  gravarJson(arquivo, dados);
  console.log(
    `OpenStreetMap: ${registros.length} registros com nome na área; ` +
      `${achados} de ${lugares.length} lugares têm opção nele.`,
  );
}

async function main(argv) {
  const {
    pais,
    pasta,
    cache,
    opcoes: pedido,
  } = lerArgumentos(argv, {
    'so-osm': { type: 'boolean', default: false },
    regiao: { type: 'string' },
  });
  const { arquivo, dados } = lerCandidatos({ pais, pasta });
  const lugares = lugaresDaRegiao(dados.lugares, pedido.regiao);
  const julgar = await garantirCercas({ pais, pasta });
  const areas = areasDosCandidatos(pais, dados, lugares);
  console.log(`${areas.length} área(s) para consultar`);
  if (pedido['so-osm']) {
    await atualizarOsm({ pais, areas, cache, arquivo, dados, lugares, julgar });
    return 0;
  }

  const negadas = [];
  const falhas = new Map();
  let overture = { lugares: [] };
  try {
    overture = await overtureDasAreas(areas, cache);
    const comSite = overture.lugares.filter((l) => l.sites.length > 0).length;
    console.log(
      `Overture ${overture.versao}: ${overture.lugares.length} registros na área, ${comSite} com site.`,
    );
  } catch (erro) {
    falhas.set('overture:', erro.message);
  }
  let osm = [];
  try {
    osm = await mapaDasAreas(areas, cache);
    console.log(`OpenStreetMap: ${osm.length} registros com nome na área.`);
  } catch (erro) {
    falhas.set('openstreetmap', erro.message);
  }
  const doOsm = opcoesDoOpenStreetMap(lugares, osm, { pais });
  const peso = criarPesos(overture.lugares.map((l) => l.nomes));
  const procurarNaOverture = criarBuscaPorNome(overture.lugares);
  const descobertas = opcoesDaDescoberta(pasta, lugares);

  const idiomas = idiomasDoPais(pais);
  for (const { wikipediaLang } of lugares) {
    if (wikipediaLang && !idiomas.includes(wikipediaLang)) idiomas.push(wikipediaLang);
  }
  const wiki = await procurarNaWikipedia({ lugares, idiomas, areas, peso });
  for (const [origem, motivo] of wiki.falhas) falhas.set(origem, motivo);

  let confirmados = 0;
  for (const lugar of lugares) {
    // Base que não respondeu hoje não apaga o que já tinha sido achado nela
    const antigas = (lugar.opcoesDePosicao ?? []).filter(
      (o) =>
        [...falhas.keys()].some((origem) => o.origem.startsWith(origem)) &&
        !wiki.porSlug
          .get(lugar.slug)
          .some((nova) => nova.origem === o.origem && nova.nome === o.nome),
    );
    const novas = [
      ...procurarNaOverture(lugar).map((r) => opcaoDaOverture(r, melhorSemelhanca(lugar, r, peso))),
      ...doOsm.get(lugar.slug),
      ...wiki.porSlug.get(lugar.slug),
      ...antigas,
    ];
    const achadas = [
      ...novas,
      ...provasGuardadas({
        novas,
        anteriores: lugar.opcoesDePosicao,
        descobertas: descobertas.get(lugar.slug),
      }),
    ];
    // O nome vem antes da cerca: medir a cerca de centenas de milhares de registros levava minutos
    const { opcoes, omitidas } = organizarOpcoes(
      achadas.filter((o) => o.semelhanca >= SEMELHANCA_MINIMA && opcaoNaCerca(julgar, lugar, o)),
    );
    const homonimas = achadas.filter(
      (o) => (o.nomeIgual ?? o.semelhanca > 0.999) && !opcaoNaCerca(julgar, lugar, o),
    );
    if (homonimas.length > 0)
      negadas.push({ slug: lugar.slug, city: lugar.city ?? null, homonimas });
    const confirmacao = confirmarPosicao(lugar, opcoes, pais);
    const notas = [];
    if (homonimas.length > 0)
      notas.push(`${homonimas.length} de mesmo nome NEGADA(S), fora da cerca`);

    lugar.opcoesDePosicao = opcoes;
    lugar.posicaoConfirmada = confirmacao.confirmada;
    if (confirmacao.confirmada) {
      confirmados++;
      if (!Number.isFinite(lugar.lat) || !Number.isFinite(lugar.lng)) {
        lugar.lat = confirmacao.lat;
        lugar.lng = confirmacao.lng;
        if (confirmacao.posicaoFonte) lugar.posicaoFonte = confirmacao.posicaoFonte;
        notas.push(`posição preenchida: ${lugar.lat}, ${lugar.lng}`);
      }
    } else if (Number.isFinite(lugar.lat)) {
      notas.push('a posição que já estava preenchida foi mantida');
    }
    const artigo = lugar.wikipediaTitle ? null : sugerirArtigo(opcoes, confirmacao);
    if (artigo) {
      lugar.wikipediaTitle = artigo.titulo;
      lugar.wikipediaLang = artigo.idioma;
      notas.push(`artigo preenchido: "${artigo.titulo}" (${artigo.idioma})`);
    }
    relatar(lugar, opcoes, omitidas, confirmacao, notas);
  }
  if (dados.lugares.some((l) => l.opcoesDePosicao?.some(ehDoOsm))) {
    dados.creditoDoOpenStreetMap = CREDITO_DO_OSM;
  }
  gravarJson(arquivo, dados);
  const arquivoDeFora = path.join(pasta, 'fora-da-cerca.json');
  const procurados = new Set(lugares.map((l) => l.slug));
  // Busca de uma região só: os negados das outras continuam anotados
  const outrasNegadas =
    pedido.regiao && fs.existsSync(arquivoDeFora)
      ? (lerJson(arquivoDeFora).lugares ?? []).filter((l) => !procurados.has(l.slug))
      : [];
  gravarJson(arquivoDeFora, {
    pais,
    lugares: [
      ...outrasNegadas,
      ...negadas.map(({ homonimas, ...l }) => ({
        ...l,
        negadas: homonimas.map(({ origem, nome, lat, lng }) => ({
          origem,
          nome,
          lat,
          lng,
          motivo: julgar({
            ...l,
            ...lugares.find((d) => d.slug === l.slug),
            slug: null,
            lat,
            lng,
          }).motivo,
        })),
      })),
    ],
  });

  console.log(`\n${confirmados} de ${lugares.length} posições confirmadas.`);
  for (const [origem, motivo] of falhas) {
    console.log(`NÃO CONSULTADA: ${origem.replace(/:$/, '')} (${motivo})`);
  }
  return falhas.has('overture:') ? 1 : 0;
}

executar(import.meta.url, main, { internet: true });
