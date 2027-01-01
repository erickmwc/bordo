#!/usr/bin/env node
/**
 * Roda, na ordem, os programas de uma etapa descrita em `data/coleta/pedido.json`. Não usa IA.
 * O GitHub chama este arquivo (`.github/workflows/coleta.yml`); no computador: `pnpm coleta:pedido`.
 *
 *   { "pais": "SM", "etapa": "lista" }
 *   { "pais": "AR", "etapa": "lista", "regiao": "mendoza-e-cuyo" }   (país grande: uma região por vez)
 *   { "pais": "SM", "etapa": "posicoes", "regiao": "" }
 *   { "pais": "SM", "etapa": "conferir" }
 *
 * Grava `data/coleta/<CC>/relatorio-programa.md` e, quando há lista, `lista-resumida.txt`.
 * O texto das páginas baixadas fica em `cache/`, fora do git: o repositório é público.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ErroDeUso, ROOT, executar, lerJson } from './comum.mjs';

export const ETAPAS = ['lista', 'posicoes', 'conferir'];
const LINHAS_POR_PASSO = 300;
/** Cidade grande tem milhares de lugares: a lista para a IA ler fica com os mais citados */
const LUGARES_POR_REGIAO = 300;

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
      ['descobrir', pais, ...soRegiao],
      ...(existe('candidatos.json') ? [] : [['marcar-posicoes', pais]]),
    ];
  }
  if (etapa === 'posicoes') {
    if (!existe('candidatos.json')) {
      throw new ErroDeUso('Falta candidatos.json: escolha os lugares antes de pedir as posições');
    }
    return [
      ['cercar', pais],
      ['identidade', pais, ...soRegiao],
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
export function resumirLista(lugares, porRegiao = LUGARES_POR_REGIAO) {
  const contados = new Map();
  let fora = 0;
  const linhas = [...lugares]
    .sort((a, b) => (b.importancia?.nota ?? 0) - (a.importancia?.nota ?? 0))
    .filter((l) => {
      const n = (contados.get(l.regionId) ?? 0) + 1;
      contados.set(l.regionId, n);
      if (n > porRegiao) fora += 1;
      return n <= porRegiao;
    })
    .map((l) =>
      [
        l.importancia?.nota ?? '',
        l.tipo ?? l.category ?? '',
        l.name,
        l.regionId ?? '',
        l.posicaoSituacao ?? '',
        l.slug,
      ]
        .join(' | ')
        .replace(/[\r\n]+/g, ' '),
    );
  const resto = fora > 0 ? [`(mais ${fora} lugares menos citados em descobertos.json)`] : [];
  return ['importancia | tipo | nome | regiao | posicao | slug', ...linhas, ...resto, ''].join('\n');
}

/** Roda um programa mostrando cada linha na hora: sem isso, um passo demorado parece travado. */
export function rodar(programa, argumentos, escrever = (texto) => process.stdout.write(texto)) {
  return new Promise((resolve) => {
    const filho = spawn(
      process.execPath,
      [path.join(ROOT, 'scripts/coleta', `${programa}.mjs`), ...argumentos],
      { cwd: ROOT },
    );
    let saida = '';
    const inicio = Date.now();
    // A cada minuto sem novidade, diz que continua rodando
    let ultima = Date.now();
    const aviso = setInterval(() => {
      if (Date.now() - ultima < 60_000) return;
      ultima = Date.now();
      const minutos = Math.round((Date.now() - inicio) / 60_000);
      escrever(`... ${programa} ainda rodando (${minutos} min)\n`);
    }, 15_000);
    for (const fluxo of [filho.stdout, filho.stderr]) {
      fluxo.setEncoding('utf8');
      fluxo.on('data', (texto) => {
        saida += texto;
        ultima = Date.now();
        escrever(texto);
      });
    }
    filho.on('close', (status) => {
      clearInterval(aviso);
      resolve({ status, saida: saida.trimEnd() });
    });
  });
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
    const fim = await rodar(programa, argumentos);
    if (fim.status === 0) certos += 1;
    relatorio.push(
      `## ${programa}: ${fim.status === 0 ? 'ok' : 'terminou com avisos ou erro'}`,
      '',
      '```',
      ...fim.saida.split('\n').slice(-LINHAS_POR_PASSO),
      '```',
      '',
    );
  }
  fs.writeFileSync(path.join(pasta, 'relatorio-programa.md'), relatorio.join('\n'));

  // A etapa "lista" mostra o que foi descoberto, mesmo que já haja escolhidos
  const nomes =
    pedido.etapa === 'lista'
      ? ['descobertos.json', 'candidatos.json']
      : ['candidatos.json', 'descobertos.json'];
  const lugares = nomes
    .filter(existe)
    .map((nome) => lerJson(path.join(pasta, nome)).lugares ?? [])
    .find((lista) => lista.length > 0);
  if (lugares) {
    fs.writeFileSync(path.join(pasta, 'lista-resumida.txt'), resumirLista(lugares));
  }
  return certos > 0 ? 0 : 1;
}

executar(import.meta.url, main);
