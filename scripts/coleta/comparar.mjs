/**
 * Compara os lugares achados entre si, sem cortar nenhum: diz quais parecem o mesmo lugar e separa
 * em três faixas o que é passeio, o que merece um olhar e o que quase nunca é passeio. Não usa IA.
 *
 * As faixas olham os sinais juntos (guia de viagem, site, tombamento, Wikipédias) e o tipo. Só a
 * nota engana: a praça de trânsito, citada nos guias só como parada de bonde, passa na frente do museu
 * pequeno que tem ficha própria.
 */
import { distanciaM } from './comum.mjs';
import { TIPOS_COMUNS, palavrasDoNome } from './nomes.mjs';

export const FAIXAS = {
  1: 'PASSEIO: vários sinais de que vale a visita',
  2: 'OLHAR: pode valer, decida um por um',
  3: 'POUCO PROVÁVEL: quase nunca é passeio, mas confira os nomes',
};

const FAMOSO = 3;
const RAIO_MESMO_NOME_M = 1500;
/** O Wikivoyage às vezes erra a posição em quilômetros */
const RAIO_DA_FICHA_M = 15_000;
const RAIO_VIZINHO_M = 80;
/** Página citada por mais lugares que isto é de uma rede, e não de um lugar */
const MAXIMO_POR_SITE = 2;

/** "Bratislava", "palác" e "kostol" estão em dezenas de nomes: não provam nada */
const VEZES_DE_PALAVRA_INCOMUM = 12;

const SEM_TIPO = new Set(['outro', 'atração', 'lugar histórico', undefined, null]);
const PASSEIO = new Set([
  'museu',
  'galeria',
  'castelo',
  'fortificação',
  'fortificação ou palácio',
  'palácio',
  'edifício histórico',
  'ruínas',
  'sítio arqueológico',
  'mosteiro',
  'mirante',
  'torre',
  'farol',
  'estátua',
  'monumento',
  'memorial',
  'fonte',
  'jardim',
  'mercado',
  'loja ou feira',
  'centro cultural',
  'teatro ou ópera',
  'zoológico',
  'aquário',
  'ciência',
  'parque de diversões',
  'parque nacional',
  'cachoeira',
  'caverna',
  'vulcão',
  'cânion',
  'atração',
  'passeio ou atividade',
]);
const INSTITUICAO =
  /(^|[^\p{L}])(škola|školy|gymnázium|banka|ústav|poliklinika|nemocnica|nadácia|federácia|únia|poisťovňa|akadémia|fakult\p{L}*|faculdade|facultad|faculty|school|escola|escuela|colegio|colégio|liceo|liceu|bank|banco|hospital|clínica|clinic|ministerio|ministério|ministry|embajada|embaixada|embassy|sindicato|instituto|institute|business cent\p{L}+|biznis centrum|towers?)(?![\p{L}])/iu;

/** Rua, praça e ponte aparecem nos guias como endereço: a menção sozinha não diz que são passeio */
const SO_PASSAGEM = new Set(['praça', 'ponte', 'outro', 'bairro', 'trilha']);

const doGuia = (f) => f.origem.startsWith('wikivoyage');
const sinaisDe = (l) => l.importancia ?? {};

/** `{ faixa, motivo }`: a faixa do lugar e, na 3, por que ele foi parar lá. */
export function faixaDoLugar(lugar) {
  const s = sinaisDe(lugar);
  const ficha = (lugar.fontes ?? []).some(doGuia);
  const citado = (s.guiasDoWikivoyage ?? 0) > 0;
  const guia = ficha || (citado && !SO_PASSAGEM.has(lugar.tipo));
  const famoso = (s.idiomasNaWikipedia ?? 0) >= FAMOSO;
  const apoios = [s.siteProprio, s.patrimonio, famoso].filter(Boolean).length;
  if (s.patrimonioMundial || (guia && apoios > 0)) return { faixa: 1 };
  if (guia || citado) return { faixa: 2 };
  if (INSTITUICAO.test(lugar.name)) return { faixa: 3, motivo: 'escola, banco ou escritório' };
  if (famoso && apoios > 1 && !SO_PASSAGEM.has(lugar.tipo)) return { faixa: 1 };
  if (famoso || s.patrimonio) return { faixa: 2 };
  if (PASSEIO.has(lugar.tipo) && (s.siteProprio || s.basesIndependentes > 1)) return { faixa: 2 };
  return { faixa: 3, motivo: 'nenhum guia de viagem cita' };
}

