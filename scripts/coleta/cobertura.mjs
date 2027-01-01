#!/usr/bin/env node
/**
 * Confere se algum lugar conhecido ficou de fora da escolha. Não usa IA nem internet.
 *
 * Uso: pnpm coleta:cobertura <CC> [--regiao <id>] [--pasta <pasta de ensaio>]
 *
 * Compara os lugares mais citados de `descobertos.json` com `candidatos.json` e com o guia que já
 * existe. Quem não foi escolhido precisa ter o motivo em `recusados.json` ou `faltaram.json`; quem caiu por falta de
 * fonte precisa mostrar, em `tentou`, que outros sites foram abertos. Termina com erro enquanto
 * houver lugar por decidir, e grava `data/coleta/<CC>/cobertura.json`, que guarda os mais citados:
 * a conferência continua valendo depois que a região sai de `descobertos.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { lerCercas, regiaoDoPonto } from './cercas.mjs';
import {
  ErroDeUso,
  executar,
  gravarJson,
  hojeLocal,
  lerArgumentos,
  lerJson,
  lugaresDoGuia,
} from './comum.mjs';
import { compararComGuia } from './descoberta.mjs';
import { mesmoNome, nomeComum } from './nomes.mjs';

/** Citado em guias de viagem de duas línguas: daqui para cima não sai sem explicação */
const NOTA_MINIMA = 50;
const GUIAS_DE_VIAGEM = 2;
/** Com menos guias que isso, só o muito conhecido obriga a explicar */
const NOTA_SEM_GUIA = 75;
/** Região pouco citada: olha também os primeiros dela, até esta nota */
const PRIMEIROS_DA_REGIAO = 25;
const NOTA_DOS_PRIMEIROS = 38;
/** Quase toda sede de município tem artigo em dezenas de línguas: só as mais citadas contam */
const NOTA_DA_CIDADE = 70;
const SITES_PARA_DESISTIR = 3;

/** Rio, avenida, universidade, represa, shopping e restaurante não são parada por si */
const NAO_E_PARADA = new Set(['outro', 'represa', 'loja ou feira', 'comida e bebida', 'estação']);

const SEM_FONTE =
  /\b(?:fontes?|provas?|p[áa]ginas?|sites?|cita[çc](?:ão|ões)|trechos?|login|captcha|ssl|40[0-9]|429|50[0-9]|n[ãa]o abriu|recusou)\b/i;

const nota = (l) => l.importancia?.nota ?? 0;
const noGuiaDeViagem = (l) =>
  (l.importancia?.guiasDoWikivoyage ?? 0) >= GUIAS_DE_VIAGEM ||
  Boolean(l.importancia?.patrimonioMundial);
const ehCidade = (l) => l.tipo === 'cidade ou vila';

/** Não pode sumir sem explicação. Os demais citados são só para dar uma olhada. */
export const exigeDecisao = (l) =>
  nota(l) < NOTA_MINIMA || nota(l) >= NOTA_SEM_GUIA || noGuiaDeViagem(l);

/** Os lugares mais citados da região, do mais para o menos. */
export function maisCitados(lugares, { cidadesDaRegiao = [] } = {}) {
  const sedes = new Set(cidadesDaRegiao.map(nomeComum));
  const ehSede = (l) =>
    ehCidade(l) &&
    [l.name, l.localName, ...(l.outrosNomes ?? [])].some((n) => n && sedes.has(nomeComum(n)));
  return lugares
    .filter((l) => !NAO_E_PARADA.has(l.tipo) && !ehSede(l))
    .filter((l) => !ehCidade(l) || nota(l) >= NOTA_DA_CIDADE)
    .sort((a, b) => nota(b) - nota(a) || a.name.localeCompare(b.name))
    .filter(
      (l, i) =>
        nota(l) >= NOTA_MINIMA || (i < PRIMEIROS_DA_REGIAO && nota(l) >= NOTA_DOS_PRIMEIROS),
    );
}

/** As anotações de quem ficou de fora. Os arquivos antigos variam nos nomes dos campos. */
export function lerAnotacoes(...arquivos) {
  const anotados = arquivos
    .flatMap((dados) => [dados?.recusados, dados?.faltaram, dados?.lugares])
    .flatMap((lista) => lista ?? []);
  // Um motivo pode valer para vários: { "slugs": ["a", "b"], "motivo": "..." }
  return anotados
    .flatMap((a) => (a.slugs ? a.slugs.map((slug) => ({ ...a, slug })) : [a]))
    .map((a) => ({
      slug: a.slug ?? null,
      name: a.name ?? a.nome ?? '',
      motivo: (a.motivo ?? a.porQueEntra ?? '').trim(),
      tentou: a.tentou ?? [],
    }));
}

