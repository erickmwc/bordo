/**
 * Cercas: até onde vão o país, cada região do guia e cada cidade. Só contas, sem internet; quem baixa os
 * limites e grava `data/cercas/<CC>.json` é `cercar.mjs`.
 *
 * Caixa é sempre `[sul, oeste, norte, leste]`. A cerca de uma cidade é o contorno do município (ou do
 * povoado) nos mapas abertos; a de uma região é a soma das cercas das suas cidades.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  FOLGA_DO_CONTORNO_M,
  caixasDeIlha,
  contornoDoPais,
  longeDoContornoM,
} from './area.mjs';
import { ROOT, distanciaM, latinizar, lerJson } from './comum.mjs';

/** Praia, trilha e parque ficam um pouco para fora do município que lhes dá o nome */
export const MARGEM_DA_CIDADE_KM = 5;
/** Povoado sem contorno próprio: só há um ponto, e o termo dele vai mais longe */
export const MARGEM_DO_PONTO_KM = 10;
export const MARGEM_DA_REGIAO_KM = 10;
/** O vão entre as cidades de uma região diz até onde ela vai; Malta é apertada, a Polônia é larga */
const MENOR_VAO_KM = 5;
/** Cidade sozinha tão longe das outras da região: pode ser de outro lugar com o mesmo nome */
const ISOLADA_KM = 40;
/** Província ou estado com o nome da capital (Soria, Salzburgo) não serve de cerca da cidade */
const MAIOR_DIVISAO_KM = 80;
const MAIOR_MUNICIPIO_KM = 120;
const MESMO_LUGAR_KM = 15;
/** Homônimo até tantas vezes mais longe que o mais próximo ainda pode ser o certo */
const EMPATE = 3;

/** O contorno do país não tem ilhota (Berlengas, Tabarca): `liberados` vale até esta distância dele */
const ILHOTA_M = 20_000;

const ARTIGO =
  /^(?:il|l|ir|is|in|ix|iz|id|it|hal|haz|had|ta|tal|tas|o|a|os|as|el|la|los|las|ilha d[aeo]|vila de|cidade de) /;
/** Nomes em português do Brasil que os mapas abertos não trazem */
const APELIDOS = { madri: 'madrid' };

export function chaveDoNome(nome) {
  const limpo = latinizar(nome)
    .replace(/ħ/g, 'h')
    .replace(/ŧ/g, 't')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const semArtigo = limpo.replace(ARTIGO, '');
  return APELIDOS[semArtigo] ?? semArtigo;
}

/** "Belgrado, Zemun" e "Valdecabras (Cuenca)": o nome inteiro e, se ele não existir, cada parte. */
function chavesDaCidade(cidade) {
  const partes = cidade.split(/[/(),]| - /).filter((p) => p.trim());
  return [[chaveDoNome(cidade)], partes.map(chaveDoNome)];
}

/** Quilômetros do ponto até a caixa; 0 dentro dela. */
export function distanciaDaCaixaKm({ lat, lng }, [sul, oeste, norte, leste]) {
  const perto = {
    lat: Math.min(Math.max(lat, sul), norte),
    lng: Math.min(Math.max(lng, oeste), leste),
  };
  return distanciaM({ lat, lng }, perto) / 1000;
}

const meio = ([sul, oeste, norte, leste]) => ({ lat: (sul + norte) / 2, lng: (oeste + leste) / 2 });
const diagonalKm = ([sul, oeste, norte, leste]) =>
  distanciaM({ lat: sul, lng: oeste }, { lat: norte, lng: leste }) / 1000;
/** Do meio de uma caixa até a borda da outra, a menor das duas contas */
const entreCaixasKm = (a, b) =>
  Math.min(distanciaDaCaixaKm(meio(a), b), distanciaDaCaixaKm(meio(b), a));
const contem = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

const GRANDE = new Set(['region', 'county']);
const BAIRRO = new Set(['macrohood', 'neighborhood']);

/**
 * Índice dos limites por nome. Cada um é `{ id, nomes, tipo, caixa, contorno, divisao, populacao }`;
 * `contorno` diz se há um desenho de verdade ou só um ponto, e `divisao` é o estado ou a província.
 * As divisões grandes ficam à parte: são cerca de região, não de cidade.
 */
