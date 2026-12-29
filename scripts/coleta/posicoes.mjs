/** Compara nomes e posições das bases abertas com os candidatos. Só contas, sem internet. */
import { FOLGA_DO_CONTORNO_M, dentroDaArea, distanciaDoContornoM } from './area.mjs';
import { distanciaM, latinizar } from './comum.mjs';

const LIMITE_M = 300;
const LIMITE_AREA_M = 1000;
/** Duas bases no mesmíssimo ponto: uma copiou a outra, e isso não prova nada */
const COPIA_M = 2;
/** Abaixo disto os nomes têm pouco em comum */
const SEMELHANCA_MINIMA = 0.5;
const MAXIMO_DE_OPCOES = 40;
const LIGACOES = new Set(
  'a as o os e i u na no da de do das dos em the of and in at la le el di del der die das und'.split(
    ' ',
  ),
);
/** Lugar grande: duas fontes podem marcar pontos diferentes dele */
const NOME_DE_AREA =
  /\b(?:lago|lagoa|parque|canion|desfiladeiro|vila|aldeia|jezero|kanjon|selo|lake|canyon|gorge|village|national park|nacionalni park)\b/;

/** `grande: true` vem de `coleta:descobrir`: praia, serra, vale, ilha. */
export function limiteDoLugar({ category, name = '', localName = '', grande = false }) {
  return grande ||
    ['park', 'village'].includes(category) ||
    NOME_DE_AREA.test(latinizar(`${name} ${localName ?? ''}`))
    ? LIMITE_AREA_M
    : LIMITE_M;
}

/** "Đurđevića", "Djurdjevica" e "Ђурђевића" viram a mesma palavra. */
export function palavrasDoNome(nome) {
  const todas = latinizar((nome ?? '').replace(/\([^)]*\)/g, ' '))
    .replace(/dj/g, 'd')
    .match(/[\p{L}\p{N}]+/gu);
  const uteis = (todas ?? []).filter((p) => !LIGACOES.has(p));
  return new Set(uteis);
}

/** Palavra rara pesa mais: "Crno" diz muito, "restoran" diz pouco. */
export function criarPesos(listasDeNomes) {
  const frequencia = new Map();
  for (const nomes of listasDeNomes) {
    for (const palavra of new Set(nomes.flatMap((n) => [...palavrasDoNome(n)]))) {
      frequencia.set(palavra, (frequencia.get(palavra) ?? 0) + 1);
    }
  }
  const total = listasDeNomes.length + 1;
  return (palavra) => Math.log(1 + total / (frequencia.get(palavra) ?? 1));
}

/** "jezero" e "jezera" são a mesma palavra em outra forma */
export function parecidas(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i >= 5 && a.length - i <= 3 && b.length - i <= 3;
}

/**
 * De 0 a 1; só dá 1 quando as palavras são as mesmas. O nome da cidade não conta quando só um dos
 * lados o escreve ("Žabljak, Crno jezero"), desde que o lugar seja mesmo daquela cidade.
 */
export function semelhanca(nomeA, nomeB, { cidade = '', naCidade = false, peso = () => 1 } = {}) {
  let a = palavrasDoNome(nomeA);
  let b = palavrasDoNome(nomeB);
  const daCidade = palavrasDoNome(cidade);
  const semCidade = (palavras, outras) => {
    const resto = new Set([...palavras].filter((p) => !daCidade.has(p) || outras.has(p)));
    return resto.size > 0 ? resto : palavras;
  };
  const aOriginal = a;
  if (naCidade) a = semCidade(a, b);
  b = semCidade(b, aOriginal);
  if (a.size === 0 || b.size === 0) return 0;

  let comum = 0;
  let total = 0;
  for (const p of a) {
    const par = b.has(p) ? p : [...b].find((q) => !a.has(q) && parecidas(p, q));
    total += peso(p);
    if (par) comum += peso(p) * (par === p ? 1 : 0.8);
  }
  for (const p of b) {
    if (!a.has(p) && ![...a].some((q) => !b.has(q) && parecidas(p, q))) total += peso(p);
  }
  return comum / total;
}

