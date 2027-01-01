#!/usr/bin/env node
/**
 * Confere a escolha dos lugares: todo lugar conhecido que o programa achou precisa estar em
 * `candidatos.json` ou ter um motivo em `faltaram.json`. Não usa IA nem internet.
 *
 *   pnpm coleta:escolha SK --regiao bratislava
 *
 * Nasceu de Bratislava: 1.298 achados, 46 escolhidos, e ninguém sabia dizer por que o resto saiu.
 */
import path from 'node:path';
import { cercaDoPais, lerCercas } from './cercas.mjs';
import { ErroDeUso, executar, lerArgumentos, lerCandidatos, lerJson } from './comum.mjs';
import { juizDaLista } from './rodar-pedido.mjs';

const NOTA_MINIMA = 30;
/** Tipos que são passeio por natureza: entram na conferência mesmo pouco citados */
const NOTA_MINIMA_DE_PASSEIO = 20;
const PASSEIOS = new Set([
  'museu',
  'estátua',
  'monumento',
  'memorial',
  'castelo',
  'fortificação',
  'palácio',
  'mirante',
  'mercado',
  'loja ou feira',
  'centro cultural',
  'parque de diversões',
  'sítio arqueológico',
  'atração',
]);
const FORA_DO_GUIA = new Set(['comida e bebida', 'cidade ou vila']);

const nota = (l) => l.importancia?.nota ?? 0;

/** Os achados que ninguém escolheu nem explicou, do mais citado para o menos. */
export function semDecisao({ descobertos, candidatos, faltaram, regiao = '', julgar = null }) {
  const decididos = new Set(
    [...candidatos, ...faltaram.filter((l) => l.motivo?.trim())].map((l) => l.slug),
  );
  return descobertos
    .filter(
      (l) =>
        (!regiao || l.regionId === regiao) &&
        !decididos.has(l.slug) &&
        !FORA_DO_GUIA.has(l.tipo) &&
        nota(l) >= (PASSEIOS.has(l.tipo) ? NOTA_MINIMA_DE_PASSEIO : NOTA_MINIMA) &&
        julgar?.(l).situacao !== 'fora',
    )
    .sort((a, b) => nota(b) - nota(a));
}

async function main(argv) {
  const { pais, pasta, opcoes } = lerArgumentos(argv, { regiao: { type: 'string' } });
  const { regiao = '' } = opcoes;
  const ler = (nome) => lerCandidatos({ pais, pasta, nome }).dados.lugares;
  const descobertos = ler('descobertos.json');
  if (regiao && !descobertos.some((l) => l.regionId === regiao)) {
    throw new ErroDeUso(`Nenhum lugar descoberto na região "${regiao}"`);
  }
  const candidatos = ler('candidatos.json');
  const faltam = semDecisao({
    descobertos,
    candidatos,
    faltaram: lerJson(path.join(pasta, 'faltaram.json')).faltaram ?? [],
    regiao,
    julgar: juizDaLista(lerCercas(pais), cercaDoPais(pais)),
  });
  for (const l of faltam) console.log(`${nota(l)} | ${l.tipo} | ${l.name} | ${l.slug}`);
  const escolhidos = candidatos.filter((l) => !regiao || l.regionId === regiao).length;
  console.log(`\n${escolhidos} escolhido(s), ${faltam.length} sem decisão.`);
  console.log(
    faltam.length === 0
      ? 'Resultado: passou.'
      : 'Resultado: não passou. Ponha cada um em candidatos.json, ou em faltaram.json com o motivo.',
  );
  return faltam.length === 0 ? 0 : 1;
}

executar(import.meta.url, main);