export function indexarLimites(limites) {
  const cidades = new Map();
  const divisoes = new Map();
  // O ponto da província de Barcelona, no meio dela, também não é a cidade
  const grandesDemais = new Set(
    limites
      .filter(
        ({ contorno, tipo, caixa }) =>
          contorno &&
          diagonalKm(caixa) > (GRANDE.has(tipo) ? MAIOR_DIVISAO_KM : MAIOR_MUNICIPIO_KM),
      )
      .map(({ id }) => id),
  );
  for (const limite of limites) {
    const destinos = [
      ...(limite.contorno && GRANDE.has(limite.tipo) ? [divisoes] : []),
      ...(grandesDemais.has(limite.id) ? [] : [cidades]),
    ];
    for (const chave of new Set(limite.nomes.map(chaveDoNome))) {
      if (!chave) continue;
      for (const destino of destinos) destino.set(chave, [...(destino.get(chave) ?? []), limite]);
    }
  }
  return { cidades, divisoes };
}

/** Junta os registros do mesmo lugar (município, sede e ponto); homônimos ficam em grupos diferentes. */
function agrupar(limites) {
  const grupos = [];
  const ordenados = [...limites].sort(
    (a, b) => Number(b.contorno) - Number(a.contorno) || diagonalKm(b.caixa) - diagonalKm(a.caixa),
  );
  for (const limite of ordenados) {
    const grupo = grupos.find((g) => entreCaixasKm(g[0].caixa, limite.caixa) <= MESMO_LUGAR_KM);
    if (grupo) grupo.push(limite);
    else grupos.push([limite]);
  }
  return grupos;
}

function maisPertoKm(caixa, outras) {
  return Math.min(Infinity, ...outras.map((o) => entreCaixasKm(caixa, o)));
}

function montarCerca(grupos) {
  const registros = grupos.flat();
  const comContorno = registros.filter((r) => r.contorno);
  const usados = comContorno.length > 0 ? comContorno : registros;
  const caixas = usados
    .map((r) => r.caixa.map((v) => Number(v.toFixed(4))))
    .filter(
      (c, i, todas) => !todas.some((o, j) => j !== i && contem(o, c) && (!contem(c, o) || j < i)),
    );
  return {
    caixas,
    margemKm: comContorno.length > 0 ? MARGEM_DA_CIDADE_KM : MARGEM_DO_PONTO_KM,
    ...(comContorno.length > 0 ? {} : { soPonto: true }),
  };
}

/** A mesma cidade com outra base pode ser outra: há uma Santa Bárbara em cada ilha dos Açores. */
export const chaveDaCidade = (cidade, base) =>
  base && base !== cidade ? `${cidade} (${base})` : cidade;

const populacao = (grupo) => Math.max(0, ...grupo.map((r) => r.populacao ?? 0));

/** A mais conhecida das homônimas: a capital da província de mesmo nome, depois a de mais gente. */
function maisConhecida(homonimas, divisoesComONome) {
  const peso = (grupo) => {
    const capital = divisoesComONome.some(
      (d) => distanciaDaCaixaKm(meio(grupo[0].caixa), d.caixa) === 0,
    );
    return [Number(capital), populacao(grupo), diagonalKm(grupo[0].caixa)];
  };
  return homonimas
    .map((grupo) => ({ grupo, peso: peso(grupo) }))
    .sort((a, b) => b.peso[0] - a.peso[0] || b.peso[1] - a.peso[1] || b.peso[2] - a.peso[2])[0]
    .grupo;
}

/** As caixas ligadas entre si por vãos de até `ISOLADA_KM`: a maior turma é a região. */
function maiorTurma(caixas) {
  let maior = [];
  const soltas = new Set(caixas);
  for (const inicio of caixas) {
    if (!soltas.delete(inicio)) continue;
    const turma = [inicio];
    for (const atual of turma) {
      for (const outra of soltas) {
        if (entreCaixasKm(atual, outra) > ISOLADA_KM) continue;
        soltas.delete(outra);
        turma.push(outra);
      }
    }
    if (turma.length > maior.length) maior = turma;
  }
  return maior;
}

/**
 * Entre homônimos, o mais próximo das referências. Se nenhum está bem mais perto que os outros, não dá
 * para saber qual é, e ficam todos os que servem.
 */
function maisProximos(grupos, referencias, folgaKm) {
  const comDistancia = grupos.map((grupo) => ({
    grupo,
    km: maisPertoKm(grupo[0].caixa, referencias),
  }));
  const menorKm = Math.min(...comDistancia.map(({ km }) => km));
  const limite = Math.max(menorKm * EMPATE, folgaKm);
  return {
    menorKm,
    escolhidos: comDistancia.filter(({ km }) => km <= limite).map(({ grupo }) => grupo),
  };
}

