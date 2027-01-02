/**
 * Confere se os números de um `valor` aparecem no `trecho`, aceitando as várias formas de escrever
 * a mesma hora (`8h`, `08:00`, `8 AM`, `8.00`) e o mesmo preço (`€ 5`, `5,00`, `5 EUR`).
 *
 * O trecho é lido com folga ("01.04" pode ser data, hora ou preço); o valor, com rigor. Dizer se o
 * número tem o sentido certo é trabalho da conferência da etapa 6.
 */
import { latinizar } from './comum.mjs';

const MOEDA = '(?:€|\\$|£|eur|euros?|evra|eura|usd|rsd|km|kn|din|r\\$)';
const HORA = "(?:h|hs|hrs?|hours?|horas?|sati|sata|sat|casova|casa|uhr|o'?clock|am|pm)";
const DIA_EM_MINUTOS = 24 * 60;
/** Início de número que não é a continuação de outro ("04" em "1.04") */
const INICIO = '(?<!\\d)(?<!\\d[.,:/])';

function preparar(texto) {
  const comExpoente = String(texto).replace(
    /(\d)([⁰¹²³⁴-⁹]{2})(?![⁰¹²³⁴-⁹])/g,
    (_, hora, minutos) => `${hora}:${minutos.normalize('NFKC')}`,
  );
  // "0900hrs", como escreve o turismo de Malta, é 09:00 (ano solto, sem "hrs", não muda)
  return latinizar(comExpoente.replace(/\b([01]\d|2[0-3])([0-5]\d)(?=\s?hrs\b)/gi, '$1:$2'))
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\b([ap])\.?\s?m\b\.?/g, '$1m');
}

function minutosDoDia(hora, minutos, periodo) {
  let h = Number(hora);
  const m = Number(minutos || 0);
  if (h > 24 || m > 59 || (periodo && h > 12)) return null;
  if (periodo) h = (h % 12) + (periodo === 'pm' ? 12 : 0);
  return (h * 60 + m) % DIA_EM_MINUTOS;
}

/** Tira as datas completas do texto, para "15.05.2026" não virar 15h05, e devolve os números delas. */
function separarDatas(texto) {
  const numeros = [];
  const resto = texto.replace(
    new RegExp(
      `${INICIO}(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}([./-])\\s?\\d{1,2}\\1\\s?\\d{4})(?!\\d)`,
      'g',
    ),
    (data) => {
      numeros.push(...data.match(/\d+/g).map(Number));
      return ' ; ';
    },
  );
  return { numeros, resto };
}

