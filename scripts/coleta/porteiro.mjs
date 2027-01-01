/**
 * Regras do porteiro: dizem o que está errado nos fatos coletados, sem ler nem gravar nada.
 * Quem lê os arquivos e mostra o resultado é `conferir.mjs`.
 */
import { checkOpeningForDate } from '../../packages/core/src/optimize/openingHours.ts';
import { CAMPOS, semAcento } from './comum.mjs';
import { datasAusentes, numerosAusentes } from './numeros.mjs';

const TRECHO_MINIMO = 15;
const VALIDADE_DIAS = 180;
const DIA_MS = 24 * 60 * 60 * 1000;
const MES =
  '(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';
const DIA_DA_SEMANA =
  '(?:domingos?|segundas?|tercas?|quartas?|quintas?|sextas?|sabados?)(?:-feiras?)?';

/** Para procurar o trecho na página: sem acento, maiúscula, espaço nem quebra de linha. */
export function compactar(texto) {
  return semAcento(texto).replace(/[\s\u00ad\u200b-\u200d\u2060\ufeff]+/g, '');
}

/** Dias desde 1970 de uma data `AAAA-MM-DD`, ou `null` se ela não existe no calendário. */
function diaDoCalendario(data) {
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  const ms = Date.parse(`${data}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== data) return null;
  return ms / DIA_MS;
}

export function problemaDaData(consultadoEm, hoje) {
  const dia = diaDoCalendario(consultadoEm);
  if (dia === null) return `"consultadoEm" não é uma data AAAA-MM-DD: "${consultadoEm}"`;
  const idade = diaDoCalendario(hoje) - dia;
  if (idade < 0) return `"consultadoEm" está no futuro: ${consultadoEm}`;
  if (idade > VALIDADE_DIAS)
    return `"consultadoEm" tem mais de ${VALIDADE_DIAS} dias: ${consultadoEm}`;
  return null;
}

/** O app precisa entender o horário em todos os dias do próximo ano. */
export function problemaDoHorario(horario, hoje) {
  if (/[()[\]]/.test(horario)) {
    return 'o horário tem parênteses, que o app ignora; a dúvida vai em "observacoes"';
  }
  const texto = semAcento(horario);
  // Nestes dois casos o app não diz que ficou em dúvida: ele lê errado
  if (new RegExp(`\\b\\d{1,2}[ºo]? de ${MES}\\b`).test(texto)) {
    return 'o app não entende dia do mês no horário; use só os meses, como "Abril a outubro"';
  }
  if (new RegExp(`\\b${DIA_DA_SEMANA}\\s*[,:-]?\\s*fechad[oa]\\b`).test(texto)) {
    return 'o app lê "domingo, fechado" como aberto; escreva "fechado aos domingos"';
  }

  const inicio = diaDoCalendario(hoje);
  let abre = false;
  for (let i = 0; i < 366; i++) {
    const data = new Date((inicio + i) * DIA_MS).toISOString().slice(0, 10);
    const { status } = checkOpeningForDate(horario, data);
    if (status === 'unknown') return `o app não entende este horário (por exemplo, em ${data})`;
    if (status === 'open') abre = true;
  }
  return abre ? null : 'com este horário, o app entende que o lugar nunca abre';
}

function vazio(valor) {
  return valor === undefined || valor === null || String(valor).trim() === '';
}

/** O endereço é do lugar, a página foi baixada e o trecho está nela. */
/** Diz até onde o trecho bate e o que a página traz dali em diante, para achar o motivo. */
function ondeParou(texto, trecho) {
  const pagina = compactar(texto);
  const alvo = compactar(trecho);
  let n = 0;
  while (n < alvo.length && pagina.includes(alvo.slice(0, n + 1))) n += 1;
  const fim = n > 0 ? pagina.indexOf(alvo.slice(0, n)) + n : 0;
  return `bate ${n} de ${alvo.length} letras; depois vem: ${n > 8 ? pagina.slice(fim, fim + 40).replace(/\|/g, '/') : '?'}; página com ${pagina.length} letras`;
}

function problemasDaProva({ trecho, url }, { candidato, copias }) {
  const problemas = [];
  if (trecho.replace(/\s+/g, ' ').trim().length < TRECHO_MINIMO) {
    problemas.push(`o trecho tem menos de ${TRECHO_MINIMO} caracteres: "${trecho.trim()}"`);
  }
  if (!(candidato.paginas ?? []).some((pagina) => pagina.url === url)) {
    problemas.push(`o endereço não está nas páginas deste lugar: ${url}`);
    return problemas;
  }
  const copia = copias.find((c) => c.url === url);
  if (!copia) {
    problemas.push(`a página não foi baixada (rode pnpm coleta:baixar): ${url}`);
  } else if (!compactar(copia.texto).includes(compactar(trecho))) {
    problemas.push(
      `o trecho não existe na página baixada: "${trecho.trim().slice(0, 80)}" [${ondeParou(copia.texto, trecho)}]`,
    );
  }
  return problemas;
}

/** Itens de `editorial` que afirmam fatos e precisam de prova. */
const EDITORIAL_COM_PROVA = ['historia', 'oQueSeVe', 'porQueImporta'];

/** Motivos para reprovar um item de `editorial`; `oQueSeVe` pode ser uma lista de itens. */
function problemasDoEditorial(chave, item, contexto) {
  if (chave === 'combinaCom') {
    const slugs = Array.isArray(item) ? item : [];
    if (!Array.isArray(item)) return ['"combinaCom" precisa ser uma lista de slugs'];
    return slugs
      .filter((slug) => !contexto.slugs.has(slug))
      .map((slug) => `slug desconhecido: ${slug}`);
  }
  if (chave === 'paraQuem' && typeof item === 'string') {
    // É opinião de quem escreve, sem trecho: número ou mês ali seria um fato sem prova
    return [
      ...numerosAusentes('editorial', item, ''),
      ...datasAusentes(item, '', { extenso: false }),
    ].map((n) => `número ou data sem trecho que prove: ${n}`);
  }
  if (![...EDITORIAL_COM_PROVA, 'paraQuem'].includes(chave)) {
    return ['este item não existe no formato'];
  }
  if (Array.isArray(item)) {
    if (item.length === 0) return ['lista vazia; se não achou, retire o item'];
    return item.flatMap((parte, i) =>
      problemasDoEditorial(chave, Array.isArray(parte) ? null : parte, contexto).map(
        (motivo) => `${i + 1}º: ${motivo}`,
      ),
    );
  }
  const faltam = ['texto', 'trecho', 'url'].filter((parte) => vazio(item?.[parte]));
  if (faltam.length > 0) return [`falta preencher: ${faltam.join(', ')}`];
  const texto = String(item.texto);
  const trecho = String(item.trecho);
  const problemas = problemasDaProva({ trecho, url: item.url }, contexto);
  const ausentes = [
    ...new Set([...numerosAusentes('editorial', texto, trecho), ...datasAusentes(texto, trecho)]),
  ];
  if (ausentes.length > 0) {
    problemas.push(`número ou data do texto que não aparece no trecho: ${ausentes.join(', ')}`);
  }
  if (item.consultadoEm !== undefined) {
    const problemaData = problemaDaData(item.consultadoEm, contexto.hoje);
    if (problemaData) problemas.push(problemaData);
  }
  return problemas;
}

/** Motivos para reprovar um campo; lista vazia quando ele passa. */
function problemasDoCampo(campo, fato, { candidato, copias, hoje }) {
  if (fato === undefined) return ['campo faltando'];
  if (fato?.estado === 'nao_encontrado') {
    return ['valor', 'trecho', 'url'].some((chave) => !vazio(fato[chave]))
      ? ['está como "nao_encontrado", mas tem valor, trecho ou endereço preenchido']
      : [];
  }
  if (fato?.estado !== 'encontrado') {
    return [`"estado" precisa ser "encontrado" ou "nao_encontrado", e não "${fato?.estado}"`];
  }

  const faltam = ['valor', 'trecho', 'url', 'consultadoEm'].filter((chave) => vazio(fato[chave]));
  if (faltam.length > 0) return [`falta preencher: ${faltam.join(', ')}`];

  const valor = String(fato.valor);
  const trecho = String(fato.trecho);
  const problemas = problemasDaProva({ trecho, url: fato.url }, { candidato, copias });
  const ausentes = numerosAusentes(campo, valor, trecho);
  if (ausentes.length > 0) {
    problemas.push(`número do valor que não aparece no trecho: ${ausentes.join(', ')}`);
  }
  if (campo === 'horario') {
    const problema = problemaDoHorario(valor, hoje);
    if (problema) problemas.push(problema);
  }
  const problemaData = problemaDaData(fato.consultadoEm, hoje);
  if (problemaData) problemas.push(problemaData);
  return problemas;
}

/**
 * Confere todos os arquivos de fatos juntos (um slug não pode aparecer em dois deles).
 *
 * `arquivos`: `[{ nome, dados }]`; `copiasDe(slug)`: páginas baixadas, `[{ url, texto }]`.
 */
export function conferir({ pais, candidatos, arquivos, copiasDe, hoje }) {
  const porSlug = new Map(candidatos.map((lugar) => [lugar.slug, lugar]));
  const vistos = new Map();
  const reprovacoes = [];
  const totais = { lugares: 0, encontrados: 0, vazios: 0, reprovados: 0 };
  const editorial = { itens: 0, reprovados: 0 };

  for (const { nome, dados } of arquivos) {
    const reprovar = (lugar, campo, motivo) =>
      reprovacoes.push({ arquivo: nome, lugar, campo, motivo });

    if (dados?.pais !== pais) reprovar('-', '-', `"pais" deveria ser "${pais}": "${dados?.pais}"`);
    if (!Array.isArray(dados?.lugares)) {
      reprovar('-', '-', 'falta a lista "lugares"');
      continue;
    }
    for (const lugar of dados.lugares) {
      const slug = lugar?.slug ?? '(sem slug)';
      totais.lugares++;
      if (vistos.has(slug))
        reprovar(slug, '-', `slug repetido; já apareceu em ${vistos.get(slug)}`);
      else vistos.set(slug, nome);

      const candidato = porSlug.get(slug);
      if (!candidato) {
        reprovar(slug, '-', 'slug desconhecido: não está em candidatos.json');
        continue;
      }
      const campos = lugar.campos ?? {};
      for (const campo of Object.keys(campos)) {
        if (!CAMPOS.includes(campo)) reprovar(slug, campo, 'este campo não existe no formato');
      }
      const contexto = { candidato, copias: copiasDe(slug), hoje, slugs: porSlug };
      for (const campo of CAMPOS) {
        const problemas = problemasDoCampo(campo, campos[campo], contexto);
        if (campos[campo]?.estado === 'encontrado') totais.encontrados++;
        if (campos[campo]?.estado === 'nao_encontrado') totais.vazios++;
        if (problemas.length > 0) totais.reprovados++;
        for (const motivo of problemas) reprovar(slug, campo, motivo);
      }
      for (const [chave, item] of Object.entries(lugar.editorial ?? {})) {
        const problemas = problemasDoEditorial(chave, item, contexto);
        editorial.itens++;
        if (problemas.length > 0) editorial.reprovados++;
        for (const motivo of problemas) reprovar(slug, `editorial.${chave}`, motivo);
      }
    }
  }
  return { reprovacoes, totais, editorial };
}
