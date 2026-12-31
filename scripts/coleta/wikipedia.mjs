/**
 * Pedidos à Wikipédia e ao Wikivoyage, poucos e com pausas entre eles: posição e título exato dos
 * artigos, e as páginas que ficam dentro de uma área.
 */
import { dentroDaArea } from './area.mjs';
import { detalharErro, distanciaM, pausa, redeBloqueou } from './comum.mjs';

/** A Wikimedia exige um contato: https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy */
export const USER_AGENT =
  'BordoTravelApp/1.0 (https://github.com/erickmwc/bordo; offline-travel-guide)';
const PAUSA_MS = 1000;
const TITULOS_POR_PEDIDO = 50;
const TENTATIVAS = 6;

/** Páginas por pedido na busca por área; o site só entrega até a 10.000ª */
const PAGINAS_POR_PEDIDO = 500;
const TEXTOS_POR_PEDIDO = 50;
const LIMITE_DA_BUSCA = 9000;

/**
 * Idiomas locais de cada país; inglês e português entram sempre. País fora da lista usa o idioma
 * principal que o próprio Node conhece.
 */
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

const idiomaPrincipal = (pais) => new Intl.Locale(`und-${pais.slice(0, 2)}`).maximize().language;

export const idiomasDoPais = (pais) => [
  ...new Set(['en', ...(IDIOMAS_LOCAIS[pais.slice(0, 2)] ?? [idiomaPrincipal(pais)]), 'pt']),
];

export class IdiomaIndisponivel extends Error {}

export async function consultar(idioma, parametros, projeto = 'wikipedia') {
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
      resposta = await fetch(`https://${idioma}.${projeto}.org/w/api.php`, {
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

const quatroPartes = ({ south, west, north, east }) => {
  const lat = (south + north) / 2;
  const lng = (west + east) / 2;
  return [
    { south, west, north: lat, east: lng },
    { south, west: lng, north: lat, east },
    { south: lat, west, north, east: lng },
    { south: lat, west: lng, north, east },
  ];
};

/**
 * Páginas com posição dentro da área. Com `comTexto`, traz também o texto de cada uma. Área com
 * páginas demais é dividida em quatro.
 */
export async function paginasNaArea(
  idioma,
  area,
  { projeto = 'wikipedia', comTexto = false } = {},
) {
  const centro = { lat: (area.south + area.north) / 2, lng: (area.west + area.east) / 2 };
  const raioKm = Math.ceil(
    Math.max(
      distanciaM(centro, { lat: area.south, lng: area.west }),
      distanciaM(centro, { lat: area.north, lng: area.east }),
    ) / 1000,
  );
  const paginas = new Map();
  let continuar = {};
  do {
    const dados = await consultar(
      idioma,
      {
        generator: 'search',
        gsrsearch: `nearcoord:${raioKm}km,${centro.lat.toFixed(5)},${centro.lng.toFixed(5)}`,
        gsrnamespace: '0',
        gsrlimit: String(comTexto ? TEXTOS_POR_PEDIDO : PAGINAS_POR_PEDIDO),
        gsrinfo: 'totalhits',
        prop: `coordinates|pageprops${comTexto ? '|revisions' : ''}`,
        ppprop: 'disambiguation|wikibase_item',
        colimit: 'max',
        ...(comTexto ? { rvprop: 'content', rvslots: 'main' } : {}),
        ...continuar,
      },
      projeto,
    );
    if ((dados.query?.searchinfo?.totalhits ?? 0) > LIMITE_DA_BUSCA) {
      const partes = [];
      for (const parte of quatroPartes(area)) {
        partes.push(...(await paginasNaArea(idioma, parte, { projeto, comTexto })));
      }
      return [...new Map(partes.map((p) => [p.titulo, p])).values()];
    }
    for (const pagina of dados.query?.pages ?? []) {
      const lida = paginas.get(pagina.title) ?? { idioma, titulo: pagina.title };
      if (pagina.pageprops?.disambiguation !== undefined) lida.desambiguacao = true;
      lida.wikidata ??= pagina.pageprops?.wikibase_item;
      const posicao = pagina.coordinates?.[0];
      if (posicao) lida.posicao = { lat: posicao.lat, lng: posicao.lon };
      lida.texto ??= pagina.revisions?.[0]?.slots?.main?.content;
      paginas.set(pagina.title, lida);
    }
    continuar = dados.continue;
  } while (continuar);
  return [...paginas.values()].filter(
    (p) => !p.desambiguacao && p.posicao && dentroDaArea(p.posicao, area),
  );
}