function lerTrecho(original) {
  const { numeros, resto: texto } = separarDatas(preparar(original));
  const horas = new Set();
  const precos = new Set();
  const inteiros = new Set(numeros);
  const addHora = (...args) => {
    const minutos = minutosDoDia(...args);
    if (minutos !== null) horas.add(minutos);
  };
  const temMoeda = (inicio, fim) =>
    new RegExp(`${MOEDA}\\s?$`).test(texto.slice(0, inicio)) ||
    new RegExp(`^\\s?${MOEDA}(?![a-z])`).test(texto.slice(fim));

  // 8:30, 8h30, 8.30 PM, 8,00, 20,00h
  for (const m of texto.matchAll(
    new RegExp(
      `${INICIO}(\\d{1,2})(:|\\s?h\\s?|[.,])(\\d{2})(?!\\d)(?:\\s?(am|pm)\\b|\\b|(?=${HORA}(?![a-z\\d])))`,
      'g',
    ),
  )) {
    const [tudo, a, sinal, b, periodo] = m;
    const decimal = sinal === '.' || sinal === ',';
    const moeda = temMoeda(m.index, m.index + tudo.length);
    if (!decimal || !moeda) addHora(a, b, periodo);
    if (decimal && !periodo && !moeda && Number(a) <= 31 && Number(b) >= 1 && Number(b) <= 12) {
      inteiros.add(Number(a)).add(Number(b)); // dia e mês
    }
  }

  // 8h, 8 AM, 20 sati
  for (const [, a, sufixo] of texto.matchAll(
    new RegExp(`${INICIO}(\\d{1,2})\\s?(${HORA})(?![a-z\\d])`, 'g'),
  )) {
    addHora(a, 0, /^[ap]m$/.test(sufixo) ? sufixo : undefined);
  }

  // "1-5 PM": a primeira hora também pode ser da tarde
  for (const [, a, aMin, b] of texto.matchAll(
    /(?<!\d)(\d{1,2})(?:[:.](\d{2}))?\s?(?:-|to|until|till)\s?(\d{1,2})(?:[:.]\d{2})?\s?pm\b/g,
  )) {
    if (Number(a) % 12 < Number(b) % 12) addHora(a, aMin, 'pm');
  }

  // 0900-1700
  for (const [, a, aMin, b, bMin] of texto.matchAll(
    /(?<!\d)([012]\d)([0-5]\d)\s?-\s?([012]\d)([0-5]\d)(?!\d)/g,
  )) {
    addHora(a, aMin);
    addHora(b, bMin);
  }

  // 5,00 · 5.5
  for (const [, a, b] of texto.matchAll(
    new RegExp(`${INICIO}(\\d+)[.,](\\d{1,2})(?!\\d)(?!\\s?(?:am|pm)\\b)`, 'g'),
  )) {
    precos.add(Number(`${a}.${b}`));
  }

  // 1.350 · 1,350 · 1 350
  for (const [, milhar, centavos] of texto.matchAll(
    new RegExp(`${INICIO}(\\d{1,3}(?:[., ]\\d{3})+)(?:[.,](\\d{2}))?(?!\\d)`, 'g'),
  )) {
    const inteiro = Number(milhar.replace(/\D/g, ''));
    precos.add(centavos ? Number(`${inteiro}.${centavos}`) : inteiro);
    if (!centavos) inteiros.add(inteiro);
  }

  // Números soltos
  for (const m of texto.matchAll(new RegExp(`${INICIO}(\\d+)(?![\\d]|[.,:/]\\d)`, 'g'))) {
    const n = Number(m[1]);
    const fim = m.index + m[1].length;
    const depois = texto.slice(fim);
    const porcento = /^\s?%/.test(depois);
    const hora = new RegExp(`^\\s?${HORA}(?![a-z])`).test(depois);
    inteiros.add(n);
    if (!porcento && !hora) precos.add(n);
    if (!porcento && !hora && n <= 24 && !/^\s?h\s?\d/.test(depois) && !temMoeda(m.index, fim)) {
      addHora(n, 0);
    }
  }

  if (/\b24\s?\/\s?7\b|\bnon-?\s?stop\b/.test(texto)) horas.add(0);
  if (/\b(?:midnight|ponoci?|meia-noite)\b/.test(texto)) horas.add(0);
  if (/\b(?:noon|midday|podne|meio-dia)\b/.test(texto)) horas.add(12 * 60);
  const semOutrosGratis = texto.replace(
    /\bfeel free\b|\bfree (?:wi-?fi|parking)\b|\w-free\b/g,
    ' ',
  );
  if (
    /\b(?:free|gratis|gratuit\w*|besplat\w*|slobodan ulaz|ulaz (?:je )?slobodan|bez naknade|kostenlos|kostenfrei|no (?:entrance |entry |admission )?(?:fee|charge))\b/.test(
      semOutrosGratis,
    )
  ) {
    precos.add(0);
  }
  return { horas, precos, inteiros };
}