const sitesDe = (enderecos) =>
  new Set(
    enderecos
      .filter((url) => URL.canParse(url))
      // A Wikipédia em duas línguas é um site só
      .map((url) => new URL(url).hostname.replace(/^(?:www|[a-z-]+(?=\.wiki\w+\.org$))\./, '')),
  );

/**
 * Separa os `citados` em escolhidos, com motivo, para tentar outra fonte e por decidir. O mesmo
 * lugar pode ter outro nome ou `slug` na escolha: vale a comparação por nome e distância.
 */
export function conferirCobertura(citados, escolhidos, anotacoes) {
  const comLista = (l) => ({
    ...l,
    localName: l.localName ?? l.name,
    outrosNomes: l.outrosNomes ?? [],
  });
  const nomesDe = (l) => [l.name, l.localName, ...(l.outrosNomes ?? [])].filter(Boolean);
  const temPosicao = (l) => Number.isFinite(l.lat) && Number.isFinite(l.lng);
  const escolhidosPorSlug = new Set(escolhidos.map((l) => l.slug));
  // Sem posição não há distância: aí só vale o nome igual
  const comPosicao = escolhidos.filter(temPosicao);
  const semPosicao = escolhidos.filter((l) => !temPosicao(l)).flatMap(nomesDe);
  const daqui = compararComGuia(citados, comPosicao.map(comLista));
  const deLa = compararComGuia(comPosicao, citados.map(comLista));
  const achados = new Set([
    ...[...daqui.encontrados, ...daqui.soOArredor].map((l) => l.slug),
    ...[...deLa.encontrados, ...deLa.soOArredor].map((l) => l.naLista),
  ]);
  const resultado = { escolhidos: [], comMotivo: [], semFonte: [], porDecidir: [], olhar: [] };
  for (const lugar of citados) {
    const nomes = nomesDe(lugar);
    if (
      escolhidosPorSlug.has(lugar.slug) ||
      achados.has(lugar.slug) ||
      nomes.some((n) => semPosicao.some((outro) => mesmoNome(n, outro)))
    ) {
      resultado.escolhidos.push(lugar);
      continue;
    }
    const anotacao = anotacoes.find(
      (a) =>
        a.slug === lugar.slug || (!a.slug && a.name && nomes.some((n) => mesmoNome(n, a.name))),
    );
    if (!anotacao?.motivo) {
      (exigeDecisao(lugar) ? resultado.porDecidir : resultado.olhar).push(lugar);
    } else if (
      SEM_FONTE.test(anotacao.motivo) &&
      sitesDe(anotacao.tentou).size < SITES_PARA_DESISTIR
    ) {
      const tentados = new Set(anotacao.tentou);
      const restam = (lugar.paginas ?? []).map((p) => p.url).filter((url) => !tentados.has(url));
      resultado.semFonte.push({ ...lugar, motivo: anotacao.motivo, restam });
    } else {
      resultado.comMotivo.push(lugar);
    }
  }
  return resultado;
}

/** Só o que a próxima conferência precisa: a lista inteira passa de 10 MB. */
const enxugar = ({ slug, name, localName, outrosNomes, tipo, category, lat, lng, ...l }) => ({
  slug,
  name,
  ...(localName && localName !== name ? { localName } : {}),
  ...(outrosNomes?.length ? { outrosNomes: outrosNomes.slice(0, 6) } : {}),
  tipo,
  category,
  ...(l.grande ? { grande: true } : {}),
  lat,
  lng,
  ...(l.wikipediaTitle ? { wikipediaTitle: l.wikipediaTitle } : {}),
  importancia: {
    nota: nota(l),
    guiasDoWikivoyage: l.importancia?.guiasDoWikivoyage ?? 0,
    patrimonioMundial: Boolean(l.importancia?.patrimonioMundial),
  },
  paginas: (l.paginas ?? []).map(({ url }) => ({ url })),
});

/**
 * Os lugares da região na lista nova. Se a busca dela já saiu de `descobertos.json`, valem os
 * guardados; o que a busca de outra região achou de passagem (`achadoEm`) entra junto.
 */
export function lugaresDaRegiao(regionId, descobertos, guardados = []) {
  const daqui = descobertos.filter((l) => l.regionId === regionId);
  if (daqui.some((l) => !l.achadoEm || l.achadoEm === regionId)) return daqui;
  const slugs = new Set(guardados.map((l) => l.slug));
  return [...guardados, ...daqui.filter((l) => !slugs.has(l.slug))];
}

/**
 * Diz se o lugar está longe de todas as cidades escritas em `regioes.json`. As cercas deixam de lado
 * a cidade afastada das outras (`isolada`), como La Plata na região de Buenos Aires; aqui ela conta.
 */
