/** Posição e título exato de artigos da Wikipédia, com poucos pedidos e pausas entre eles. */
import { detalharErro, pausa, redeBloqueou } from './comum.mjs';

/** A Wikimedia exige um contato: https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy */
const USER_AGENT = 'BordoTravelApp/1.0 (https://github.com/erickmwc/bordo; offline-travel-guide)';
const PAUSA_MS = 1000;
const TITULOS_POR_PEDIDO = 50;
const TENTATIVAS = 6;

/** Idiomas locais de cada país; inglês e português entram sempre. */
const IDIOMAS_LOCAIS = {
  ME: ['sr', 'sh'],
  RS: ['sr', 'sh'],
  BA: ['bs', 'sr', 'hr'],
  HR: ['hr'],
  SI: ['sl'],
  AL: ['sq'],
  MK: ['mk'],
  BG: ['bg'],
  RO: ['ro'],
  GR: ['el'],
  HU: ['hu'],
  CZ: ['cs'],
  SK: ['sk'],
  PL: ['pl'],
  AT: ['de'],
  DE: ['de'],
  CH: ['de', 'fr', 'it'],
  ES: ['es'],
  FR: ['fr'],
  IT: ['it'],
  BE: ['nl', 'fr'],
  NL: ['nl'],
  DK: ['da'],
  SE: ['sv'],
  NO: ['no'],
  FI: ['fi'],
  TR: ['tr'],
  JP: ['ja'],
  AR: ['es'],
  CL: ['es'],
  UY: ['es'],
  PE: ['es'],
  MX: ['es'],
};

export const idiomasDoPais = (pais) => [
  ...new Set(['en', ...(IDIOMAS_LOCAIS[pais.slice(0, 2)] ?? []), 'pt']),
];

export class IdiomaIndisponivel extends Error {}

async function consultar(idioma, parametros) {
  const corpo = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    ...parametros,
  });
  let motivo;
  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
    await pausa(PAUSA_MS);
    let resposta;
    try {
      resposta = await fetch(`https://${idioma}.wikipedia.org/w/api.php`, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT },
        body: corpo,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (erro) {
      motivo = detalharErro(erro);
      if (redeBloqueou(motivo)) {
        throw new IdiomaIndisponivel('bloqueada pela rede deste ambiente');
      }
      await pausa(2000 * (tentativa + 1));
      continue;
    }
    if (resposta.ok) {
      const dados = await resposta.json();
      if (!dados.error) return dados;
      motivo = dados.error.code;
    } else {
      motivo = `erro ${resposta.status}`;
      await resposta.body?.cancel();
    }
    // Quando recusa por excesso (429), o site diz quantos segundos esperar
    const segundos = Number(resposta.headers.get('retry-after')) || 0;
    await pausa(Math.min(120_000, Math.max(segundos * 1000, 3000 * (tentativa + 1))));
  }
  throw new IdiomaIndisponivel(`não respondeu (${motivo})`);
}

/**
 * Artigos dos títulos pedidos: título final, outros nomes (redirecionamentos e outros idiomas),
 * posição e item da Wikidata. Páginas de desambiguação ficam de fora.
 */
export async function buscarTitulos(idioma, titulos) {
  const artigos = new Map();
  const unicos = [
    ...new Set(titulos.map((t) => t.replace(/[|#<>[\]{}_]/g, ' ').trim()).filter(Boolean)),
  ];
  for (let i = 0; i < unicos.length; i += TITULOS_POR_PEDIDO) {
    let continuar = {};
    do {
      const dados = await consultar(idioma, {
        titles: unicos.slice(i, i + TITULOS_POR_PEDIDO).join('|'),
        redirects: '1',
        prop: 'coordinates|pageprops|redirects|langlinks',
        ppprop: 'disambiguation|wikibase_item',
        colimit: 'max',
        rdlimit: 'max',
        lllimit: 'max',
        ...continuar,
      });
      for (const pagina of dados.query?.pages ?? []) {
        if (pagina.missing || pagina.invalid) continue;
        const artigo = artigos.get(pagina.title) ?? {
          idioma,
          titulo: pagina.title,
          nomes: new Set([pagina.title]),
        };
        if (pagina.pageprops?.disambiguation !== undefined) artigo.desambiguacao = true;
        artigo.wikidata ??= pagina.pageprops?.wikibase_item;
        const posicao = pagina.coordinates?.[0];
        if (posicao) {
          artigo.posicao = {
            lat: Number(posicao.lat.toFixed(6)),
            lng: Number(posicao.lon.toFixed(6)),
          };
        }
        for (const r of pagina.redirects ?? []) artigo.nomes.add(r.title);
        for (const l of pagina.langlinks ?? []) artigo.nomes.add(l.title);
        artigos.set(pagina.title, artigo);
      }
      continuar = dados.continue;
    } while (continuar);
  }
  return [...artigos.values()]
    .filter((a) => !a.desambiguacao)
    .map((a) => ({ ...a, nomes: [...a.nomes] }));
}

/** Títulos sugeridos pela busca da Wikipédia para um texto livre. */
export async function pesquisar(idioma, texto) {
  const dados = await consultar(idioma, {
    list: 'search',
    srsearch: texto,
    srlimit: '5',
    srprop: '',
  });
  return (dados.query?.search ?? []).map((r) => r.title);
}