const nomesDe = (l) => [l.name, l.localName, ...(l.outrosNomes ?? [])].filter(Boolean);
const igual = (a, b) => a.size === b.size && [...a].every((p) => b.has(p));
const proprias = (palavras) => new Set([...palavras].filter((p) => !TIPOS_COMUNS.has(p)));

/** "http://www.danubiana.sk/" e "https://danubiana.sk" são a mesma página. */
function enderecoDoSite(url) {
  try {
    const { hostname, pathname, search } = new URL(url);
    return `${hostname.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}${search}`;
  } catch {
    return null;
  }
}

/** Só em guia de viagem ou no mapa: sem item na Wikidata nem artigo que diga qual lugar é */
const semIdentidade = (l) =>
  (l.fontes ?? []).length > 0 && !l.fontes.some((f) => /^wiki(data|pedia)/.test(f.origem));

/**
 * Para cada slug, o lugar mais citado com que ele se parece e por quê: `Map<slug, { de, motivo }>`.
 * É só um aviso: quem junta ou separa é quem escolhe.
 */
export function acharParecidos(lugares) {
  const fichas = lugares.map((lugar) => {
    const palavras = nomesDe(lugar).map(palavrasDoNome);
    return {
      lugar,
      palavras,
      proprias: palavras.map(proprias).filter((p) => p.size > 0),
      sites: (lugar.paginas ?? [])
        .filter((p) => p.tipo === 'oficial')
        .map((p) => enderecoDoSite(p.url))
        .filter(Boolean),
      semItem: semIdentidade(lugar),
    };
  });
  const usos = new Map();
  const vezes = new Map();
  for (const f of fichas) {
    for (const site of new Set(f.sites)) usos.set(site, (usos.get(site) ?? 0) + 1);
    for (const p of new Set(f.proprias.flatMap((x) => [...x])))
      vezes.set(p, (vezes.get(p) ?? 0) + 1);
  }
  const incomum = (p) => vezes.get(p) <= VEZES_DE_PALAVRA_INCOMUM;
  const rara = (palavras) => [...palavras].some(incomum);
  for (const f of fichas) {
    f.incomuns = f.proprias.map((x) => new Set([...x].filter(incomum))).filter((x) => x.size > 0);
  }

  const motivoDoPar = (a, b) => {
    const metros = distanciaM(a.lugar, b.lugar);
    if (metros > RAIO_DA_FICHA_M) return null;
    if (a.sites.some((s) => usos.get(s) <= MAXIMO_POR_SITE && b.sites.includes(s))) {
      return 'mesmo site';
    }
    const tiposIguais = a.lugar.tipo === b.lugar.tipo;
    const tipoServe = tiposIguais || SEM_TIPO.has(a.lugar.tipo) || SEM_TIPO.has(b.lugar.tipo);
    const nomeIgual = a.palavras.some((x) => x.size > 0 && b.palavras.some((y) => igual(x, y)));
    if (nomeIgual && tipoServe && metros <= RAIO_MESMO_NOME_M) return 'mesmo nome';
    // "Hrad Devín" e "Devín": sem o tipo, sobra o mesmo nome próprio
    const proprioIgual = a.proprias.some((x) => rara(x) && b.proprias.some((y) => igual(x, y)));
    if (proprioIgual && tipoServe && metros <= RAIO_MESMO_NOME_M) return 'mesmo nome próprio';
    if (!a.semItem && !b.semItem) return null;
    // A ficha do guia vem em outra língua e às vezes com a posição errada
    const dentro = (x, y) => [...x].every((p) => y.has(p));
    if (tipoServe && a.incomuns.some((x) => b.incomuns.some((y) => dentro(x, y) || dentro(y, x)))) {
      return 'nome próprio em comum';
    }
    if (tiposIguais && !SEM_TIPO.has(a.lugar.tipo) && metros <= RAIO_VIZINHO_M) {
      return 'mesmo tipo, ao lado';
    }
    return null;
  };

  const nota = (f) => sinaisDe(f.lugar).nota ?? 0;
  fichas.sort((a, b) => nota(b) - nota(a));
  const parecidos = new Map();
  fichas.forEach((ficha, i) => {
    for (let j = 0; j < i; j++) {
      const motivo = motivoDoPar(ficha, fichas[j]);
      if (motivo) {
        parecidos.set(ficha.lugar.slug, { de: fichas[j].lugar, motivo });
        return;
      }
    }
  });
  return parecidos;
}
