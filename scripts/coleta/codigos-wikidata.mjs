#!/usr/bin/env node
/**
 * Acha o código da Wikidata ("Q90") de cada lugar de um guia e grava em
 * `data/countries/<CC>/wikidata.json`. O `country:build` leva o código para o guia, no campo `wikidata`.
 *
 * Uso: pnpm coleta:wikidata <CC>
 *
 * O código vem do artigo da Wikipédia indicado no lugar ou, sem artigo, de um item com o mesmo nome.
 * Nos dois casos a posição e o tipo precisam combinar; o que não combina vai para `duvidas`, e o
 * guia fica sem código. `fixos` é escrito à mão e vale mais que a busca (`null` = não existe item).
 * O `wikidataId` do guia continua sendo o slug: as viagens salvas reconhecem os lugares por ele.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  distanciaM,
  ErroDeUso,
  executar,
  gravarJson,
  lerArgumentos,
  lerJson,
} from './comum.mjs';
import { nomeComum, nomesDoLugar } from './nomes.mjs';
import { criarPesos, limiteDoLugar, semelhanca } from './posicoes.mjs';
import { codigo, perguntar, valor } from './wikidata.mjs';
import { buscarTitulos, idiomasDoPais } from './wikipedia.mjs';

const NOMES_POR_PEDIDO = 300;
const ITENS_POR_PEDIDO = 300;
const NOME_IGUAL = 0.999;
const NOME_PARECIDO = 0.5;
/** Lugar grande (parque, serra, vila) de nome igual: o ponto do mapa pode ser qualquer um dele */
const LIMITE_GRANDE_M = 5000;
/** Nome igual e artigo indicado no lugar: a distância só precisa afastar homônimo de outra cidade */
const LIMITE_DO_ARTIGO_M = 2000;
const LIMITE_GRANDE_DO_ARTIGO_M = 40_000;
/** Tipos que nunca são o lugar visitado: pessoa, empresa, página de lista e de desambiguação */
const TIPO_ERRADO = new Set(['Q5', 'Q4830453', 'Q783794', 'Q13406463', 'Q4167410']);
/** Cidade, vila, aldeia, município, bairro e divisão administrativa (com os subtipos) */
const RAIZES_DE_CIDADE = 'Q515 Q3957 Q532 Q5084 Q15284 Q123705 Q2983893 Q56061 Q37800986'.split(
  ' ',
);
/** Povoado, localidade e "cidade ou vila", sem os subtipos: neles há mosteiro, forte e ruína */
const POVOADO = new Set(['Q486972', 'Q3257686', 'Q7930989']);

/** Lugares do guia, com as joias primeiro, como no `country:build`. */
export function lerLugares(pasta) {
  const arquivos = [];
  if (fs.existsSync(path.join(pasta, 'full.json'))) arquivos.push(path.join(pasta, 'full.json'));
  const regioes = path.join(pasta, 'regions');
  if (fs.existsSync(regioes)) {
    const joia = (nome) => Number(nome.startsWith('hidden-gems'));
    const nomes = fs.readdirSync(regioes).filter((n) => n.endsWith('.json'));
    nomes.sort((a, b) => joia(b) - joia(a) || a.localeCompare(b));
    arquivos.push(...nomes.map((n) => path.join(regioes, n)));
  }
  const lugares = new Map();
  for (const arquivo of arquivos) {
    for (const lugar of lerJson(arquivo).places ?? []) {
      if (lugar.slug && !lugares.has(lugar.slug)) lugares.set(lugar.slug, lugar);
    }
  }
  return [...lugares.values()];
}

/** Decide se o item é o lugar. Devolve `{ nota, metros }` ou `{ motivo }`. */
export function julgarItem(lugar, item, { peso, doArtigo = false } = {}) {
  if (item.tipos.some((t) => TIPO_ERRADO.has(t))) return { motivo: 'o item não é um lugar' };
  const mesmo = (n) => n && item.nomes.some((m) => nomeComum(n) === nomeComum(m));
  // Bairro que é a própria atração leva o mesmo nome (Skadarlija, Baščaršija). Praia, igreja ou
  // mirante com o nome do povoado é outra coisa
  const bairroQueSeVisita =
    lugar.category === 'attraction' && (mesmo(lugar.localName) || mesmo(lugar.name));
  if (item.cidade && lugar.category !== 'village' && !bairroQueSeVisita) {
    return { motivo: 'o item é a cidade ou o bairro, não o lugar' };
  }
  if (item.pontos.length === 0) return { motivo: 'o item não tem posição' };
  const metros = Math.min(...item.pontos.map((p) => distanciaM(lugar, p)));
  const opcoes = { cidade: lugar.baseCity ?? lugar.city ?? '', naCidade: true, peso };
  const nota = Math.max(
    0,
    ...nomesDoLugar(lugar).flatMap((n) => item.nomes.map((m) => semelhanca(n, m, opcoes))),
  );
  let limite = limiteDoLugar(lugar);
  if (nota >= NOME_IGUAL) {
    const grande = limite >= 1000;
    if (doArtigo) limite = grande ? LIMITE_GRANDE_DO_ARTIGO_M : LIMITE_DO_ARTIGO_M;
    else if (grande) limite = LIMITE_GRANDE_M;
  }
  if (metros > limite) {
    return { motivo: `a posição do item fica a ${metros} m`, metros, nota };
  }
  if (nota < (doArtigo ? NOME_PARECIDO : NOME_IGUAL)) {
    return { motivo: 'o nome do item é outro', metros, nota };
  }
  return { nota, metros };
}