/**
 * Cerca de cada cidade, por região. `cidades` é `{ regionId: [["Rabat", "Mdina"]] }`, com a cidade-base de
 * cada uma, ou `null`; `nomesDasRegioes` acha a ilha ou o estado inteiro ("Boa Vista"). Quando há mais de um lugar com o nome, fica o que está junto da cidade-base
 * ou, sem ela, das outras cidades da região: a Rabat de Mdina, e não a de Gozo. As posições dos lugares
 * do guia não entram na conta, para uma posição errada não mudar a cerca.
 */
export function cercarCidades(cidades, limites, nomesDasRegioes = {}) {
  const { cidades: indice, divisoes: grandes } = indexarLimites(limites);
  const procurar = (nome) => {
    const [inteiro, partes] = chavesDaCidade(nome);
    for (const chave of [...inteiro, ...partes]) {
      const achados = indice.get(chave);
      if (!achados) continue;
      // O bairro de Salamanca, em Madri, só vale se não houver cidade com o nome
      const maiores = achados.filter((l) => !BAIRRO.has(l.tipo));
      return agrupar(maiores.length > 0 ? maiores : achados);
    }
    return [];
  };
  const regioes = {};
  for (const [regionId, pares] of Object.entries(cidades)) {
    const nomes = [...new Set(pares.map(([nome]) => nome))];
    const grupos = new Map(nomes.map((nome) => [nome, procurar(nome)]));
    const unicas = [...grupos.values()].filter((g) => g.length === 1).map(([g]) => g[0].caixa);

    // Cidade-base é a conhecida: entre homônimas, a de mais gente
    const bases = new Map();
    for (const base of new Set(pares.map(([, base]) => base).filter(Boolean))) {
      const homonimas = grupos.get(base) ?? procurar(base);
      if (homonimas.length === 0) continue;
      // Primeiro as que ficam perto de outra cidade da região: a Madalena do Pico, e não a do Porto
      const daqui = homonimas.filter(([g]) => maisPertoKm(g.caixa, unicas) <= ISOLADA_KM);
      bases.set(
        base,
        maisConhecida(daqui.length > 0 ? daqui : homonimas, grandes.get(chaveDoNome(base)) ?? []),
      );
    }
    const ancoras = [...new Set([...unicas, ...[...bases.values()].map((g) => g[0].caixa)])];
    const firmes = maiorTurma(ancoras);
    const vaos = firmes.map((c) =>
      maisPertoKm(
        c,
        firmes.filter((o) => o !== c),
      ),
    );
    const vaoKm = Math.min(
      ISOLADA_KM,
      Math.max(MENOR_VAO_KM, ...vaos.filter((km) => Number.isFinite(km))),
    );

    const inteira = (grandes.get(chaveDoNome(nomesDasRegioes[regionId] ?? '')) ?? []).map((d) =>
      d.caixa.map((v) => Number(v.toFixed(4))),
    );
    const [maiorInteira] = inteira.sort((a, b) => diagonalKm(b) - diagonalKm(a));
    const daRegiao = {
      vaoKm: Number(vaoKm.toFixed(1)),
      ...(maiorInteira ? { inteira: maiorInteira } : {}),
      cidades: {},
      semCerca: [],
    };
    for (const [nome, nomeDaBase] of pares) {
      const homonimos = grupos.get(nome);
      if (homonimos.length === 0) {
        if (!daRegiao.semCerca.includes(nome)) daRegiao.semCerca.push(nome);
        continue;
      }
      const base = bases.get(nomeDaBase);
      let escolhidos = homonimos;
      let longeKm = 0;
      if (nome === nomeDaBase && base) escolhidos = [base];
      else {
        const perto = base
          ? maisProximos(homonimos, [base[0].caixa], MENOR_VAO_KM)
          : maisProximos(homonimos, firmes, vaoKm);
        if (homonimos.length > 1) ({ escolhidos } = perto);
        longeKm = Math.min(
          perto.menorKm,
          maisPertoKm(
            escolhidos[0][0].caixa,
            firmes.filter((c) => c !== escolhidos[0][0].caixa),
          ),
        );
      }
      const divisoes = new Set(escolhidos.flat().map((r) => r.divisao));
      const [divisao] = divisoes;
      daRegiao.cidades[chaveDaCidade(nome, nomeDaBase)] = {
        ...montarCerca(escolhidos),
        ...(longeKm > ISOLADA_KM && Number.isFinite(longeKm) ? { isolada: true } : {}),
        ...(homonimos.length > 1 ? { repetido: true } : {}),
        ...(divisoes.size === 1 && divisao ? { divisao } : {}),
      };
    }
    regioes[regionId] = daRegiao;
  }
  return regioes;
}

