/**
 * Escolhe, no texto das páginas baixadas, os parágrafos que contam a história do lugar ou dizem o
 * que se vê nele. Só conta palavras: não resume, não traduz e não muda nada, para o trecho continuar
 * existindo na página.
 */
import { latinizar } from './comum.mjs';
import { nomeComum } from './descoberta.mjs';
import { nomesDoLugar, palavrasDoNome, parecidas } from './posicoes.mjs';

export const LIMITE_POR_LUGAR = 1500;
const LIMITE_POR_TRECHO = 600;
const PARAGRAFO_MINIMO = 80;
/** Texto corrido do PDF e de algumas páginas vem quebrado em linhas: juntar não vale, a prova some */
const PONTOS_MINIMOS = 2;

/** Começos de palavra, sem acento: português, inglês, espanhol, francês, italiano e alemão. */
const inicios = (texto) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${texto.trim().split(/\s+/).join('|')})`, 'gu');
const HISTORIA = inicios(`
  constru built build erbaut gebaut errich costrui bati(?!sm) erigi erected edific fund(?:ad|ou|ation|aci) found(?:ed|ation)
  fondat fonde gegrund inaugur opened abert[ao] abiert eroffn restaur restor renov rebuil reconstr
  secul(?!ar) centur siecle siglo jahrhundert dinast dynast imperi empire konig king rei\\b rey\\b roi\\b
  guerra war\\b krieg guerre batalh battle siege cerco assedi conquist ataque attack pirat corsar
  coloni slave escrav esclav arqueolog archaeol archeolog prehist neolit roman[aoe]?s?\\b medieval mittelalter
  arquitet architect architekt archit descobr discover decouv scopert histor origin antig ancien ancient
  destru destroy zerstor terremot earthquake erup prison prisao tradition tradic legend lenda
`);
const O_QUE_SE_VE = inicios(`
  fachad facade fassade altar talha painel paine[il]s azulej tiles? mosaic fresc afresc pint(?:ur|ad) paint gemald
  escultur sculpt estatu statu torre tower turm cupul dome kuppel colun column arcos? arches nave\\b
  colec collec sammlung coleccio exib exposi exhib ausstell acervo pecas artef sala room jardin garden jardim
  vista view aussicht mirador panoram paisag landscape landschaft vue\\b areia sand arena(?:l|s)? duna dune
  agua water wasser rocha rock falesi cliff penhasc cratera crater krater vulc volcan lava caverna cave gruta
  ruina ruin muralh wall mauer canh[ao] cannon casario casas houses maisons colorid colorful colourful colore
  pedra stone stein marmor marble marbre madeira wood palm tartarug turtle aves birds oiseaux coral recife reef
  trilha trail sentier wanderweg pra[cç]a square platz igreja church eglise kirche porto harbour harbor
