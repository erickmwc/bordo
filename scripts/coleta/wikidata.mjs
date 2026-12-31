/** Itens da Wikidata com posição dentro de uma área, lidos pelo serviço público de consultas. */
import { detalharErro, pausa, redeBloqueou } from './comum.mjs';
import { IdiomaIndisponivel, USER_AGENT } from './wikipedia.mjs';

const SERVICO = 'https://query.wikidata.org/sparql';
const PAUSA_MS = 500;
const TENTATIVAS = 5;
const ITENS_POR_PEDIDO = 1000;
const TIPOS_POR_PEDIDO = 40;
/** Área com mais itens que isto é dividida em quatro */
const ITENS_POR_AREA = 20_000;
/** Artigos criados em massa por programa: não dizem que o lugar é conhecido */
const ARTIGOS_DE_ROBO = /^(?:ceb|sv|war|arz|ce|tt|vi|min|azb)\.wikipedia\.org$/;

export const valor = (linha, chave) => linha[chave]?.value;
export const codigo = (endereco) => endereco?.slice(endereco.lastIndexOf('/') + 1);

export async function perguntar(consulta) {
  let motivo;
  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
    await pausa(PAUSA_MS);
    let resposta;
    try {
      resposta = await fetch(SERVICO, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
        body: new URLSearchParams({ query: consulta }),
        signal: AbortSignal.timeout(90_000),
      });
      if (resposta.ok) return (await resposta.json()).results.bindings;
      motivo = `erro ${resposta.status}`;
      await resposta.body?.cancel();
    } catch (erro) {
      motivo = detalharErro(erro);
      if (redeBloqueou(motivo)) {
        throw new IdiomaIndisponivel('bloqueada pela rede deste ambiente');
      }
    }
    const segundos = Number(resposta?.headers.get('retry-after')) || 0;
    await pausa(Math.min(120_000, Math.max(segundos * 1000, 3000 * (tentativa + 1))));
  }
  throw new IdiomaIndisponivel(`não respondeu (${motivo})`);
}

const caixa = ({ south, west, north, east }) => `SERVICE wikibase:box {
  ?i wdt:P625 ?ponto.
  bd:serviceParam wikibase:cornerSouthWest "Point(${west} ${south})"^^geo:wktLiteral;
    wikibase:cornerNorthEast "Point(${east} ${north})"^^geo:wktLiteral.
}`;

async function itensNaArea(area) {
  const [conta] = await perguntar(`SELECT (COUNT(*) AS ?n) WHERE { ${caixa(area)} }`);
  if (Number(valor(conta, 'n')) > ITENS_POR_AREA) {
    const lat = (area.south + area.north) / 2;
    const lng = (area.west + area.east) / 2;
    const itens = new Map();
    for (const parte of [
      { ...area, north: lat, east: lng },
      { ...area, north: lat, west: lng },
      { ...area, south: lat, east: lng },
      { ...area, south: lat, west: lng },
    ]) {
      for (const [id, item] of await itensNaArea(parte)) itens.set(id, item);
    }
    return itens;
  }
  const linhas = await perguntar(`SELECT ?i ?lat ?lng WHERE {
    ${caixa(area)}
    ?i p:P625/psv:P625 ?v. ?v wikibase:geoLatitude ?lat; wikibase:geoLongitude ?lng.
  }`);
  const itens = new Map();
  for (const linha of linhas) {
    const id = codigo(valor(linha, 'i'));
    // Item com duas posições fica com a primeira
    if (!itens.has(id)) {
      itens.set(id, {
        id,
        lat: Number(Number(valor(linha, 'lat')).toFixed(6)),
        lng: Number(Number(valor(linha, 'lng')).toFixed(6)),
      });
    }
  }
  return itens;
}

async function emLotes(ids, tamanho, tarefa) {
  for (let i = 0; i < ids.length; i += tamanho) {
    await tarefa(
      ids
        .slice(i, i + tamanho)
        .map((id) => `wd:${id}`)
        .join(' '),
    );
  }
}

/** Acrescenta tipos, país, site e sinais de fechado a cada item. */
async function lerTipos(itens) {
  await emLotes([...itens.keys()], ITENS_POR_PEDIDO, async (valores) => {
    const linhas = await perguntar(`SELECT ?i ?chave ?dado WHERE {
      VALUES ?i { ${valores} }
      { ?i wdt:P31 ?dado. BIND("tipos" AS ?chave) }
      UNION { ?i wdt:P17/wdt:P297 ?dado. BIND("paises" AS ?chave) }
      UNION { ?i wdt:P856 ?dado. BIND("sites" AS ?chave) }
      UNION { ?i wdt:P1435 ?dado. BIND("patrimonio" AS ?chave) }
      UNION { ?i wdt:P3999|wdt:P576 ?dado. BIND("fim" AS ?chave) }
    }`);
    for (const linha of linhas) {
      const item = itens.get(codigo(valor(linha, 'i')));
      const chave = valor(linha, 'chave');
      const dado = valor(linha, 'dado');
      (item[chave] ??= []).push(['tipos', 'patrimonio'].includes(chave) ? codigo(dado) : dado);
    }
  });
}