export const nomesDoLugar = (lugar) => [
  ...new Set([lugar.localName, lugar.name, ...(lugar.outrosNomes ?? [])].filter(Boolean)),
];

/** Quanto os nomes de um registro combinam com os do candidato. */
export function melhorSemelhanca(lugar, registro, peso) {
  const cidade = lugar.baseCity ?? '';
  const naCidade = [...palavrasDoNome(cidade)].some((p) =>
    palavrasDoNome(registro.localidade).has(p),
  );
  let melhor = 0;
  for (const a of nomesDoLugar(lugar)) {
    for (const b of registro.nomes) {
      melhor = Math.max(melhor, semelhanca(a, b, { cidade, naCidade, peso }));
    }
  }
  return melhor;
}

/** Ordena, numera e mede as distâncias entre todas as opções. */
export function organizarOpcoes(achadas) {
  const boas = achadas
    .filter((o) => o.semelhanca >= SEMELHANCA_MINIMA)
    .sort((a, b) => b.semelhanca - a.semelhanca || a.origem.localeCompare(b.origem));
  const opcoes = boas.slice(0, MAXIMO_DE_OPCOES).map((o) => ({
    ...o,
    semelhanca: Number(o.semelhanca.toFixed(2)),
    nomeIgual: o.semelhanca > 0.999,
  }));
  return {
    opcoes: opcoes.map((o) => ({ ...o, distanciasM: opcoes.map((outra) => distanciaM(o, outra)) })),
    omitidas: boas.length - opcoes.length,
  };
}

/** A Wikidata e os idiomas da Wikipédia copiam a posição uns dos outros: contam como uma origem só. */
export function origemIndependente(origem) {
  if (origem === 'wikidata' || origem.startsWith('wikipedia:')) return 'wikimedia';
  return origem.startsWith('wikivoyage:') ? 'wikivoyage' : origem;
}

const casasDecimais = (n) => String(n).split('.')[1]?.length ?? 0;

/** O Wikivoyage costuma repetir a posição da Wikidata com menos casas: isso é cópia, não prova. */
function umaCopiouAOutra(a, b, metros) {
  if (metros < COPIA_M) return true;
  const origens = [a, b].map((o) => origemIndependente(o.origem));
  if (!origens.includes('wikivoyage') || !origens.includes('wikimedia')) return false;
  return ['lat', 'lng'].every((eixo) => {
    const casas = Math.min(casasDecimais(a[eixo]), casasDecimais(b[eixo]));
    return Math.abs(a[eixo] - b[eixo]) <= 0.51 * 10 ** -casas;
  });
}

/**
 * Diz por que a posição não é exata o bastante, ou `null`. Três casas decimais são cerca de 100 m:
 * servem para uma praia, não para um prédio. Minutos inteiros (14°55') são quase 2 km.
 */
export function motivoDeArredondamento(lugar, { lat, lng }) {
  const casas = Math.max(casasDecimais(lat), casasDecimais(lng));
  const minimo = limiteDoLugar(lugar) === LIMITE_AREA_M ? 3 : 4;
  if (casas < minimo) return `ponto arredondado: só ${casas} casa(s) decimal(is)`;
  const minutoInteiro = (v) => Math.abs(v * 60 - Math.round(v * 60)) < 0.0035;
  if (minutoInteiro(lat) && minutoInteiro(lng)) {
    return 'ponto arredondado: graus e minutos inteiros, sem os segundos';
  }
  return null;
}

/**
 * Procura duas origens independentes, com o mesmo nome e perto uma da outra. Se isso acontecer em
 * dois lugares diferentes do mapa, não confirma nenhum: a escolha é de uma pessoa.
 */
