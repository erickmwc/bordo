/** Transforma a página baixada em texto simples, mantendo o que está escrito nela. */
import { execFile } from 'node:child_process';
import { parse } from 'parse5';

const IGNORAR = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'canvas']);
const EM_LINHA = new Set(
  (
    'a abbr b bdi bdo big cite code data del dfn em font i ins kbd label mark output q s samp small ' +
    'span strike strong sub sup time tt u var wbr'
  ).split(' '),
);
const EXPOENTE = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export function htmlParaTexto(html) {
  let saida = '';
  const visitar = (no) => {
    if (no.nodeName === '#text') {
      saida += no.value.replace(/\s+/g, ' ');
      return;
    }
    if (IGNORAR.has(no.nodeName)) return;
    if (no.nodeName === 'br') {
      saida += '\n';
      return;
    }
    // "9<sup>00</sup>" é 9h00: sem o expoente viraria "900"
    if (no.nodeName === 'sup') {
      const conteudo = (no.childNodes ?? [])
        .map((filho) => filho.value ?? '')
        .join('')
        .trim();
      if (/^\d+$/.test(conteudo)) {
        saida += conteudo.replace(/\d/g, (d) => EXPOENTE[Number(d)]);
        return;
      }
    }
    const celula = no.nodeName === 'td' || no.nodeName === 'th';
    const bloco = Boolean(no.tagName) && !celula && !EM_LINHA.has(no.nodeName);
    if (bloco) saida += '\n';
    for (const filho of no.childNodes ?? []) visitar(filho);
    if (celula) saida += '\t';
    if (bloco) saida += '\n';
  };
  visitar(parse(html));
  return arrumarLinhas(saida);
}

export function arrumarLinhas(texto) {
  return texto
    .split(/\r?\n|\f/)
    .map((linha) => linha.replace(/ +/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Usa o alfabeto que o site declara; páginas antigas da região não são em UTF-8. */
export function decodificar(bytes, contentType) {
  const inicio = Buffer.from(bytes.subarray(0, 2048)).toString('latin1');
  const declarado =
    contentType.match(/charset=["']?([\w-]+)/i)?.[1] ??
    inicio.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(declarado).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** Precisa do `pdftotext` (pacote poppler-utils). PDF só com imagens devolve texto vazio. */
export function pdfParaTexto(bytes) {
  return new Promise((resolve, reject) => {
    const processo = execFile(
      'pdftotext',
      ['-layout', '-enc', 'UTF-8', '-', '-'],
      { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
      (erro, stdout) => {
        if (!erro) resolve(arrumarLinhas(stdout));
        else if (erro.code === 'ENOENT') reject(new Error('falta instalar o pdftotext (poppler)'));
        else reject(new Error('não foi possível ler o PDF'));
      },
    );
    processo.stdin.on('error', () => {}); // o programa pode fechar antes de ler tudo
    processo.stdin.end(bytes);
  });
}
