#!/usr/bin/env node
/**
 * Porteiro da coleta: reprova dado sem prova. As regras ficam em `porteiro.mjs`.
 *
 * Uso: pnpm coleta:conferir <CC> [--arquivo <caminho>] [--pasta <pasta de ensaio>]
 *
 * Confere os campos de cada lugar e os itens de `editorial`: o trecho tem de existir na página, e os
 * números e datas do texto têm de estar no trecho. Compara com as páginas baixadas por
 * `pnpm coleta:baixar`. Sai com erro se houver reprovação.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ErroDeUso,
  executar,
  hojeLocal,
  lerArgumentos,
  lerCandidatos,
  lerCopias,
  lerJson,
} from './comum.mjs';
import { conferir } from './porteiro.mjs';

async function main(argv) {
  const { pais, pasta, cache, opcoes } = lerArgumentos(argv, { arquivo: { type: 'string' } });
  const { dados } = lerCandidatos({ pais, pasta });

  const pastaFatos = path.join(pasta, 'fatos');
  const caminhos = opcoes.arquivo
    ? [path.resolve(opcoes.arquivo)]
    : (fs.existsSync(pastaFatos) ? fs.readdirSync(pastaFatos) : [])
        .filter((nome) => nome.endsWith('.json'))
        .sort()
        .map((nome) => path.join(pastaFatos, nome));
  if (caminhos.length === 0) throw new ErroDeUso(`Nenhum arquivo de fatos em ${pastaFatos}`);

  const { reprovacoes, totais, editorial } = conferir({
    pais,
    candidatos: dados.lugares,
    arquivos: caminhos.map((caminho) => ({
      nome: path.basename(caminho),
      dados: lerJson(caminho),
    })),
    copiasDe: (slug) => lerCopias(cache, slug),
    hoje: hojeLocal(),
  });

  for (const { arquivo, lugar, campo, motivo } of reprovacoes) {
    console.log(`REPROVADO  ${arquivo} | ${lugar} | ${campo} | ${motivo}`);
  }
  if (reprovacoes.length > 0) console.log('');
  console.log(
    `${totais.lugares} lugar(es): ${totais.encontrados} campo(s) encontrado(s), ` +
      `${totais.vazios} vazio(s), ${totais.reprovados} reprovado(s).`,
  );
  if (editorial.itens > 0) {
    console.log(`Editorial: ${editorial.itens} item(ns), ${editorial.reprovados} reprovado(s).`);
  }
  console.log(reprovacoes.length > 0 ? 'Resultado: NÃO passou.' : 'Resultado: passou.');
  return reprovacoes.length > 0 ? 1 : 0;
}

executar(import.meta.url, main);