/** Um código por lugar: quando dois disputam o mesmo, fica o de nome mais parecido e mais perto. */
export function resolverDisputas(achados) {
  const porId = new Map();
  for (const [slug, a] of achados) {
    if (!porId.has(a.id)) porId.set(a.id, []);
    porId.get(a.id).push({ slug, ...a });
  }
  const codigos = new Map();
  const repetidos = new Map();
  for (const [id, lista] of porId) {
    lista.sort((a, b) => b.nota - a.nota || a.metros - b.metros || a.slug.localeCompare(b.slug));
    codigos.set(lista[0].slug, id);
    for (const { slug } of lista.slice(1)) {
      repetidos.set(slug, { id, motivo: `mesmo item de "${lista[0].slug}"` });
    }
  }
  return { codigos, repetidos };
}

/** Itens e nomes dos artigos indicados nos lugares. Sem idioma anotado, tenta os do país. */
async function itensDosArtigos(lugares, idiomas) {
  const achados = new Map();
  const nomes = new Map();
  for (const idioma of new Set([...lugares.map((l) => l.wikipediaLang), ...idiomas])) {
    if (!idioma) continue;
    const quais = lugares.filter(
      (l) =>
        l.wikipediaTitle &&
        (l.wikipediaLang ? l.wikipediaLang === idioma : idiomas.includes(idioma)),
    );
    const artigos = await buscarTitulos(
      idioma,
      quais.map((l) => l.wikipediaTitle),
    );
    const porTitulo = new Map(artigos.flatMap((a) => a.nomes.map((n) => [n.toLowerCase(), a])));
    for (const a of artigos) porTitulo.set(a.titulo.toLowerCase(), a);
    for (const lugar of quais) {
      const chave = lugar.wikipediaTitle.replaceAll('_', ' ').trim().toLowerCase();
      const artigo = porTitulo.get(chave);
      const id = artigo?.wikidata;
      if (!id) continue;
      nomes.set(id, [...(nomes.get(id) ?? []), ...artigo.nomes]);
      const lista = achados.get(lugar.slug) ?? [];
      if (!lista.includes(id)) achados.set(lugar.slug, [...lista, id]);
    }
  }
  return { achados, nomes };
}

const texto = (t) => JSON.stringify(t.trim());

/** Itens com posição e exatamente um dos nomes do lugar, em qualquer um dos idiomas. */
async function itensDosNomes(lugares, idiomas) {
  const porNome = new Map();
  for (const lugar of lugares) {
    for (const nome of nomesDoLugar(lugar)) {
      const limpo = nome.trim();
      porNome.set(limpo, [...(porNome.get(limpo) ?? []), lugar.slug]);
    }
  }
  const pares = [...porNome.keys()].flatMap((n) => idiomas.map((i) => `${texto(n)}@${i}`));
  const achados = new Map();
  for (let i = 0; i < pares.length; i += NOMES_POR_PEDIDO) {
    const linhas = await perguntar(`SELECT DISTINCT ?i ?nome WHERE {
      VALUES ?nome { ${pares.slice(i, i + NOMES_POR_PEDIDO).join(' ')} }
      ?i rdfs:label|skos:altLabel ?nome; wdt:P625 ?ponto.
    }`);
    for (const linha of linhas) {
      const id = codigo(valor(linha, 'i'));
      for (const slug of porNome.get(valor(linha, 'nome')) ?? []) {
        achados.set(slug, (achados.get(slug) ?? new Set()).add(id));
      }
    }
  }
  return new Map([...achados].map(([slug, ids]) => [slug, [...ids]]));
}