export function criarAviso(cercas) {
  const regioes = Object.entries(cercas?.regioes ?? {}).map(([regionId, regiao]) => {
    const cidades = Object.entries(regiao.cidades ?? {});
    const juntas = cidades.map(([nome, cidade]) => [nome, { ...cidade, isolada: false }]);
    return [regionId, { ...regiao, cidades: Object.fromEntries(juntas) }];
  });
  const comIsoladas = { ...cercas, regioes: Object.fromEntries(regioes) };
  return (lugar, regionId) =>
    Boolean(comIsoladas.regioes[regionId]) &&
    !cercas.liberados?.[lugar.slug] &&
    !regiaoDoPonto(comIsoladas, lugar, regionId);
}

const linha = (l, resto = '') => `  ${nota(l)} | ${l.tipo} | ${l.name} | ${l.slug}${resto}`;

async function main(argv) {
  const { pais, pasta, opcoes } = lerArgumentos(argv, { regiao: { type: 'string' } });
  const ler = (nome) => {
    const arquivo = path.join(pasta, nome);
    return fs.existsSync(arquivo) ? lerJson(arquivo) : null;
  };
  const candidatos = ler('candidatos.json')?.lugares;
  if (!candidatos) throw new ErroDeUso('Falta candidatos.json: escolha os lugares antes');
  const descobertos = ler('descobertos.json')?.lugares ?? [];
  const regioes = ler('regioes.json')?.regioes ?? [];
  const guardado = ler('cobertura.json') ?? { pais, regioes: {} };
  const anotacoes = lerAnotacoes(ler('recusados.json'), ler('faltaram.json'));
  const comEscolha = [...new Set(candidatos.map((l) => l.regionId))].sort();
  if (opcoes.regiao && !comEscolha.includes(opcoes.regiao)) {
    throw new ErroDeUso(`Nenhum lugar escolhido na região "${opcoes.regiao}"`);
  }
  const foraDaCerca = criarAviso(lerCercas(pais));
  // O país inteiro, com o que já estava no guia: o lugar pode ter ido para a região vizinha
  const jaTemos = [...candidatos, ...lugaresDoGuia(pais)];
  let pendentes = 0;
  for (const regionId of opcoes.regiao ? [opcoes.regiao] : comEscolha) {
    const cidadesDaRegiao = regioes.find((r) => r.regionId === regionId)?.cidades ?? [];
    const citados = maisCitados(
      lugaresDaRegiao(regionId, descobertos, guardado.regioes[regionId]?.citados),
      { cidadesDaRegiao },
    );
    if (citados.length === 0) {
      console.log(`\n${regionId}: sem lista do programa para comparar`);
      continue;
    }
    const fim = conferirCobertura(citados, jaTemos, anotacoes);
    const faltam = fim.porDecidir.length + fim.semFonte.length;
    pendentes += faltam;
    console.log(
      `\n${regionId}: ${citados.length} mais citados, ${fim.escolhidos.length} escolhidos, ` +
        `${fim.comMotivo.length} fora com motivo, ${faltam} por resolver`,
    );
    if (fim.porDecidir.length > 0) {
      console.log(' POR DECIDIR: inclua em candidatos.json ou escreva o motivo em recusados.json');
      for (const l of fim.porDecidir) {
        console.log(
          linha(
            l,
            foraDaCerca(l, regionId) ? ' | fora da cerca: falta a cidade em regioes.json?' : '',
          ),
        );
      }
    }
    if (fim.semFonte.length > 0) {
      console.log(
        ` SEM FONTE: abra outros sites (${SITES_PARA_DESISTIR} no total) e anote em "tentou"`,
      );
      for (const l of fim.semFonte) {
        console.log(linha(l, `\n      motivo: ${l.motivo}`));
        for (const url of l.restam) console.log(`      ainda não tentada: ${url}`);
      }
    }
    if (fim.olhar.length > 0) {
      console.log(
        ` SÓ PARA OLHAR, sem precisar explicar: ${fim.olhar.map((l) => l.name).join('; ')}`,
      );
    }
    guardado.regioes[regionId] = {
      conferidoEm: hojeLocal(),
      escolhidos: fim.escolhidos.length,
      comMotivo: fim.comMotivo.length,
      porResolver: [...fim.porDecidir, ...fim.semFonte].map((l) => l.slug),
      citados: citados.map(enxugar),
    };
  }
  gravarJson(path.join(pasta, 'cobertura.json'), guardado);
  console.log(`\n${pendentes} lugar(es) por resolver.`);
  return pendentes > 0 ? 1 : 0;
}

executar(import.meta.url, main);
