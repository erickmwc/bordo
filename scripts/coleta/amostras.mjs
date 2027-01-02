#!/usr/bin/env node
/**
 * Para quem escreve sem acesso às páginas (rede fechada): separa até duas frases curtas por lugar,
 * exatamente como estão na página, com o endereço. São as mesmas que ficam em `fatos/` como prova.
 *
 * Uso: pnpm coleta:amostras <CC> --regiao <id> [--pasta <pasta de ensaio>]
 *
 * Lê o que `coleta:baixar` guardou e grava `data/coleta/<CC>/leitura/<regionId>.json`. Nunca guarda
 * a página: no máximo duas passagens de 320 caracteres por lugar. Da Wikipédia (CC BY-SA 4.0, com o
 * endereço ao lado) vem também o começo do artigo, até 600: é ali que ela diz o que o lugar é.
 */
import path from 'node:path';
import {
  ErroDeUso,
  ROOT,
  executar,
  gravarLista,
  hojeLocal,
  lerArgumentos,
  lerCopias,
  lerLista,
} from './comum.mjs';
import { encurtar, escolherTrechos } from './selecao.mjs';

const LIMITE = 320;
const LIMITE_DO_COMECO = 600;
const WIKIPEDIA = /^https:\/\/[a-z-]+\.wikipedia\.org\//;

/** O primeiro parágrafo corrido da primeira página: diz o que o lugar é. */
function abertura(copias, limite = LIMITE) {
  for (const { url, texto } of copias) {
    const linha = texto
      .split('\n')
      .find((l) => l.length >= 80 && !l.includes('\t') && /[.!?] |[.!?](\[\d+\])*$/.test(l));
    if (linha) return { tema: 'oQueSeVe', url, texto: encurtar(linha.trim(), limite, () => true) };
  }
  return null;
}

export function amostrasDoLugar(lugar, copias, soDele) {
  const achados = escolherTrechos(lugar, copias, soDele);
  const historia = achados.find((t) => t.tema === 'historia');
  const vista = achados.find((t) => t.tema === 'oQueSeVe');
  const escolhidos = [historia, vista]
    .filter(Boolean)
    .map((t) => ({ ...t, texto: encurtar(t.texto, LIMITE) }));
  const comeco = abertura(
    copias.filter((c) => soDele(c.url) && WIKIPEDIA.test(c.url)),
    LIMITE_DO_COMECO,
  );
  if (comeco) {
    const novos = escolhidos.filter((t) => !comeco.texto.includes(t.texto));
    return [{ ...comeco, tema: 'comeco' }, ...novos];
  }
  if (escolhidos.length > 0) return escolhidos;
  const primeiro = abertura(copias.filter((c) => soDele(c.url)));
  return primeiro ? [primeiro] : [];
}

async function main(argv) {
  const { pais, pasta, cache, opcoes } = lerArgumentos(argv, { regiao: { type: 'string' } });
  const { regiao } = opcoes;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(regiao ?? '')) {
    throw new ErroDeUso('Diga a região: --regiao <id>');
  }
  const { dados } = lerLista({ pais, pasta });
  const usos = new Map();
  for (const lugar of dados.lugares) {
    for (const { url } of lugar.paginas ?? []) usos.set(url, (usos.get(url) ?? 0) + 1);
  }
  const lugares = [];
  const semAmostra = [];
  for (const lugar of dados.lugares.filter((l) => l.regionId === regiao)) {
    const trechos = amostrasDoLugar(lugar, lerCopias(cache, lugar.slug), (u) => usos.get(u) === 1);
    if (trechos.length === 0) semAmostra.push(lugar.slug);
    else lugares.push({ slug: lugar.slug, name: lugar.name, trechos });
  }
  const arquivo = path.join(pasta, 'leitura', `${regiao}.json`);
  gravarLista(arquivo, { pais, criadoEm: hojeLocal(), semAmostra, lugares });
  console.log(`${lugares.length} lugar(es) com frases, ${semAmostra.length} sem.`);
  console.log(`Gravado em ${path.relative(ROOT, arquivo)}`);
}

executar(import.meta.url, main);