const arredondar = (km) => (km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km)));

function acharCidade(regioes, { regionId, city, baseCity }) {
  const cidades = regioes?.[regionId]?.cidades ?? {};
  return cidades[chaveDaCidade(city, baseCity)] ?? cidades[city] ?? null;
}

/** Toda caixa que pode cercar uma ilha: as das cidades e as acertadas à mão. */
export function caixasDasIlhas({ regioes = {}, ajustes = {} } = {}) {
  return [
    ...Object.values(regioes)
      .flatMap((r) => Object.values(r.cidades ?? {}))
      .flatMap((c) => c.caixas),
    ...Object.values(ajustes),
  ];
}

/**
 * Monta o juiz de um país: `julgar(lugar)` devolve `{ situacao, nivel, km, motivo }`.
 * - `dentro`: está na cerca da cidade ou, sem ela, na da região;
 * - `fora`: negado, com o nível (`pais`, `cidade` ou `regiao`);
 * - `conferir`: não há cerca firme da cidade, mas país e região batem.
 *
 * `ajustes` do arquivo ("regiao|cidade": caixa) valem mais que os mapas; `liberados` são os lugares que
 * alguém conferiu e que ficam mesmo longe da cidade.
 */
export function criarCerca(dados, contorno = []) {
  const { regioes = {}, ajustes = {}, liberados = {} } = dados ?? {};
  const cidadeDe = (regionId, cidade, base) => {
    const ajuste = ajustes[`${regionId}|${cidade}`];
    if (ajuste) return { caixas: [ajuste], margemKm: MARGEM_DA_CIDADE_KM };
    return acharCidade(regioes, { regionId, city: cidade, baseCity: base });
  };
  const caixasDaRegiao = (regionId) => [
    ...(regioes[regionId]?.inteira ? [regioes[regionId].inteira] : []),
    ...Object.values(regioes[regionId]?.cidades ?? {})
      .filter((c) => !c.isolada)
      .flatMap((c) => c.caixas),
    ...Object.entries(ajustes)
      .filter(([chave]) => chave.startsWith(`${regionId}|`))
      .map(([, caixa]) => caixa),
  ];
  const margemDaRegiao = (regionId) => Math.max(MARGEM_DA_REGIAO_KM, regioes[regionId]?.vaoKm ?? 0);
  const ate = (ponto, caixas) =>
    Math.min(Infinity, ...caixas.map((c) => distanciaDaCaixaKm(ponto, c)));
  const ilhas = caixasDeIlha(caixasDasIlhas(dados), contorno);

  function julgar({ slug, lat, lng, city, baseCity, regionId }) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng))
      return { situacao: 'conferir', motivo: 'sem posição' };
    const ponto = { lat, lng };
    const fora = (nivel, km, nome) => ({
      situacao: 'fora',
      nivel,
      km: Number(km.toFixed(1)),
      motivo: `fora da cerca ${nome}: a ${arredondar(km)} km dela`,
    });
    const doPais = longeDoContornoM(ponto, contorno, ilhas);
    const foraDoPais = doPais !== null && doPais > FOLGA_DO_CONTORNO_M;
    if (foraDoPais && !(liberados[slug] && doPais <= ILHOTA_M)) {
      return fora('pais', doPais / 1000, 'do país');
    }
    if (liberados[slug]) return { situacao: 'dentro', motivo: liberados[slug] };

    const cidade = city ? cidadeDe(regionId, city, baseCity) : null;
    if (cidade) {
      const km = ate(ponto, cidade.caixas);
      if (km <= cidade.margemKm) return { situacao: 'dentro' };
      if (!cidade.isolada && !cidade.soPonto) return fora('cidade', km, `da cidade "${city}"`);
    }
    const daRegiao = caixasDaRegiao(regionId);
    const km = ate(ponto, daRegiao);
    if (daRegiao.length >= 3 && km > margemDaRegiao(regionId))
      return fora('regiao', km, `da região "${regionId}"`);
    if (!city) return { situacao: 'dentro' };
    return {
      situacao: 'conferir',
      motivo: cidade
        ? `longe do ponto de "${city}" nos mapas abertos, que pode ser outro lugar com este nome`
        : `os mapas abertos não têm a cerca de "${city}"`,
    };
  }
  julgar.ilhas = ilhas;
  return julgar;
}

