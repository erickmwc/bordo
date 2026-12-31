#!/usr/bin/env node
/**
 * Diz se a posição de cada lugar está confirmada, provável, em dúvida ou reprovada, e por quê. Não usa a
 * internet: compara as opções achadas por `coleta:descobrir` ou `coleta:identidade`.
 *
 * Uso: pnpm coleta:posicoes <CC> [--pasta <pasta de ensaio>]
 *
 * Lê `candidatos.json` ou, antes de ele existir, `descobertos.json`, e grava em cada lugar
 * `posicaoConfirmada`, `posicaoSituacao` e `posicaoMotivos`. Posição já preenchida não muda; a melhor
 * opção, quando há, vai em `posicaoSugerida`. Em `regioes.json`, `area` (south, west, north, east) em
 * cada região é opcional. O que cair fora da cerca do país, da região ou da cidade (`coleta:cercas`) é
 * reprovado; país ainda sem cercas é julgado pelos vizinhos. As regras ficam em `posicoes.mjs`.
 *
 * No fim mostra a porcentagem de confirmadas mais prováveis, só dos lugares escolhidos para o guia
 * (sem `foraDoGuia` nem `pendente`). Da lista bruta de `coleta:descobrir` ela não é calculada.
 */
import fs from 'node:fs';
import path from 'node:path';
import { areaDoGuia, contornoDoPais } from './area.mjs';
import { cercaDoPais } from './cercas.mjs';
import {
  ErroDeUso,
  executar,
  gravarJson,
  gravarLista,
  lerArgumentos,
  lerJson,
  lerLista,
} from './comum.mjs';
import { MINIMO_DE_APOIADAS, avaliarPosicoes, contarApoiadas } from './posicoes.mjs';

const TITULOS = {
  confirmada: 'confirmada',
  provavel: 'provável',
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
  const julgar = cercaDoPais(pais);
  if (!julgar) {
    console.log(`AVISO: "${pais}" ainda não tem cercas. Rode antes: pnpm coleta:cercas ${pais}\n`);
  }
  const resultado = avaliarPosicoes(dados.lugares, {
    pais,
    area: areaDoGuia(pais, dados.area, { qualquerTamanho: true }),
    contorno: contornoDoPais(pais),
    julgar,
    areasDasRegioes: Object.fromEntries(
      regioes.filter((r) => r.area).map((r) => [r.regionId, r.area]),
    ),
  });

  const totais = { confirmada: 0, provavel: 0, em_duvida: 0, reprovada: 0 };
  const bruta = path.basename(arquivo) === 'descobertos.json';
  resultado.forEach((avaliado, i) => {
    const { slug, situacao, motivos, preenchida, sugestao, lat, lng, posicaoFonte } = avaliado;
    const lugar = dados.lugares[i];
    totais[situacao]++;
    if (preenchida) Object.assign(lugar, { lat, lng, ...(posicaoFonte ? { posicaoFonte } : {}) });
    lugar.posicaoConfirmada = situacao === 'confirmada';
    lugar.posicaoSituacao = situacao;
    lugar.posicaoMotivos = motivos;
    if (sugestao) lugar.posicaoSugerida = sugestao;
    else delete lugar.posicaoSugerida;
    // A lista bruta tem milhares: uma linha para cada só encheria o relatório
    if (!bruta) console.log(`${TITULOS[situacao].padEnd(11)} ${slug} | ${motivos.join('; ')}`);
  });
  (bruta ? gravarLista : gravarJson)(arquivo, dados);
  console.log(
    `\n${resultado.length} lugar(es) em ${path.basename(arquivo)}: ${totais.confirmada} confirmada(s), ` +
      `${totais.provavel} provável(is), ${totais.em_duvida} em dúvida, ${totais.reprovada} reprovada(s).`,
  );
  if (path.basename(arquivo) !== 'candidatos.json') {
    console.log('Lista bruta: a porcentagem só vale para os escolhidos, em candidatos.json.');
    return;
  }
  const { escolhidos, apoiadas, porcentagem, passa } = contarApoiadas(
    dados.lugares,
    resultado.map((r) => r.situacao),
  );
  console.log(
    `Confirmadas mais prováveis entre os escolhidos para o guia: ${apoiadas} de ${escolhidos} ` +
      `(${String(porcentagem).replace('.', ',')}%). ` +
      `${passa ? 'Passa' : 'NÃO PASSA'} no mínimo de ${MINIMO_DE_APOIADAS}%.`,
  );
}

executar(import.meta.url, main);
