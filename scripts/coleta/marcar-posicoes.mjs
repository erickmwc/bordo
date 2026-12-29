#!/usr/bin/env node
/**
 * Diz se a posição de cada lugar está confirmada, em dúvida ou reprovada, e por quê. Não usa a
 * internet: compara as opções achadas por `coleta:descobrir` ou `coleta:identidade`.
 *
 * Uso: pnpm coleta:posicoes <CC> [--pasta <pasta de ensaio>]
 *
 * Lê `candidatos.json` ou, antes de ele existir, `descobertos.json`, e grava em cada lugar
 * `posicaoConfirmada`, `posicaoSituacao` e `posicaoMotivos`. Posição já preenchida não muda; a melhor
 * opção, quando há, vai em `posicaoSugerida`. Em `regioes.json`, `area` (south, west, north, east) em
 * cada região é opcional; sem ela, o lugar é julgado pelos vizinhos. As regras ficam em `posicoes.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { areaDoGuia, contornoDoPais } from './area.mjs';
import { ErroDeUso, executar, gravarJson, lerArgumentos, lerJson, lerLista } from './comum.mjs';
import { avaliarPosicoes } from './posicoes.mjs';

const TITULOS = {
  confirmada: 'confirmada',
  em_duvida: 'em dúvida',
  reprovada: 'REPROVADA',
};

async function main(argv) {
  const { pais, pasta } = lerArgumentos(argv);
  const { arquivo, dados } = lerLista({ pais, pasta });
  if (!dados.lugares.some((l) => l.opcoesDePosicao?.length > 0)) {
    throw new ErroDeUso(
      `${path.basename(arquivo)} ainda não tem posições para comparar. Rode antes: pnpm coleta:identidade ${pais}`,
    );
  }
  const arquivoRegioes = path.join(pasta, 'regioes.json');
  const regioes = fs.existsSync(arquivoRegioes) ? (lerJson(arquivoRegioes).regioes ?? []) : [];
  const resultado = avaliarPosicoes(dados.lugares, {
    pais,
    area: areaDoGuia(pais, dados.area),
    contorno: contornoDoPais(pais),
    areasDasRegioes: Object.fromEntries(
      regioes.filter((r) => r.area).map((r) => [r.regionId, r.area]),
    ),
  });

  const totais = { confirmada: 0, em_duvida: 0, reprovada: 0 };
  resultado.forEach(({ slug, situacao, motivos, preenchida, sugestao, lat, lng }, i) => {
    const lugar = dados.lugares[i];
    totais[situacao]++;
    if (preenchida) Object.assign(lugar, { lat, lng });
    lugar.posicaoConfirmada = situacao === 'confirmada';
    lugar.posicaoSituacao = situacao;
    lugar.posicaoMotivos = motivos;
    if (sugestao) lugar.posicaoSugerida = sugestao;
    else delete lugar.posicaoSugerida;
    console.log(`${TITULOS[situacao].padEnd(11)} ${slug} | ${motivos.join('; ')}`);
  });
  gravarJson(arquivo, dados);
  console.log(
    `\n${resultado.length} lugar(es) em ${path.basename(arquivo)}: ${totais.confirmada} confirmada(s), ` +
      `${totais.em_duvida} em dúvida, ${totais.reprovada} reprovada(s).`,
  );
}

executar(import.meta.url, main);
