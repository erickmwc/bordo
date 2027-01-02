/** Compara nomes e posições das bases abertas com os candidatos. Só contas, sem internet. */
import { FOLGA_DO_CONTORNO_M, dentroDaArea, longeDoContornoM } from './area.mjs';
import { opcaoNaCerca } from './cercas.mjs';
import { distanciaM, latinizar } from './comum.mjs';
import {
  grauDoNome,
  mesmoNome,
  nomesDoLugar,
  palavrasDoNome,
  parecidas,
  soLevaONome,
  tipoDesmente,
} from './nomes.mjs';

// O mini servidor importa daqui
export { palavrasDoNome };

const LIMITE_M = 300;
const LIMITE_AREA_M = 1000;
/** Duas bases no mesmíssimo ponto: uma copiou a outra, e isso não prova nada */
const COPIA_M = 2;
/** Abaixo disto os nomes têm pouco em comum */
export const SEMELHANCA_MINIMA = 0.5;
/** Mais longe que isto, o nome igual é de outro lugar, e não do vizinho confundido com este */
const VIZINHO_M = 5000;
const MAXIMO_DE_OPCOES = 40;
/** Lugar grande: duas fontes podem marcar pontos diferentes dele */
const NOME_DE_AREA =
  /\b(?:lago|lagoa|parque|canion|desfiladeiro|vila|aldeia|jezero|kanjon|selo|lake|canyon|gorge|village|national park|nacionalni park)\b/;

/** `grande: true` vem de `coleta:descobrir`: praia, serra, vale, ilha. */
export function limiteDoLugar({ category, name = '', localName = '', grande = false }) {
  return grande ||
    ['park', 'village'].includes(category) ||
    NOME_DE_AREA.test(latinizar(`${name} ${localName ?? ''}`))
    ? LIMITE_AREA_M
    : LIMITE_M;
}

/** Palavra rara pesa mais: "Crno" diz muito, "restoran" diz pouco. */
export function criarPesos(listasDeNomes) {
  const frequencia = new Map();
  for (const nomes of listasDeNomes) {
    for (const palavra of new Set(nomes.flatMap((n) => [...palavrasDoNome(n)]))) {
      frequencia.set(palavra, (frequencia.get(palavra) ?? 0) + 1);
    }
  }
  const total = listasDeNomes.length + 1;
  return (palavra) => Math.log(1 + total / (frequencia.get(palavra) ?? 1));
}

/**
 * De 0 a 1; só dá 1 quando as palavras são as mesmas. O nome da cidade não conta quando só um dos
 * lados o escreve ("Žabljak, Crno jezero"), desde que o lugar seja mesmo daquela cidade.
 */
export function semelhanca(nomeA, nomeB, { cidade = '', naCidade = false, peso = () => 1 } = {}) {
  let a = palavrasDoNome(nomeA);
  let b = palavrasDoNome(nomeB);
  const daCidade = palavrasDoNome(cidade);
  const semCidade = (palavras, outras) => {
    const resto = new Set([...palavras].filter((p) => !daCidade.has(p) || outras.has(p)));
    return resto.size > 0 ? resto : palavras;
  };
  const aOriginal = a;
  if (naCidade) a = semCidade(a, b);
  b = semCidade(b, aOriginal);
  if (a.size === 0 || b.size === 0) return 0;

  let comum = 0;
  let total = 0;
  for (const p of a) {
    const par = b.has(p) ? p : [...b].find((q) => !a.has(q) && parecidas(p, q));
    total += peso(p);
    if (par) comum += peso(p) * (par === p ? 1 : 0.8);
  }
  for (const p of b) {
    if (!a.has(p) && ![...a].some((q) => !b.has(q) && parecidas(p, q))) total += peso(p);
  }
  return comum / total;
}

/** Quanto os nomes de um registro combinam com os do candidato. */
export function melhorSemelhanca(lugar, registro, peso) {
  const cidade = lugar.baseCity ?? '';
  const naCidade = [...palavrasDoNome(cidade)].some((p) =>
    palavrasDoNome(registro.localidade).has(p),
  );
  let melhor = 0;
  for (const a of nomesDoLugar(lugar)) {
    for (const b of registro.nomes) {
      melhor = Math.max(melhor, semelhanca(a, b, { cidade, naCidade, peso }));
    }
  }
  return melhor;
}

