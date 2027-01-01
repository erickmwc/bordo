#!/usr/bin/env node
/**
 * Confere a escolha dos lugares: todo lugar conhecido que o programa achou precisa estar em
 * `candidatos.json` ou ter um motivo em `faltaram.json`. Não usa IA nem internet. A lista sai em três
 * faixas (`comparar.mjs`), e cada lugar parecido com outro diz com qual. Da faixa 3 ele só mostra os
 * nomes, sem cobrar motivo.
 *
 *   pnpm coleta:escolha SK --regiao bratislava
 *
 * Nasceu de Bratislava: 1.298 achados, 46 escolhidos, e ninguém sabia dizer por que o resto saiu.
 */
import path from 'node:path';
import { cercaDoPais, lerCercas } from './cercas.mjs';
import { ErroDeUso, executar, lerArgumentos, lerCandidatos, lerJson } from './comum.mjs';
import { FAIXAS, acharParecidos, faixaDoLugar } from './comparar.mjs';
import { juizDaLista } from './rodar-pedido.mjs';

/** Abaixo disto o lugar só aparece na lista de nomes, sem cobrar motivo */
const NOTA_MINIMA = 20;
const NOMES_DO_RESTO = 300;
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
        nota(l) >= NOTA_MINIMA &&
        faixaDoLugar(l).faixa < 3 &&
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
  const faltaram = lerJson(path.join(pasta, 'faltaram.json')).faltaram ?? [];
  const julgar = juizDaLista(lerCercas(pais), cercaDoPais(pais));
  const faltam = semDecisao({
    descobertos,
    candidatos,
    faltaram,
    regiao,
    julgar,
  });
  const daRegiao = descobertos.filter((l) => !regiao || l.regionId === regiao);
  const parecidos = acharParecidos(daRegiao);
  const escolhidosAgora = new Set(candidatos.map((l) => l.slug));
  for (const faixa of [1, 2]) {
    console.log(`\n${FAIXAS[faixa]}`);
    for (const l of faltam.filter((x) => faixaDoLugar(x).faixa === faixa)) {
      const igual = parecidos.get(l.slug);
      const aviso = igual
        ? ` | parece ${igual.de.name} (${igual.motivo}${escolhidosAgora.has(igual.de.slug) ? ', já escolhido' : ''}) ${igual.de.slug}`
        : '';
      console.log(`${nota(l)} | ${l.tipo} | ${l.name} | ${l.slug}${aviso}`);
    }
  }
  const explicados = new Set(faltaram.map((l) => l.slug));
  const resto = daRegiao
    .filter(
      (l) =>
        !FORA_DO_GUIA.has(l.tipo) &&
        !escolhidosAgora.has(l.slug) &&
        !explicados.has(l.slug) &&
        !faltam.includes(l) &&
        julgar?.(l).situacao !== 'fora',
    )
    .sort((a, b) => faixaDoLugar(a).faixa - faixaDoLugar(b).faixa || nota(b) - nota(a));
  console.log(`\n${FAIXAS[3]} (sem cobrar motivo)`);
  console.log(
    resto
      .slice(0, NOMES_DO_RESTO)
      .map((l) => l.name)
      .join('; '),
  );
  if (resto.length > NOMES_DO_RESTO) {
    console.log(`(mais ${resto.length - NOMES_DO_RESTO} em descobertos.json)`);
  }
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