/** Nomes, posições e tipos dos itens. */
export async function lerItens(ids, idiomas) {
  const itens = new Map(
    ids.map((id) => [id, { id, nomes: [], pontos: [], tipos: [], cidade: false }]),
  );
  const lista = idiomas.map((i) => `"${i}"`).join(', ');
  const raizes = RAIZES_DE_CIDADE.map((r) => `wd:${r}`).join(' ');
  for (let i = 0; i < ids.length; i += ITENS_POR_PEDIDO) {
    const valores = ids
      .slice(i, i + ITENS_POR_PEDIDO)
      .map((id) => `wd:${id}`)
      .join(' ');
    const linhas = await perguntar(`SELECT ?i ?chave ?dado WHERE {
      VALUES ?i { ${valores} }
      { ?i rdfs:label|skos:altLabel ?dado. FILTER(LANG(?dado) IN (${lista}, "mul")) BIND("nome" AS ?chave) }
      UNION { ?i wdt:P625 ?dado. BIND("ponto" AS ?chave) }
      UNION { ?i wdt:P31 ?dado. BIND("tipo" AS ?chave) }
    }`);
    for (const linha of linhas) {
      const item = itens.get(codigo(valor(linha, 'i')));
      const dado = valor(linha, 'dado');
      const chave = valor(linha, 'chave');
      if (chave === 'nome') item.nomes.push(dado);
      else if (chave === 'tipo') item.tipos.push(codigo(dado));
      else {
        const [, lng, lat] = dado.match(/^Point\((\S+) (\S+)\)$/i) ?? [];
        if (lat) item.pontos.push({ lat: Number(lat), lng: Number(lng) });
      }
    }
  }
  const tipos = [...new Set([...itens.values()].flatMap((i) => i.tipos))];
  const deCidade = new Set(POVOADO);
  for (let i = 0; i < tipos.length; i += 100) {
    const linhas = await perguntar(`SELECT DISTINCT ?t WHERE {
      VALUES ?t { ${tipos
        .slice(i, i + 100)
        .map((t) => `wd:${t}`)
        .join(' ')} }
      VALUES ?r { ${raizes} }
      ?t wdt:P279* ?r.
    }`);
    for (const linha of linhas) deCidade.add(codigo(valor(linha, 't')));
  }
  for (const item of itens.values()) {
    // Ruína ou forte que também é povoado continua valendo
    item.cidade = item.tipos.length > 0 && item.tipos.every((t) => deCidade.has(t));
  }
  return itens;
}

const ordenado = (mapa) =>
  Object.fromEntries([...mapa].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

async function main(argv) {
  const { pais } = lerArgumentos(argv);
  const pasta = path.join(ROOT, 'data/countries', pais);
  const lugares = lerLugares(pasta);
  if (lugares.length === 0) throw new ErroDeUso(`Nenhum lugar em data/countries/${pais}`);
  const arquivo = path.join(pasta, 'wikidata.json');
  const fixos = fs.existsSync(arquivo) ? (lerJson(arquivo).fixos ?? {}) : {};
  const idiomas = [
    ...new Set(
      [...idiomasDoPais(pais), 'sr'].filter((i) => i !== 'sr' || /^(ME|RS|BA)/.test(pais)),
    ),
  ];
  // A Wikidata separa as escritas do sérvio e o português do Brasil
  const deItens = [...idiomas, 'pt-br', ...(idiomas.includes('sr') ? ['sr-el', 'sr-ec'] : [])];
  const peso = criarPesos(lugares.map(nomesDoLugar));

  const livres = lugares.filter((l) => !(l.slug in fixos));
  const { achados: doArtigo, nomes } = await itensDosArtigos(livres, idiomas);
  console.log(`${pais}: ${doArtigo.size} lugares com artigo; procurando os nomes...`);
  const doNome = await itensDosNomes(livres, deItens);
  const ids = [...new Set([...doArtigo.values(), ...doNome.values()].flat())];
  const itens = await lerItens(ids, deItens);
  for (const [id, outros] of nomes) itens.get(id).nomes.push(...outros);

  const achados = new Map();
  const duvidas = new Map();
  for (const lugar of livres) {
    const julgar = (lista, artigo) =>
      (lista ?? []).map((id) => ({
        id,
        ...julgarItem(lugar, itens.get(id), { peso, doArtigo: artigo }),
      }));
    const opcoes = [
      ...julgar(doArtigo.get(lugar.slug), true),
      ...julgar(doNome.get(lugar.slug), false),
    ];
    const boas = opcoes.filter((o) => !o.motivo);
    boas.sort((a, b) => b.nota - a.nota || a.metros - b.metros);
    if (boas[0]) achados.set(lugar.slug, boas[0]);
    else if (doArtigo.has(lugar.slug)) {
      duvidas.set(lugar.slug, { id: opcoes[0].id, motivo: opcoes[0].motivo });
    }
  }
  const { codigos, repetidos } = resolverDisputas(achados);
  for (const [slug, duvida] of repetidos) duvidas.set(slug, duvida);

  gravarJson(arquivo, { fixos, codigos: ordenado(codigos), duvidas: ordenado(duvidas) });
  const total = codigos.size + Object.values(fixos).filter(Boolean).length;
  console.log(
    `${pais}: ${total} de ${lugares.length} lugares com código; ${duvidas.size} em dúvida ` +
      `(${repetidos.size} disputam um item já usado).`,
  );
}

executar(import.meta.url, main, { internet: true });
