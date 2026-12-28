/** Compara nomes e posições das bases abertas com os candidatos. Só contas, sem internet. */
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

export function limiteDoLugar({ category, name = '', localName = '' }) {
  return ['park', 'village'].includes(category) ||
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
function parecidas(a, b) {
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

/** Os idiomas da Wikipédia copiam a posição uns dos outros: contam como uma origem só. */
const origemIndependente = (origem) => (origem.startsWith('wikipedia:') ? 'wikipedia' : origem);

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
      (!o.pais || o.pais === pais.slice(0, 2)) &&
      (!manual || distanciaM(manual, o) <= limite),
  );
  const pares = [];
  let copias = false;
  servem.forEach((a, i) => {
    for (const b of servem.slice(i + 1)) {
      if (origemIndependente(a.origem) === origemIndependente(b.origem)) continue;
      const metros = distanciaM(a, b);
      if (metros < COPIA_M) copias = true;
      else if (metros <= limite) pares.push({ a, b, metros });
    }
  });
  if (pares.length === 0) {
    return {
      confirmada: false,
      motivo: copias
        ? 'duas origens no mesmíssimo ponto: uma copiou a outra'
        : 'sem duas origens independentes de acordo',
    };
  }
  pares.sort((x, y) => x.metros - y.metros);
  const [par] = pares;
  if (pares.some((p) => distanciaM(p.a, par.a) > 2 * limite)) {
    return { confirmada: false, motivo: 'há mais de um lugar com este nome e duas origens' };
  }
  // Para lago e parque, o ponto do artigo; para um prédio, o ponto da base de lugares
  const wiki = [par.a, par.b].find((o) => o.origem.startsWith('wikipedia:'));
  const base = [par.a, par.b].find((o) => o !== wiki);
  const { lat, lng } = (limite === LIMITE_AREA_M && wiki) || base;
  return { confirmada: true, lat, lng, metros: par.metros, origens: [par.a.origem, par.b.origem] };
}
