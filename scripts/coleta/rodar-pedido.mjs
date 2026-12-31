#!/usr/bin/env node
/**
 * Roda, na ordem, os programas de uma etapa descrita em `data/coleta/pedido.json`. Não usa IA.
 * O GitHub chama este arquivo (`.github/workflows/coleta.yml`); no computador: `pnpm coleta:pedido`.
 *
 *   { "pais": "SM", "etapa": "lista" }
 *   { "pais": "SM", "etapa": "posicoes", "regiao": "" }
 *   { "pais": "SM", "etapa": "conferir" }
 *
 * Grava `data/coleta/<CC>/relatorio-programa.md` e, quando há lista, `lista-resumida.txt`.
 * O texto das páginas baixadas fica em `cache/`, fora do git: o repositório é público.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ErroDeUso, ROOT, executar, lerJson } from './comum.mjs';

export const ETAPAS = ['lista', 'posicoes', 'conferir'];
const LINHAS_POR_PASSO = 300;

export function validarPedido(pedido) {
  const { pais, etapa, regiao = '' } = pedido ?? {};
  if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(pais ?? '')) {
    throw new ErroDeUso('pedido.json: "pais" precisa ser o código do país, como SM ou BR-AL');
  }
  if (!ETAPAS.includes(etapa)) {
    throw new ErroDeUso(`pedido.json: "etapa" precisa ser ${ETAPAS.join(', ')}`);
  }
  if (!/^([a-z0-9]+(-[a-z0-9]+)*)?$/.test(regiao)) {
    throw new ErroDeUso('pedido.json: "regiao" inválida');
  }
  return { pais, etapa, regiao };
}

/** `[programa, ...opções]` de cada passo da etapa. `existe` diz se há um arquivo na pasta do país. */
export function passosDaEtapa({ pais, etapa, regiao }, existe) {
  const soRegiao = regiao ? ['--regiao', regiao] : [];
  if (etapa === 'lista') {
    return [
      ...(existe('regioes.json') ? [['cercar', pais]] : []),
      ['descobrir', pais],
      ...(existe('candidatos.json') ? [] : [['marcar-posicoes', pais]]),
    ];
  }
  if (etapa === 'posicoes') {
    if (!existe('candidatos.json')) {
      throw new ErroDeUso('Falta candidatos.json: escolha os lugares antes de pedir as posições');
    }
    return [
      ['cercar', pais],
      ['identidade', pais],
      ['marcar-posicoes', pais],
      ['baixar', pais, ...soRegiao],
      ['trechos', pais, ...soRegiao],
    ];
  }
  if (!existe('fatos')) {
    throw new ErroDeUso('Falta a pasta fatos/: escreva os fatos antes de pedir a conferência');
  }
  return [
    ['baixar', pais, ...soRegiao],
    ['conferir', pais],
  ];
}

/** Uma linha por lugar, do mais importante para o menos: é o que a IA lê no lugar do JSON grande. */
export function resumirLista(lugares) {
  const linhas = [...lugares]
    .sort((a, b) => (b.importancia?.nota ?? 0) - (a.importancia?.nota ?? 0))
    .map((l) =>
      [l.importancia?.nota ?? '', l.tipo ?? l.category ?? '', l.name, l.posicaoSituacao ?? '', l.slug]
        .join(' | ')
        .replace(/[\r\n]+/g, ' '),
    );
  return ['importancia | tipo | nome | posicao | slug', ...linhas, ''].join('\n');
}

async function main() {
  const pedido = validarPedido(lerJson(path.join(ROOT, 'data/coleta/pedido.json')));
  const pasta = path.join(ROOT, 'data/coleta', pedido.pais);
  fs.mkdirSync(pasta, { recursive: true });
  const existe = (nome) => fs.existsSync(path.join(pasta, nome));

  const relatorio = [`# Relatório do programa: ${pedido.pais}, etapa ${pedido.etapa}`, ''];
  let certos = 0;
  const passos = passosDaEtapa(pedido, existe);
  for (const [programa, ...argumentos] of passos) {
    console.log(`\n=== ${programa} ${argumentos.join(' ')}`);
    const fim = spawnSync(
      process.execPath,
      [path.join(ROOT, 'scripts/coleta', `${programa}.mjs`), ...argumentos],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
    const saida = `${fim.stdout ?? ''}${fim.stderr ?? ''}`.trimEnd();
    console.log(saida);
    if (fim.status === 0) certos += 1;
    relatorio.push(
      `## ${programa}: ${fim.status === 0 ? 'ok' : 'terminou com avisos ou erro'}`,
      '',
      '```',
      ...saida.split('\n').slice(-LINHAS_POR_PASSO),
      '```',
      '',
    );
  }
  fs.writeFileSync(path.join(pasta, 'relatorio-programa.md'), relatorio.join('\n'));

  const lista = ['candidatos.json', 'descobertos.json'].find(existe);
  if (lista) {
    fs.writeFileSync(
      path.join(pasta, 'lista-resumida.txt'),
      resumirLista(lerJson(path.join(pasta, lista)).lugares ?? []),
    );
  }
  return certos > 0 ? 0 : 1;
}

executar(import.meta.url, main);