export function confirmarPosicao(lugar, opcoes, pais) {
  const limite = limiteDoLugar(lugar);
  const manual = Number.isFinite(lugar.lat) && Number.isFinite(lugar.lng) ? lugar : null;
  const servem = opcoes.filter(
    (o) =>
      o.nomeIgual &&
      Number.isFinite(o.lat) &&
      (!o.pais || o.pais === pais.slice(0, 2)) &&
      (!manual || distanciaM(manual, o) <= limite),
  );
  const pares = [];
  let copias = false;
  servem.forEach((a, i) => {
    for (const b of servem.slice(i + 1)) {
      if (origemIndependente(a.origem) === origemIndependente(b.origem)) continue;
      const metros = distanciaM(a, b);
      if (umaCopiouAOutra(a, b, metros)) copias = true;
      else if (metros <= limite) pares.push({ a, b, metros });
    }
  });
  if (pares.length === 0) {
    return {
      confirmada: false,
      motivo: copias
        ? 'duas origens no mesmo ponto: uma copiou a outra'
        : 'sem duas origens independentes de acordo',
    };
  }
  pares.sort((x, y) => x.metros - y.metros);
  const [par] = pares;
  if (pares.some((p) => distanciaM(p.a, par.a) > 2 * limite)) {
    return { confirmada: false, motivo: 'há mais de um lugar com este nome e duas origens' };
  }
  // Para lago e parque, o ponto do artigo; para um prédio, o ponto da base de lugares
  const wiki = [par.a, par.b].find((o) => origemIndependente(o.origem) === 'wikimedia');
  const base = [par.a, par.b].find((o) => o !== wiki);
  const preferidas = limite === LIMITE_AREA_M && wiki ? [wiki, base] : [base, wiki ?? par.a];
  // Entre duas que concordam, a que não está arredondada
  const { lat, lng } = preferidas.find((o) => !motivoDeArredondamento(lugar, o)) ?? preferidas[0];
  return { confirmada: true, lat, lng, metros: par.metros, origens: [par.a.origem, par.b.origem] };
}

/** Site de onde a posição foi copiada à mão (`posicaoFonte`) → origem. */
function origemDoEndereco(endereco) {
  if (!URL.canParse(endereco ?? '')) return null;
  const host = new URL(endereco).hostname.replace(/^www\./, '');
  const [idioma, projeto] = host.split('.');
  if (['wikipedia', 'wikivoyage'].includes(projeto)) return `${projeto}:${idioma}`;
  return host === 'wikidata.org' ? 'wikidata' : host;
}

/** Para um lugar contra os outros da mesma região: metros até o mais próximo e quem o cerca. */
const VIZINHOS = 5;
const LONGE_DA_REGIAO_M = 5000;
function regiaoDesmentida(lugar, comPosicao) {
  if (!lugar.regionId) return null;
  const vizinhos = comPosicao
    .filter((l) => l !== lugar && l.regionId)
    .map((l) => ({ regionId: l.regionId, metros: distanciaM(l, lugar) }))
    .sort((a, b) => a.metros - b.metros);
  const daRegiao = vizinhos.filter((v) => v.regionId === lugar.regionId);
  if (daRegiao.length < 3 || vizinhos.length < VIZINHOS) return null;
  const perto = vizinhos.slice(0, VIZINHOS);
  if (perto.some((v) => v.regionId === lugar.regionId)) return null;
  const [{ metros }] = daRegiao;
  if (metros < LONGE_DA_REGIAO_M || metros < 3 * perto[0].metros) return null;
  return (
    `fora da região "${lugar.regionId}": está entre lugares de "${perto[0].regionId}", ` +
    `a ${Math.round(metros / 1000)} km do mais próximo da sua`
  );
}

/** Pares de lugares no mesmo ponto, sem comparar todos com todos. */
function lugaresNoMesmoPonto(comPosicao) {
  const iguais = new Map();
  const ordenados = [...comPosicao].sort((a, b) => a.lat - b.lat);
  const passo = (COPIA_M * 1.5) / 111_000;
  ordenados.forEach((a, i) => {
    for (let j = i + 1; j < ordenados.length && ordenados[j].lat - a.lat <= passo; j++) {
      const b = ordenados[j];
      if (distanciaM(a, b) > COPIA_M) continue;
      iguais.set(a, [...(iguais.get(a) ?? []), b.slug]);
      iguais.set(b, [...(iguais.get(b) ?? []), a.slug]);
    }
  });
  return iguais;
}