/**
 * Em que região o ponto cai, pelas caixas das cidades: a mais próxima, se ele não passar da margem dela.
 * `null` quando não cai em nenhuma. Empate fica com `atual`. Não usa a divisão inteira (estado), que
 * engoliria a capital.
 */
export function regiaoDoPonto(dados, { lat, lng }, atual = null) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let melhor = null;
  for (const [regionId, { cidades = {}, vaoKm = 0 }] of Object.entries(dados?.regioes ?? {})) {
    const caixas = [
      ...Object.values(cidades)
        .filter((c) => !c.isolada)
        .flatMap((c) => c.caixas),
      ...Object.entries(dados.ajustes ?? {})
        .filter(([chave]) => chave.startsWith(`${regionId}|`))
        .map(([, caixa]) => caixa),
    ];
    const km = Math.min(Infinity, ...caixas.map((c) => distanciaDaCaixaKm({ lat, lng }, c)));
    if (km > Math.max(MARGEM_DA_REGIAO_KM, vaoKm)) continue;
    if (!melhor || km < melhor.km || (km === melhor.km && regionId === atual)) {
      melhor = { regionId, km };
    }
  }
  return melhor?.regionId ?? null;
}

/** Até onde um ponto ainda fala do lugar liberado, e não de um homônimo */
const PERTO_DO_LIBERADO_M = 5000;

/**
 * O ponto achado numa base serve para este lugar? Fora da cerca, é de um homônimo. O lugar liberado
 * fica fora dela de propósito: para ele valem também os pontos perto da posição conferida.
 */
export function opcaoNaCerca(julgar, lugar, opcao) {
  if (!julgar || !Number.isFinite(opcao.lat)) return true;
  const foraSemLiberar = ({ lat, lng }) =>
    julgar({ ...lugar, slug: null, lat, lng }).situacao === 'fora';
  if (!foraSemLiberar(opcao)) return true;
  return (
    Number.isFinite(lugar.lat) &&
    distanciaM(lugar, opcao) <= PERTO_DO_LIBERADO_M &&
    foraSemLiberar(lugar) &&
    julgar(lugar).situacao !== 'fora'
  );
}

export const arquivoDasCercas = (pais) => path.join(ROOT, 'data/cercas', `${pais}.json`);

/** Cercas gravadas do país, ou `null` quando ainda não foram feitas. */
export function lerCercas(pais) {
  const arquivo = arquivoDasCercas(pais);
  return fs.existsSync(arquivo) ? lerJson(arquivo) : null;
}

/** O juiz com as cercas gravadas; sem o arquivo, `null`. */
export function cercaDoPais(pais) {
  const dados = lerCercas(pais);
  return dados && criarCerca(dados, contornoDoPais(pais));
}

/** Duas ou três divisões para o país todo não separam uma cidade da homônima */
const DIVISAO_NAO_AJUDA = new Set(['BA', 'RS']);

/**
 * O que ajuda o Google Maps a não trocar de cidade. O rótulo do guia ("Mdina, Rabat e o norte") não
 * serve: com ele a busca abre uma lista. Vale o nome dado à mão em `nomeNoMapa` ou, para cidade de nome
 * repetido no país, o estado ou província dela.
 */
export function regiaoNoMapa(dados, { city, baseCity, regionId }) {
  const aMao = dados?.nomeNoMapa?.[regionId];
  if (aMao) return aMao;
  const cidade = acharCidade(dados?.regioes, { regionId, city, baseCity });
  if (!cidade?.repetido || !cidade.divisao || DIVISAO_NAO_AJUDA.has(dados.pais)) return null;
  // "Opština Žabljak" não diz nada além de Žabljak
  return chaveDoNome(cidade.divisao).includes(chaveDoNome(city)) ? null : cidade.divisao;
}

/** Campos que o `country:build` põe em cada lugar para o link do mapa; vazio sem cercas gravadas. */
export function camposDoMapa(pais) {
  const dados = lerCercas(pais);
  if (!dados) return () => ({});
  const julgar = cercaDoPais(pais);
  return (lugar) => {
    const mapsArea = regiaoNoMapa(dados, lugar);
    return {
      ...(mapsArea ? { mapsArea } : {}),
      ...(julgar(lugar).situacao === 'fora' ? { outsideFence: true } : {}),
    };
  };
}