/** "20 mil", "20 thousand" → "20000"; "1,2 milhão", "1.2 million" → "1200000" */
function escreverMilhares(texto) {
  return String(texto).replace(
    /(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s(mil(?:le|a)?|thousand|tausend|milh(?:ão|ões|oes)|millions?|millones|millón|milion[ei]|Millionen)(?![\p{L}\p{N}])/giu,
    (_, numero, escala) => {
      const fator = /^(?:mil|mille|mila|thousand|tausend)$/i.test(escala) ? 1000 : 1_000_000;
      return String(Math.round(Number(numero.replace(',', '.')) * fator));
    },
  );
}

/** Números de `valor` que não aparecem em `trecho`, como foram escritos. */
export function numerosAusentes(campo, valorOriginal, trechoOriginal) {
  const corrido = campo === 'editorial';
  const valor = corrido ? escreverMilhares(valorOriginal) : valorOriginal;
  const trecho = corrido ? escreverMilhares(trechoOriginal) : trechoOriginal;
  const lido = lerTrecho(trecho);
  if (corrido) {
    // Texto corrido: "seven cannons" prova "7 canhões", e "1888/1890" são dois anos
    for (const palavra of palavras(trecho)) {
      const n =
        POR_EXTENSO.get(palavra) ?? (/^(?:1\d{3}|20\d{2})$/.test(palavra) ? Number(palavra) : null);
      if (n !== null) lido.inteiros.add(n);
    }
  }
  const ausentes = [];
  const exigir = (escrito, existe) => {
    if (!existe) ausentes.push(escrito.trim());
    return ' ; ';
  };

  const datas = separarDatas(preparar(valor));
  for (const n of datas.numeros) exigir(String(n), lido.inteiros.has(n));
  let resto = datas.resto;

  if (campo !== 'precoAdulto') {
    // Só no horário o ponto separa horas de minutos; fora dele, "2.50" é decimal
    const sinal = campo === 'horario' ? '[:.]' : ':';
    resto = resto.replace(
      new RegExp(
        `${INICIO}(\\d{1,2})(?:(?:${sinal}|\\s?h)(\\d{2})(?!\\d)\\s?(am|pm)?|\\s?(${HORA}))(?![a-z\\d])`,
        'g',
      ),
      (escrito, h, min, periodo, sufixo) => {
        const tarde = periodo ?? (/^[ap]m$/.test(sufixo ?? '') ? sufixo : undefined);
        const minutos = minutosDoDia(h, min, tarde);
        return exigir(escrito, minutos !== null && lido.horas.has(minutos));
      },
    );
  }

  resto = resto.replace(new RegExp(`${INICIO}\\d{1,3}(?:[., ]\\d{3})+(?!\\d)`, 'g'), (escrito) => {
    const partes = escrito.split(/[., ]/).map(Number);
    const inteiro = Number(escrito.replace(/\D/g, ''));
    const separados = escrito.includes(' ') && partes.every((n) => lido.inteiros.has(n));
    return exigir(escrito, lido.inteiros.has(inteiro) || separados);
  });
  resto = resto.replace(new RegExp(`${INICIO}(\\d+)[.,](\\d{1,2})(?!\\d)`, 'g'), (escrito, a, b) =>
    exigir(escrito, lido.precos.has(Number(`${a}.${b}`))),
  );
  for (const [escrito] of resto.matchAll(/\d+/g)) {
    const n = Number(escrito);
    const existe =
      campo === 'precoAdulto'
        ? lido.precos.has(n)
        : lido.inteiros.has(n) || (campo === 'horario' && n <= 24 && lido.horas.has((n % 24) * 60));
    exigir(escrito, existe);
  }
  return [...new Set(ausentes)];
}

/** Meses em português, inglês, espanhol, francês, italiano, alemão e sérvio, sem acento. */
const MESES = [
  'janeiro january jan enero janvier gennaio januar',
  'fevereiro february feb fev febrero fevrier febbraio februar',
  'marco march mar marzo mars marz mart',
  'abril april apr abr avril aprile',
  'maio may mayo mai maggio maj',
  'junho june jun junio juin giugno juni',
  'julho july jul julio juillet luglio juli',
  'agosto august aug ago aout avgust',
  'setembro september sep sept set septiembre septembre settembre septembar',
  'outubro october oct out octubre octobre ottobre oktober oktobar',
  'novembro november nov noviembre novembre novembar',
  'dezembro december dec dez diciembre decembre dicembre dezember decembar',
].map((linha) => new Set(linha.split(' ')));

/** Números por extenso, do 2 ao 12 e as dezenas. "Um" fica fora: quase sempre é artigo. */
const POR_EXTENSO = new Map(
  [
    [2, 'dois duas two deux dos due zwei dva dvije'],
    [3, 'tres three trois tre drei tri'],
    [4, 'quatro four quatre cuatro quattro vier cetiri'],
    [5, 'cinco five cinq cinque funf pet'],
    [6, 'seis six sei sechs sest'],
    [7, 'sete seven sept siete sette sieben sedam'],
    [8, 'oito eight huit ocho otto acht osam'],
    [9, 'nove nine neuf nueve neun devet'],
    [10, 'dez ten dix diez dieci zehn deset'],
    [11, 'onze eleven once undici elf'],
    [12, 'doze twelve douze doce dodici zwolf'],
    [15, 'quinze fifteen quince quindici funfzehn'],
    [20, 'vinte twenty vingt veinte venti zwanzig'],
    [30, 'trinta thirty trente treinta trenta dreissig'],
    [40, 'quarenta forty quarante cuarenta quaranta vierzig'],
    [50, 'cinquenta fifty cinquante cincuenta funfzig'],
    [60, 'sessenta sixty soixante sesenta sessanta sechzig'],
    [100, 'cem hundred cent cien cento hundert'],
    [1000, 'mil thousand mille tausend'],
  ].flatMap(([n, nomes]) => nomes.split(' ').map((nome) => [nome, n])),
);
const EXTENSO_PT = new Map(
  (
    'dois:2 duas:2 tres:3 quatro:4 cinco:5 seis:6 sete:7 oito:8 nove:9 dez:10 onze:11 doze:12 quinze:15 ' +
    'vinte:20 trinta:30 quarenta:40 cinquenta:50 sessenta:60 cem:100'
  )
    .split(' ')
    .map((par) => par.split(':'))
    .map(([nome, n]) => [nome, Number(n)]),
);
const ORDINAIS = [
  'first premier erste primeiro',
  'second deuxieme zweite segundo',
  'third troisieme dritte terceiro',
  'fourth quatrieme vierte quarto',
  'fifth cinquieme funfte quinto',
  'sixth sixieme sechste sexto',
  'seventh septieme siebte setimo',
  'eighth huitieme achte oitavo',
  'ninth neuvieme neunte nono',
  'tenth dixieme zehnte decimo',
  'eleventh onzieme elfte',
  'twelfth douzieme zwolfte',
  'thirteenth treizieme dreizehnte',
  'fourteenth quatorzieme vierzehnte',
  'fifteenth quinzieme funfzehnte',
  'sixteenth seizieme sechzehnte',
  'seventeenth dix-septieme siebzehnte',
  'eighteenth dix-huitieme achtzehnte',
  'nineteenth dix-neuvieme neunzehnte',
  'twentieth vingtieme zwanzigste',
].map((linha) => linha.split(' '));

function lerRomano(texto) {
  if (!/^(?=[ivx])x{0,2}(?:ix|iv|v?i{0,3})$/.test(texto)) return null;
  const valores = { i: 1, v: 5, x: 10 };
  return [...texto].reduce((soma, letra, i) => {
    const seguinte = valores[texto[i + 1]] ?? 0;
    return soma + (valores[letra] < seguinte ? -valores[letra] : valores[letra]);
  }, 0);
}

const palavras = (texto) => preparar(texto).match(/[\p{L}\p{N}]+/gu) ?? [];
const semAcentoMinimo = (texto) => texto.normalize('NFKD').replace(/\p{M}/gu, '');
const temPalavra = (texto, palavra) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${palavra}(?![\\p{L}\\p{N}])`, 'u').test(texto);

/** "19th century", "XIXe siècle", "século XIX", "nineteenth-century", "19. Jahrhundert" */
function temSeculo(trecho, seculo) {
  const texto = preparar(trecho);
  const NOME =
    '(?:century|centuries|seculos?|secc?\\.?|siglos?|siecles?|secol[oi]|jahrhunderts?|vek|vijeka?|wiek(?:u|i|ow|ach)?)';
  const forma = `(?:${seculo}(?:st|nd|rd|th|er|e|eme|o|\\.)?|${romano(seculo)}(?:e|eme|er|\\.)?|${(ORDINAIS[seculo - 1] ?? ['twenty-first']).join('|')})`;
  // Entre o número e a palavra pode haver outro século: "17th and 18th centuries"
  const outros =
    '(?:\\s?(?:,|-|and|e|et|y|und|a|to|to the|and the)\\s?(?:early |late |mid-?)?[\\divx]+(?:st|nd|rd|th|e|eme|\\.)?)?';
  if (
    new RegExp(`(?<![\\p{L}\\p{N}])${forma}${outros}[\\s-]?(?:\\w+\\s)?${NOME}`, 'u').test(texto) ||
    new RegExp(
      `${NOME}\\s(?:[ivx\\d]+\\s?(?:,|-|e|y|a|et)\\s?)?${forma}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(texto)
  ) {
    return true;
  }
  // Um ano dentro do século também prova
  return [...texto.matchAll(/(?<!\d)(\d{3,4})(?!\d)/g)].some(
    ([, ano]) => Math.ceil(Number(ano) / 100) === seculo,
  );
}