/** Começo igual que `parecidas` exige: serve de chave para achar "jezera" a partir de "jezero" */
const COMECO = 5;

/**
 * Devolve uma função que dá os registros com alguma palavra em comum com o lugar. Os outros têm
 * semelhança 0. Comparar cada lugar com todos os registros de uma região levava horas.
 */
export function criarBuscaPorNome(registros) {
  const porPalavra = new Map();
  const porComeco = new Map();
  for (const registro of registros) {
    for (const palavra of new Set(registro.nomes.flatMap((n) => [...palavrasDoNome(n)]))) {
      if (!porPalavra.has(palavra)) {
        porPalavra.set(palavra, []);
        const comeco = palavra.slice(0, COMECO);
        if (!porComeco.has(comeco)) porComeco.set(comeco, []);
        porComeco.get(comeco).push(palavra);
      }
      porPalavra.get(palavra).push(registro);
    }
  }
  return (lugar) => {
    const achados = new Set();
    for (const p of new Set(nomesDoLugar(lugar).flatMap((n) => [...palavrasDoNome(n)]))) {
      for (const q of porComeco.get(p.slice(0, COMECO)) ?? []) {
        if (q !== p && !parecidas(p, q)) continue;
        for (const registro of porPalavra.get(q)) achados.add(registro);
      }
    }
    return [...achados];
  };
}

/** Bases que só `coleta:descobrir` consulta: procurar de novo não as traz de volta. */
const SO_DA_DESCOBERTA = /^(?:wikidata|wikivoyage|commons)(?::|$)/;
const mesmaOpcao = (a, b) =>
  a.origem === b.origem && (a.id && b.id ? a.id === b.id : a.nome === b.nome);

/**
 * Opções que a procura de agora não achou, mas que continuam valendo como prova: as que
 * `coleta:descobrir` juntou (`descobertas`) e as que o lugar já tinha de bases não consultadas aqui.
 */
export function provasGuardadas({ novas, anteriores = [], descobertas = [] }) {
  const guardadas = [];
  for (const opcao of [
    ...descobertas,
    ...anteriores.filter((o) => SO_DA_DESCOBERTA.test(o.origem)),
  ]) {
    if ([...novas, ...guardadas].some((o) => mesmaOpcao(o, opcao))) continue;
    const { distanciasM: _, ...prova } = opcao;
    guardadas.push(prova);
  }
  return guardadas;
}

/** Ordena, numera e mede as distâncias entre todas as opções. */
export function organizarOpcoes(achadas) {
  const boas = achadas
    .filter((o) => o.semelhanca >= SEMELHANCA_MINIMA)
    .sort((a, b) => b.semelhanca - a.semelhanca || a.origem.localeCompare(b.origem));
  const opcoes = boas.slice(0, MAXIMO_DE_OPCOES).map((o) => ({
    ...o,
    semelhanca: Number(o.semelhanca.toFixed(2)),
    nomeIgual: o.nomeIgual ?? o.semelhanca > 0.999,
  }));
  return {
    opcoes: opcoes.map((o) => ({ ...o, distanciasM: opcoes.map((outra) => distanciaM(o, outra)) })),
    omitidas: boas.length - opcoes.length,
  };
}

/**
 * A Wikidata, os idiomas da Wikipédia e o Commons copiam a posição uns dos outros: contam como uma
 * origem só. O mesmo vale para tudo que sai do OpenStreetMap.
 */
export function origemIndependente(origem) {
  if (/^(?:wikidata|wikipedia|commons)(?::|$)/.test(origem)) return 'wikimedia';
  if (/^(?:overture:)?openstreetmap/.test(origem)) return 'openstreetmap';
  return origem.startsWith('wikivoyage:') ? 'wikivoyage' : origem;
}

const casasDecimais = (n) => String(n).split('.')[1]?.length ?? 0;

