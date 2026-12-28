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
  return latinizar(comExpoente)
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

/** Números de `valor` que não aparecem em `trecho`, como foram escritos. */
export function numerosAusentes(campo, valor, trecho) {
  const lido = lerTrecho(trecho);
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