`);
const DATA = /\b(?:1[0-9]{3}|20[0-2]\d)\b|\b[IVX]{2,5}\b(?=[^\p{L}]|$)/gu;
const LIXO =
  /cookie|privacy|privacidad|javascript|newsletter|copyright|©|all rights|direitos reservados|log ?in|sign (?:in|up)|subscribe|inscreva|carrinho|add to cart|book now|reserve (?:ja|agora|now)|check-?in|whatsapp|e-?mail|facebook|instagram|compartilh|share this|leia tambem|read more|related posts|terms (?:of|and)|per night|por noite|desde €|from €|isbn|doi:|retrieved|archived from|consultado em|\^ /i;
const ENDERECO = /https?:\/\/|www\.|@[\w-]+\./;

/** Rodapé dos artigos: dali para baixo só há referências e links */
const FIM_DO_ARTIGO =
  /^(?:references|referencias|notes|notas|further reading|bibliography|bibliografia|external links|ligacoes externas|see also|ver tambem|einzelnachweise|weblinks|references et notes|notes et references|note)(?:\s*\[.*\])?$/;
const NOTA_DE_RODAPE = /^(?:↑|\^|\d+(?: \d+)* ["“«])|\((?:in|em) \p{Lu}\p{L}+\)\.? /u;
const POPULACAO = /\b(?:population|populacao|census|censo|poblacion|einwohner|habitants)\b/;

const contar = (texto, padrao) => texto.match(padrao)?.length ?? 0;
const semPontuacao = (texto) =>
  ` ${latinizar(texto)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

/** Nota do trecho para cada tema; 0 quando não serve. */
export function pontuar(texto) {
  if (LIXO.test(latinizar(texto)) || ENDERECO.test(texto)) return { historia: 0, oQueSeVe: 0 };
  const limpo = latinizar(texto);
  const datas = Math.min(3, contar(texto, DATA));
  // Contagem de habitantes tem ano, mas não é história
  const historia = Math.min(5, contar(limpo, HISTORIA)) + datas - (POPULACAO.test(limpo) ? 2 : 0);
  const oQueSeVe = Math.min(6, contar(limpo, O_QUE_SE_VE));
  return {
    historia: historia >= PONTOS_MINIMOS ? historia : 0,
    oQueSeVe: oQueSeVe >= PONTOS_MINIMOS ? oQueSeVe : 0,
  };
}

/** Parágrafo de verdade: frases com ponto, e não menu, lista de links ou tabela. */
function ehParagrafo(linha) {
  if (linha.length < PARAGRAFO_MINIMO || linha.includes('\t')) return false;
  if (NOTA_DE_RODAPE.test(linha)) return false;
  const palavras = linha.split(/\s+/);
  const maiusculas = palavras.filter((p) => /^\p{Lu}/u.test(p)).length;
  return /[.!?…»”"]\s*(?:\[\d+\])*\s*$|[.!?] /.test(linha) && maiusculas / palavras.length < 0.6;
}

/**
 * Corta em fim de frase, começando na primeira frase útil (com `cita`, na que fala do lugar). Devolve
 * um pedaço exato do texto.
 */
export function encurtar(paragrafo, limite, cita = null) {
  if (paragrafo.length <= limite) return paragrafo;
  const frases = [
    ...paragrafo.matchAll(/.+?(?:[.!?…](?:\[\d+\])*(?=\s+["“«(]?[\p{Lu}\d])|$)/gsu),
  ].map((m) => ({ inicio: m.index + m[0].search(/\S/), fim: m.index + m[0].length, texto: m[0] }));
  const nota = (f) => {
    const { historia, oQueSeVe } = pontuar(f.texto);
    return historia + oQueSeVe;
  };
  let primeira = frases.findIndex((f) => (cita ? cita(f.texto) : nota(f) > 0));
  if (primeira < 0) primeira = 0;
  const { inicio } = frases[primeira];
  let fim = inicio;
  for (const frase of frases.slice(primeira)) {
    if (frase.fim - inicio > limite) break;
    fim = frase.fim;
  }
  // Uma frase só já passa do limite: corta entre palavras
  if (fim === inicio) {
    const corte = paragrafo.slice(inicio, inicio + limite);
    fim = inicio + Math.max(corte.lastIndexOf(' '), 0);
  }
  return paragrafo.slice(inicio, fim).trim();
}

/**
 * Procura as palavras próprias do nome; o tipo e a cidade não bastam para dizer que é este lugar. Em
 * nome comprido basta a maior parte: a página escreve "igreja" onde a lista diz "pró-catedral".
 */
function criarBusca(lugar) {
  const daCidade = palavrasDoNome(lugar.baseCity ?? '');
  const listas = nomesDoLugar(lugar)
    .map((nome) => {
      const todas = [...palavrasDoNome(nomeComum(nome))];
      const proprias = todas.filter((p) => !daCidade.has(p));
      return proprias.length > 0 ? proprias : todas;
    })
    .filter((lista) => lista.length > 0);
  return (texto) => {
    const palavras = new Set(semPontuacao(nomeComum(texto)).trim().split(' '));
    const tem = (p) => palavras.has(p) || [...palavras].some((q) => parecidas(p, q));
    return listas.some((lista) => {
      const achadas = lista.filter(tem).length;
      return achadas === lista.length || (achadas >= 2 && achadas / lista.length >= 0.6);
    });
  };
}

/**
 * Trechos de um lugar. `copias` são as páginas baixadas (`[{ url, texto }]`) e `soDele(url)` diz se a
 * página é só deste lugar; nas divididas com outros, o parágrafo precisa citar o nome.
 */
export function escolherTrechos(lugar, copias, soDele = () => true) {
  const cita = criarBusca(lugar);
  const candidatos = [];
  const vistos = new Set();
  copias.forEach(({ url, texto }, ordem) => {
    const todas = texto.split('\n');
    const fim = todas.findIndex((l, i) => i > 5 && FIM_DO_ARTIGO.test(latinizar(l.trim())));
    const linhas = fim < 0 ? todas : todas.slice(0, fim);
    const inicio = linhas.slice(0, 40).join('\n').slice(0, 1500);
    // Página própria: o artigo dele, ou a que fala dele logo no começo ou no endereço
    const propria =
      soDele(url) &&
      (/^https?:\/\/[a-z-]+\.wikipedia\.org\//.test(url) ||
        cita(inicio) ||
        cita(decodificarEndereco(url)));
    linhas.forEach((linha, posicao) => {
      if (!ehParagrafo(linha)) return;
      const chave = semPontuacao(linha);
      const citado = cita(linha);
      if (vistos.has(chave) || (!propria && !citado)) return;
      // Chamada para outra página, cortada no meio
      // "Serra Malagueta: ...", numa página de outro lugar, também não
      const titulo = linha.match(/^([^.:]{3,60}?)\s?:\s/)?.[1];
      if (titulo && /^\p{Lu}/u.test(titulo) && !cita(titulo) && titulo.split(' ').length <= 6)
        return;
      if (!citado && /(?:\.\.\.|…)$/.test(linha)) return;
      vistos.add(chave);
      const trecho = encurtar(linha, LIMITE_POR_TRECHO, propria ? null : cita);
      const notas = pontuar(trecho);
      const tema = notas.historia >= notas.oQueSeVe ? 'historia' : 'oQueSeVe';
      const nota = Math.max(notas.historia, notas.oQueSeVe);
      if (nota === 0) return;
      candidatos.push({
        tema,
        url,
        texto: trecho,
        // Quem cita o lugar e vem antes, na página mais oficial, fala mais dele
        nota: nota + (citado ? 3 : 0) + 2 / (1 + posicao / 20) - ordem * 0.5,
      });
    });
  });
  candidatos.sort((a, b) => b.nota - a.nota);

  const escolhidos = [];
  let total = 0;
  const tentar = (candidato) => {
    if (!candidato || escolhidos.includes(candidato)) return;
    const sobra = LIMITE_POR_LUGAR - total;
    if (candidato.texto.length > sobra) return;
    escolhidos.push(candidato);
    total += candidato.texto.length;
  };
  // Primeiro o melhor de cada tema, para um não ocupar o espaço todo
  tentar(candidatos.find((c) => c.tema === 'historia'));
  tentar(candidatos.find((c) => c.tema === 'oQueSeVe'));
  candidatos.forEach(tentar);
  return escolhidos.map(({ tema, url, texto }) => ({ tema, url, texto }));
}

function decodificarEndereco(url) {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return '';
  }
}