function romano(n) {
  return (
    'x'.repeat(Math.floor(n / 10)) +
    ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix'][n % 10]
  );
}

/**
 * O que `numerosAusentes` não vê num texto corrido em português: séculos, meses e números por
 * extenso (estes, só com `extenso`). Devolve os que não aparecem no trecho, em qualquer dos idiomas acima.
 */
export function datasAusentes(texto, trecho, { extenso = true } = {}) {
  const doTexto = preparar(texto);
  const doTrecho = preparar(trecho);
  const lidas = palavras(trecho);
  const numeros = new Set(
    lidas.flatMap((p) => (/^\d+$/.test(p) ? [Number(p)] : (POR_EXTENSO.get(p) ?? []))),
  );
  const ausentes = [];

  for (const [, lista] of doTexto.matchAll(
    /\bseculos?\s((?:[ivx]+|\d{1,2})(?:(?:\s?(?:,|-|e|a|ao)\s?)(?:[ivx]+|\d{1,2})(?![\p{L}\p{N}]))*)/gu,
  )) {
    for (const escrito of lista.match(/[ivx]+|\d+/g)) {
      const seculo = /^\d+$/.test(escrito) ? Number(escrito) : lerRomano(escrito);
      if (seculo >= 1 && seculo <= 21 && !temSeculo(trecho, seculo)) {
        ausentes.push(`século ${escrito.toUpperCase()}`);
      }
    }
  }
  MESES.forEach((nomes, i) => {
    const [nome] = nomes;
    // Em português o mês vem em minúscula; "Maio" pode ser a ilha
    if (!temPalavra(semAcentoMinimo(texto), nome)) return;
    const numerico = new RegExp(
      `(?<!\\d)(?:\\d{1,2}[./-]0?${i + 1}[./-]\\d{2,4}|\\d{4}-0?${i + 1}-\\d{1,2})(?!\\d)`,
    ).test(doTrecho);
    if (!numerico && !lidas.some((p) => nomes.has(p))) ausentes.push(nome);
  });
  for (const palavra of new Set(extenso ? palavras(texto) : [])) {
    const n = EXTENSO_PT.get(palavra);
    if (n !== undefined && !numeros.has(n)) ausentes.push(palavra);
  }
  return ausentes;
}