/** O Wikivoyage costuma repetir a posição da Wikidata com menos casas: isso é cópia, não prova. */
function umaCopiouAOutra(a, b, metros) {
  if (metros < COPIA_M) return true;
  const origens = [a, b].map((o) => origemIndependente(o.origem));
  if (!origens.includes('wikivoyage') || !origens.includes('wikimedia')) return false;
  return ['lat', 'lng'].every((eixo) => {
    const casas = Math.min(casasDecimais(a[eixo]), casasDecimais(b[eixo]));
    return Math.abs(a[eixo] - b[eixo]) <= 0.51 * 10 ** -casas;
  });
}

/**
 * Diz por que a posição não é exata o bastante, ou `null`. Três casas decimais são cerca de 100 m:
 * servem para uma praia, não para um prédio. Minutos inteiros (14°55') são quase 2 km.
 */
export function motivoDeArredondamento(lugar, { lat, lng }) {
  const casas = Math.max(casasDecimais(lat), casasDecimais(lng));
  const minimo = limiteDoLugar(lugar) === LIMITE_AREA_M ? 3 : 4;
  if (casas < minimo) return `ponto arredondado: só ${casas} casa(s) decimal(is)`;
  const minutoInteiro = (v) => Math.abs(v * 60 - Math.round(v * 60)) < 0.0035;
  if (minutoInteiro(lat) && minutoInteiro(lng)) {
    return 'ponto arredondado: graus e minutos inteiros, sem os segundos';
  }
  return null;
}

const temPonto = (o) => Number.isFinite(o?.lat) && Number.isFinite(o?.lng);

const distanciaPorExtenso = (metros) =>
  metros < 1000 ? `${metros} m` : `${(metros / 1000).toFixed(1).replace('.', ',')} km`;

/** O ponto cai dentro do contorno da opção (vale, ilha, parque): o meio dela longe não o desmente. */
const dentroDaCaixa = ({ lat, lng }, { caixa }) =>
  Boolean(caixa) && lat >= caixa[0] && lng >= caixa[1] && lat <= caixa[2] && lng <= caixa[3];

/**
 * Opções que são mesmo do lugar, com o `grau` do nome. `nomeIgual` já vem da procura; quem não o tem
 * ainda pode dizer a mesma coisa com outras palavras. Comércio com o nome do lugar sai.
 */
function opcoesDoLugar(lugar, opcoes, pais) {
  return opcoes
    .filter((o) => temPonto(o) && (!o.pais || o.pais === pais.slice(0, 2)))
    .map((o) => {
      if (o.daFonte) return { ...o, grau: 'igual' };
      if (soLevaONome(lugar, o)) return null;
      if (origemIndependente(o.origem) === 'openstreetmap' && tipoDesmente(lugar, o)) return null;
      const grau = o.nomeIgual ? 'igual' : grauDoNome(lugar, o, { pais });
      const principal = Boolean(grau && grauDoNome(lugar, o, { pais, soPrincipal: true }));
      return { ...o, grau, principal };
    })
    .filter((o) => o?.grau);
}

/** Nomes diferentes entre si, que só combinam por `outrosNomes`: a folga de lugar grande não vale. */
function limiteDoPar(a, b, limite) {
  if (a.principal && b.principal) return limite;
  if ((a.daFonte && b.principal) || (b.daFonte && a.principal)) return limite;
  return !a.daFonte && !b.daFonte && mesmoNome(a.nome, b.nome) ? limite : LIMITE_M;
}

/**
 * Procura duas origens independentes, com o mesmo nome e perto uma da outra. Se isso acontecer em
 * dois lugares diferentes do mapa, não confirma nenhum: a escolha é de uma pessoa.
 */
