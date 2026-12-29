#!/usr/bin/env node
/**
 * Das páginas baixadas, separa por lugar só os parágrafos sobre a história e o que se vê, com o
 * endereço da página e no máximo 1.500 caracteres por lugar.
 *
 * Uso: pnpm coleta:trechos <CC> [--regiao <id>] [--pasta <pasta de ensaio>]
 *
 * Lê o que `pnpm coleta:baixar <CC>` guardou e grava `cache/coleta/<CC>/trechos.json` (um arquivo por
 * região com `--regiao`), fora do git: são frases de outros sites e o repositório é público. As
 * regras ficam em `selecao.mjs`.
 */
import path from 'node:path';
import {
  ErroDeUso,
  ROOT,
  executar,
  gravarJson,
  hojeLocal,
  lerArgumentos,
  lerCopias,
  lerLista,
} from './comum.mjs';
import { escolherTrechos } from './selecao.mjs';

async function main(argv) {
  const { pais, pasta, cache, opcoes } = lerArgumentos(argv, { regiao: { type: 'string' } });
  const { dados } = lerLista({ pais, pasta });
  const { regiao } = opcoes;
  const escolhidos = dados.lugares.filter((l) => !regiao || l.regionId === regiao);
  if (escolhidos.length === 0) throw new ErroDeUso(`Nenhum lugar na região "${regiao}"`);

  // A página que serve a vários lugares não é "a página do lugar"
  const usos = new Map();
  for (const lugar of dados.lugares) {
    for (const { url } of lugar.paginas ?? []) usos.set(url, (usos.get(url) ?? 0) + 1);
  }

  const semPagina = [];
  const semTrecho = [];
  const lugares = [];
  for (const lugar of escolhidos) {
    const copias = lerCopias(cache, lugar.slug);
    if (copias.length === 0) {
      semPagina.push(lugar.slug);
      continue;
    }
    const trechos = escolherTrechos(lugar, copias, (url) => usos.get(url) === 1);
    if (trechos.length === 0) semTrecho.push(lugar.slug);
    else {
      lugares.push({
        slug: lugar.slug,
        name: lugar.name,
        caracteres: trechos.reduce((n, t) => n + t.texto.length, 0),
        trechos,
      });
    }
  }
  if (semPagina.length === escolhidos.length) {
    throw new ErroDeUso(`Nenhuma página baixada. Rode antes: pnpm coleta:baixar ${pais}`);
  }

  const arquivo = path.join(cache, regiao ? `trechos-${regiao}.json` : 'trechos.json');
  gravarJson(arquivo, { pais, criadoEm: hojeLocal(), lugares, semTrecho, semPagina });
  const comTema = (tema) => lugares.filter((l) => l.trechos.some((t) => t.tema === tema)).length;
  console.log(`${escolhidos.length} lugar(es):`);
  console.log(`  com trechos: ${lugares.length}`);
  console.log(`    com história: ${comTema('historia')}`);
  console.log(`    com o que se vê: ${comTema('oQueSeVe')}`);
  console.log(`  com página, mas sem parágrafo útil: ${semTrecho.length}`);
  console.log(`  sem página baixada: ${semPagina.length}`);
  console.log(`Gravado em ${path.relative(ROOT, arquivo)}`);
}

executar(import.meta.url, main);