/**
 * Situação da posição de cada lugar: `confirmada`, `em_duvida` ou `reprovada`, com os motivos. Quem
 * não tem posição recebe a confirmada, se houver.
 *
 * `area` é o retângulo do guia, `contorno` são os anéis do país (`contornoDoPais`) e
 * `areasDasRegioes` vem de `regioes.json`. Região sem `area` é julgada pelos lugares vizinhos.
 */
export function avaliarPosicoes(lugares, { pais, area, contorno = [], areasDasRegioes = {} }) {
  const avaliados = lugares.map((lugar) => {
    const temPosicao = Number.isFinite(lugar.lat) && Number.isFinite(lugar.lng);
    const opcoes = [...(lugar.opcoesDePosicao ?? [])];
    const origem = temPosicao ? origemDoEndereco(lugar.posicaoFonte) : null;
    if (origem) opcoes.push({ origem, lat: lugar.lat, lng: lugar.lng, nomeIgual: true });
    const confirmacao = confirmarPosicao(lugar, opcoes, pais);
    const ponto = temPosicao ? lugar : confirmacao.confirmada ? confirmacao : null;
    return {
      ...lugar,
      lat: ponto?.lat ?? null,
      lng: ponto?.lng ?? null,
      opcoes,
      confirmacao,
      preenchida: !temPosicao && confirmacao.confirmada,
    };
  });
  const comPosicao = avaliados.filter((l) => l.lat !== null);
  const iguais = lugaresNoMesmoPonto(comPosicao);

  return avaliados.map((lugar) => {
    const { slug, lat, lng, confirmacao, preenchida, opcoes } = lugar;
    if (lat === null) {
      const motivo = opcoes.length > 0 ? confirmacao.motivo : 'nenhuma base aberta tem este nome';
      return { slug, situacao: 'em_duvida', motivos: [`sem posição: ${motivo}`] };
    }
    const motivos = [];
    const longe = distanciaDoContornoM(lugar, contorno);
    if (longe !== null && longe > FOLGA_DO_CONTORNO_M) {
      motivos.push(`fora do país: a ${Math.round(longe / 1000)} km dele`);
    } else if (area && !dentroDaArea(lugar, area)) motivos.push('fora da área do guia');
    const daRegiao = areasDasRegioes[lugar.regionId];
    if (daRegiao) {
      if (!dentroDaArea(lugar, daRegiao)) motivos.push(`fora da região "${lugar.regionId}"`);
    } else {
      const motivo = regiaoDesmentida(lugar, comPosicao);
      if (motivo) motivos.push(motivo);
    }
    if (iguais.has(lugar)) motivos.push(`mesmo ponto de: ${iguais.get(lugar).join(', ')}`);
    const arredondado = motivoDeArredondamento(lugar, lugar);
    if (arredondado) motivos.push(arredondado);

    const base = { slug, lat, lng, preenchida };
    if (motivos.length > 0) {
      // Uma posição melhor já achada nas bases, para quem for corrigir
      const melhor = opcoes.find(
        (o) =>
          o.nomeIgual &&
          Number.isFinite(o.lat) &&
          distanciaM(o, lugar) > COPIA_M &&
          !motivoDeArredondamento(lugar, o) &&
          (longe === null || distanciaDoContornoM(o, contorno) <= FOLGA_DO_CONTORNO_M),
      );
      return {
        ...base,
        situacao: 'reprovada',
        motivos,
        ...(melhor
          ? { sugestao: { origem: melhor.origem, lat: melhor.lat, lng: melhor.lng } }
          : {}),
      };
    }
    if (!confirmacao.confirmada) {
      return { ...base, situacao: 'em_duvida', motivos: [confirmacao.motivo] };
    }
    return {
      ...base,
      situacao: 'confirmada',
      origens: confirmacao.origens,
      motivos: [`${confirmacao.origens.join(' e ')} concordam, a ${confirmacao.metros} m`],
    };
  });
}