export function confirmarPosicao(lugar, opcoes, pais) {
  const limite = limiteDoLugar(lugar);
  const manual = temPonto(lugar) ? lugar : null;
  const doLugar = opcoesDoLugar(lugar, opcoes, pais).filter((o) => o.grau === 'igual');
  const servem = doLugar.filter((o) => !manual || distanciaM(manual, o) <= limite);
  const escrita = origemIndependente(origemDoEndereco(lugar.posicaoFonte) ?? '');
  // Por perto só há o apelido ("Babji zob"), e o nome principal ("Jama pod Babjim zobom") está longe
  const outroPonto =
    manual && !servem.some((o) => o.principal)
      ? doLugar.find(
          (o) =>
            o.principal &&
            distanciaM(manual, o) <= VIZINHO_M &&
            !dentroDaCaixa(manual, o) &&
            origemIndependente(o.origem) !== escrita,
        )
      : null;
  if (outroPonto) {
    const metros = distanciaM(manual, outroPonto);
    return {
      confirmada: false,
      outroPonto: true,
      motivo: `${outroPonto.origem} põe "${outroPonto.nome}" longe, a ${distanciaPorExtenso(metros)}`,
    };
  }
  // Quem só combina com um dos `outrosNomes` pode ser o vizinho famoso: tem de estar no próprio ponto
  const pontoServe = (a, b) =>
    !manual || [a, b].every((o) => o.daFonte || distanciaM(manual, o) <= limiteDoPar(a, b, limite));
  const pares = [];
  let copias = false;
  servem.forEach((a, i) => {
    for (const b of servem.slice(i + 1)) {
      if (origemIndependente(a.origem) === origemIndependente(b.origem)) continue;
      const metros = distanciaM(a, b);
      if (umaCopiouAOutra(a, b, metros)) copias = true;
      else if (metros <= limiteDoPar(a, b, limite) && pontoServe(a, b)) {
        pares.push({ a, b, metros });
      }
    }
  });
  if (pares.length === 0) {
    return {
      confirmada: false,
      motivo: copias
        ? 'duas origens no mesmo ponto: uma copiou a outra'
        : 'sem duas origens independentes de acordo',
    };
  }
  pares.sort((x, y) => x.metros - y.metros);
  const [par] = pares;
  if (pares.some((p) => distanciaM(p.a, par.a) > 2 * limite)) {
    return { confirmada: false, motivo: 'há mais de um lugar com este nome e duas origens' };
  }
  // Para lago e parque, o ponto do artigo; para um prédio, o ponto da base de lugares
  const wiki = [par.a, par.b].find((o) => origemIndependente(o.origem) === 'wikimedia');
  const base = [par.a, par.b].find((o) => o !== wiki);
  const preferidas = limite === LIMITE_AREA_M && wiki ? [wiki, base] : [base, wiki ?? par.a];
  // O OpenStreetMap confere; o ponto gravado sai da outra origem sempre que ela for exata
  const doOsm = (o) => origemIndependente(o.origem) === 'openstreetmap';
  preferidas.sort((a, b) => Number(doOsm(a)) - Number(doOsm(b)));
  // Entre duas que concordam, a que não está arredondada
  const ponto = preferidas.find((o) => !motivoDeArredondamento(lugar, o)) ?? preferidas[0];
  return {
    confirmada: true,
    lat: ponto.lat,
    lng: ponto.lng,
    // A licença dele pede o crédito: o endereço fica anotado junto da posição
    ...(doOsm(ponto) && ponto.id
      ? { posicaoFonte: `https://www.openstreetmap.org/${ponto.id}` }
      : {}),
    metros: par.metros,
    origens: [par.a.origem, par.b.origem],
  };
}

/** Mapas feitos com os dados do OpenStreetMap: copiar deles é copiar dele. */
const FEITO_COM_O_OSM =
  /(?:^|\.)(?:openstreetmap\.(?:org|de|fr)|osm\.org|opentopomap\.org|openseamap\.org|waymarkedtrails\.org|mapcarta\.com|organicmaps\.app|overpass-turbo\.eu)$/;

/** Site de onde a posição foi copiada à mão (`posicaoFonte`) → origem. */
function origemDoEndereco(endereco) {
  if (!URL.canParse(endereco ?? '')) return null;
  const host = new URL(endereco).hostname.replace(/^www\./, '');
  if (FEITO_COM_O_OSM.test(host)) return 'openstreetmap';
  const [, idioma, projeto] =
    /^(?:([a-z-]+)\.)?(?:m\.)?(wikipedia|wikivoyage)\.org$/.exec(host) ?? [];
  if (projeto) return `${projeto}:${idioma ?? 'en'}`;
  if (/(?:^|\.)wikidata\.org$/.test(host)) return 'wikidata';
  if (host === 'commons.wikimedia.org') return 'commons';
  return /(?:^|\.)overturemaps\.org$/.test(host) ? 'overture' : host;
}