/** Acrescenta nomes nos idiomas pedidos e os artigos de cada item. */
async function lerNomesEArtigos(itens, idiomas) {
  const lista = idiomas.map((i) => `"${i}"`).join(', ');
  await emLotes([...itens.keys()], ITENS_POR_PEDIDO, async (valores) => {
    const nomes = await perguntar(`SELECT ?i ?nome (LANG(?nome) AS ?idioma) ?principal WHERE {
      VALUES ?i { ${valores} }
      { ?i rdfs:label ?nome. BIND(true AS ?principal) }
      UNION { ?i skos:altLabel ?nome. BIND(false AS ?principal) }
      FILTER(LANG(?nome) IN (${lista}, "mul"))
    }`);
    for (const linha of nomes) {
      const item = itens.get(codigo(valor(linha, 'i')));
      if (valor(linha, 'principal') === 'true') {
        (item.nomes ??= {})[valor(linha, 'idioma')] = valor(linha, 'nome');
      } else (item.outrosNomes ??= []).push(valor(linha, 'nome'));
    }
    const artigos = await perguntar(`SELECT ?i ?artigo WHERE {
      VALUES ?i { ${valores} }
      ?artigo schema:about ?i.
      FILTER(CONTAINS(STR(?artigo), ".wikipedia.org/") || CONTAINS(STR(?artigo), ".wikivoyage.org/"))
    }`);
    for (const linha of artigos) {
      const { hostname, pathname, href } = new URL(valor(linha, 'artigo'));
      const item = itens.get(codigo(valor(linha, 'i')));
      const [idioma, projeto] = hostname.split('.');
      if (projeto === 'wikivoyage') item.wikivoyage = (item.wikivoyage ?? 0) + 1;
      else if (!ARTIGOS_DE_ROBO.test(hostname)) item.idiomas = (item.idiomas ?? 0) + 1;
      if (idiomas.includes(idioma)) {
        (item.artigos ??= []).push({
          projeto,
          idioma,
          titulo: decodeURIComponent(pathname.replace('/wiki/', '')).replaceAll('_', ' '),
          url: href,
        });
      }
    }
  });
}

/**
 * Para cada tipo, quais das `raizes` ele é: "capela" é "edifício religioso". Pede todos os tipos acima
 * e escolhe aqui: com a lista de raízes na pergunta, o serviço passa do tempo dele e não responde.
 */
async function lerRaizes(tipos, raizes) {
  const queridas = new Set(raizes);
  const porTipo = {};
  await emLotes(tipos, TIPOS_POR_PEDIDO, async (valores) => {
    const linhas = await perguntar(`SELECT DISTINCT ?t ?raiz WHERE {
      VALUES ?t { ${valores} }
      ?t wdt:P279* ?raiz.
    }`);
    for (const linha of linhas) {
      const raiz = codigo(valor(linha, 'raiz'));
      if (queridas.has(raiz)) (porTipo[codigo(valor(linha, 't'))] ??= []).push(raiz);
    }
  });
  return porTipo;
}

/**
 * `extras`: itens citados pela Wikipédia ou pelo Wikivoyage que não têm posição na Wikidata.
 * `noPais(ponto)` tira de saída os vizinhos que o retângulo pega: em Montenegro são a maior parte.
 * `interessa(item)` decide, pelo tipo e pelo país, para quais vale pedir nomes e artigos.
 */
export async function lugaresDaWikidata({ area, idiomas, raizes, extras = [], noPais, interessa }) {
  const itens = new Map([...(await itensNaArea(area))].filter(([, item]) => noPais(item)));
  for (const id of extras) if (!itens.has(id)) itens.set(id, { id });
  await lerTipos(itens);
  const tipos = [...new Set([...itens.values()].flatMap((i) => i.tipos ?? []))];
  const raizesPorTipo = await lerRaizes(tipos, raizes);
  for (const item of itens.values()) {
    item.raizes = [...new Set((item.tipos ?? []).flatMap((t) => raizesPorTipo[t] ?? []))];
  }
  const escolhidos = new Map([...itens].filter(([, item]) => interessa(item)));
  await lerNomesEArtigos(escolhidos, idiomas);
  return [...itens.values()];
}