/** "overture" sozinho não diz de qual base a posição saiu: não é diferente de nenhuma delas. */
const mesmaOrigem = (a, b) =>
  a === b || [a, b].some((o, i) => o === 'overture' && [b, a][i].startsWith('overture:'));

const descrever = (o, metros) => `${o.origem} "${o.nome ?? o.nomes?.[0] ?? '?'}" a ${metros} m`;
/**
 * Para a posição que não foi confirmada: alguma origem diferente da fonte dela apoia o ponto?
 *
 * A fonte é a que está escrita em `posicaoFonte` e toda origem que tenha o mesmíssimo ponto. Quando
 * não há nem uma nem outra, qualquer apoio pode ser a própria fonte: aí só valem dois, de origens
 * diferentes entre si, porque pelo menos um deles não é ela.
 */
export function apoiosDaPosicao(lugar, opcoes, pais) {
  const limite = limiteDoLugar(lugar);
  const doLugar = opcoesDoLugar(
    lugar,
    opcoes.filter((o) => !o.daFonte),
    pais,
  ).map((o) => ({
    ...o,
    metros: distanciaM(lugar, o),
    familia: origemIndependente(o.origem),
  }));
  const escrita = origemDoEndereco(lugar.posicaoFonte);
  const fontes = new Set(escrita ? [origemIndependente(escrita)] : []);
  const daFonte = (o) => [...fontes].some((f) => mesmaOrigem(f, o.familia));
  // Ponto idêntico, ou o mesmo ponto com menos casas: é de onde a posição saiu, ou uma cópia dela
  const referencia = { lat: lugar.lat, lng: lugar.lng, origem: escrita ?? '' };
  for (const o of doLugar) {
    if (o.metros < COPIA_M || (escrita && umaCopiouAOutra(referencia, o, o.metros))) {
      fontes.add(o.familia);
    }
  }

  // De cada origem, o registro mais próximo dentro do limite
  const porOrigem = new Map();
  for (const o of [...doLugar].sort((a, b) => a.metros - b.metros)) {
    const maximo = o.principal ? limite : LIMITE_M;
    if (o.metros <= maximo && !porOrigem.has(o.familia)) porOrigem.set(o.familia, o);
  }
  const apoios = [...porOrigem.values()];
  const deFora = apoios.filter((o) => !daFonte(o));
  // Origem que só conhece este nome longe dali
  const contra = doLugar
    .filter(
      (o) =>
        o.grau === 'igual' &&
        o.metros > limite &&
        !daFonte(o) &&
        !porOrigem.has(o.familia) &&
        !dentroDaCaixa(lugar, o),
    )
    .sort((a, b) => a.metros - b.metros)[0];

  if (contra) {
    return {
      provavel: false,
      motivo: `${contra.origem} põe "${contra.nome}" longe, a ${distanciaPorExtenso(contra.metros)}`,
    };
  }
  if (fontes.size === 0) {
    if (deFora.length >= 2) {
      return {
        provavel: true,
        apoios: deFora,
        motivo: `${deFora.map((o) => descrever(o, o.metros)).join(' e ')}; sem fonte anotada, mas são duas origens`,
      };
    }
    return {
      provavel: false,
      motivo:
        deFora.length === 1
          ? `sem fonte anotada: o único apoio, ${descrever(deFora[0], deFora[0].metros)}, pode ser a própria fonte`
          : 'nenhuma origem tem este nome por perto',
    };
  }
  if (deFora.length > 0) {
    return {
      provavel: true,
      apoios: deFora,
      motivo: `apoiada por ${deFora.map((o) => descrever(o, o.metros)).join(' e ')}`,
    };
  }
  return {
    provavel: false,
    motivo:
      apoios.length > 0
        ? `só a própria fonte da posição a apoia (${[...fontes].join(', ')})`
        : 'nenhuma origem tem este nome por perto',
  };
}

/** Para um lugar contra os outros da mesma região: metros até o mais próximo e quem o cerca. */
const VIZINHOS = 5;
const LONGE_DA_REGIAO_M = 5000;
function regiaoDesmentida(lugar, comPosicao) {
  if (!lugar.regionId) return null;
  const vizinhos = comPosicao
    .filter((l) => l !== lugar && l.regionId)
    .map((l) => ({ regionId: l.regionId, metros: distanciaM(l, lugar) }))
    .sort((a, b) => a.metros - b.metros);
  const daRegiao = vizinhos.filter((v) => v.regionId === lugar.regionId);
  if (daRegiao.length < 3 || vizinhos.length < VIZINHOS) return null;
  const perto = vizinhos.slice(0, VIZINHOS);
  if (perto.some((v) => v.regionId === lugar.regionId)) return null;
  const [{ metros }] = daRegiao;
  if (metros < LONGE_DA_REGIAO_M || metros < 3 * perto[0].metros) return null;
  return (
    `fora da região "${lugar.regionId}": está entre lugares de "${perto[0].regionId}", ` +
    `a ${Math.round(metros / 1000)} km do mais próximo da sua`
  );
}

/** Pares de lugares no mesmo ponto, sem comparar todos com todos. */
function lugaresNoMesmoPonto(comPosicao) {
  const iguais = new Map();
  const ordenados = [...comPosicao].sort((a, b) => a.lat - b.lat);
  const passo = (COPIA_M * 1.5) / 111_000;
  ordenados.forEach((a, i) => {
    for (let j = i + 1; j < ordenados.length && ordenados[j].lat - a.lat <= passo; j++) {
      const b = ordenados[j];
      if (distanciaM(a, b) > COPIA_M) continue;
      iguais.set(a, [...(iguais.get(a) ?? []), b.slug]);
      iguais.set(b, [...(iguais.get(b) ?? []), a.slug]);
    }
  });
  return iguais;
}

/**
 * Situação da posição de cada lugar, com os motivos:
 * - `confirmada`: duas origens independentes com o mesmo nome, perto uma da outra;
 * - `provavel`: pelo menos uma origem diferente da fonte da própria posição a apoia;
 * - `em_duvida`: ninguém além da própria fonte a apoia, ou outra origem aponta para longe;
 * - `reprovada`: há um motivo contra ela (fora do país, ponto repetido, arredondada...).
 *
 * Quem não tem posição recebe a confirmada, se houver.
 *
 * `area` é o retângulo do guia, `contorno` são os anéis do país (`contornoDoPais`) e
 * `areasDasRegioes` vem de `regioes.json`. `julgar` é a cerca do país, da região e da cidade
 * (`cercas.mjs`): o que cair fora dela é negado, tanto a posição como as opções das bases. Região sem
 * `area` e sem cerca é julgada pelos lugares vizinhos.
 */
export function avaliarPosicoes(
  lugares,
  { pais, area, contorno = [], areasDasRegioes = {}, julgar = null },
) {
  const avaliados = lugares.map((lugar) => {
    const temPosicao = Number.isFinite(lugar.lat) && Number.isFinite(lugar.lng);
    const opcoes = (lugar.opcoesDePosicao ?? []).filter((o) => opcaoNaCerca(julgar, lugar, o));
    const origem = temPosicao ? origemDoEndereco(lugar.posicaoFonte) : null;
    if (origem) opcoes.push({ origem, lat: lugar.lat, lng: lugar.lng, daFonte: true });
    const confirmacao = confirmarPosicao(lugar, opcoes, pais);
    const ponto = temPosicao ? lugar : confirmacao.confirmada ? confirmacao : null;
    return {
      ...lugar,
      lat: ponto?.lat ?? null,
      lng: ponto?.lng ?? null,
      opcoes,
      confirmacao,
      preenchida: !temPosicao && confirmacao.confirmada,
    };
  });
  const comPosicao = avaliados.filter((l) => l.lat !== null);
  const ilhas = julgar?.ilhas ?? [];
  const iguais = lugaresNoMesmoPonto(comPosicao);

  return avaliados.map((lugar) => {
    const { slug, lat, lng, confirmacao, preenchida, opcoes } = lugar;
    if (lat === null) {
      const motivo = opcoes.length > 0 ? confirmacao.motivo : 'nenhuma base aberta tem este nome';
      return { slug, situacao: 'em_duvida', motivos: [`sem posição: ${motivo}`] };
    }
    const motivos = [];
    const longe = longeDoContornoM(lugar, contorno, ilhas);
    if (longe !== null && longe > FOLGA_DO_CONTORNO_M) {
      motivos.push(`fora do país: a ${Math.round(longe / 1000)} km dele`);
    } else if (area && !dentroDaArea(lugar, area)) motivos.push('fora da área do guia');
    const daRegiao = areasDasRegioes[lugar.regionId];
    if (daRegiao) {
      if (!dentroDaArea(lugar, daRegiao)) motivos.push(`fora da região "${lugar.regionId}"`);
    } else if (!julgar) {
      const motivo = regiaoDesmentida(lugar, comPosicao);
      if (motivo) motivos.push(motivo);
    }
    const veredito = julgar?.(lugar);
    if (veredito?.situacao === 'fora' && motivos.length === 0) motivos.push(veredito.motivo);
    if (iguais.has(lugar)) motivos.push(`mesmo ponto de: ${iguais.get(lugar).join(', ')}`);
    const arredondado = motivoDeArredondamento(lugar, lugar);
    if (arredondado) motivos.push(arredondado);

    const base = {
      slug,
      lat,
      lng,
      preenchida,
      ...(preenchida && confirmacao.posicaoFonte ? { posicaoFonte: confirmacao.posicaoFonte } : {}),
    };
    if (motivos.length > 0) {
      // Uma posição melhor já achada nas bases, para quem for corrigir
      const melhor = opcoes.find(
        (o) =>
          o.nomeIgual &&
          !soLevaONome(lugar, o) &&
          Number.isFinite(o.lat) &&
          distanciaM(o, lugar) > COPIA_M &&
          !motivoDeArredondamento(lugar, o) &&
          (longe === null || longeDoContornoM(o, contorno, ilhas) <= FOLGA_DO_CONTORNO_M),
      );
      return {
        ...base,
        situacao: 'reprovada',
        motivos,
        ...(melhor
          ? { sugestao: { origem: melhor.origem, lat: melhor.lat, lng: melhor.lng } }
          : {}),
      };
    }
    if (!confirmacao.confirmada) {
      const {
        provavel,
        motivo,
        apoios = [],
      } = confirmacao.outroPonto ? confirmacao : apoiosDaPosicao(lugar, opcoes, pais);
      return {
        ...base,
        situacao: provavel ? 'provavel' : 'em_duvida',
        motivos: [motivo],
        ...(provavel
          ? { apoios: apoios.map(({ origem, nome, metros }) => ({ origem, nome, metros })) }
          : {}),
      };
    }
    return {
      ...base,
      situacao: 'confirmada',
      origens: confirmacao.origens,
      motivos: [`${confirmacao.origens.join(' e ')} concordam, a ${confirmacao.metros} m`],
    };
  });
}

/** Lugar que vai para o guia: nem recusado, nem à espera de pesquisa. */
export const escolhidoParaOGuia = (lugar) => !lugar.foraDoGuia && !lugar.pendente;

/** Abaixo disto, a coleta do país não deve começar. */
export const MINIMO_DE_APOIADAS = 70;

/** Quantos dos lugares escolhidos têm a posição confirmada ou provável, em %. */
export function contarApoiadas(lugares, situacoes) {
  const escolhidos = lugares
    .map((lugar, i) => ({ lugar, situacao: situacoes[i] }))
    .filter(({ lugar }) => escolhidoParaOGuia(lugar));
  const apoiadas = escolhidos.filter(({ situacao }) =>
    ['confirmada', 'provavel'].includes(situacao),
  ).length;
  const porcentagem = escolhidos.length === 0 ? 0 : (100 * apoiadas) / escolhidos.length;
  return {
    escolhidos: escolhidos.length,
    apoiadas,
    porcentagem: Math.floor(porcentagem * 10) / 10,
    passa: porcentagem >= MINIMO_DE_APOIADAS,
  };
}
