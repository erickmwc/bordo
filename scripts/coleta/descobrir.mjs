#!/usr/bin/env node
/**
 * Monta do zero uma lista de lugares do país, juntando Overture Maps, Wikidata, Wikipédia e
 * Wikivoyage. Grava `data/coleta/<CC>/descobertos.json`; não mexe em `candidatos.json`.
 *
 * Uso: pnpm coleta:descobrir <CC> [--area sul,oeste,norte,leste] [--regiao <id>] [--minimo 20]
 *        [--comparar] [--refazer] [--pasta <pasta de ensaio>]
 *
 * País grande é consultado em volta das cidades das cercas (rode `coleta:cercas` antes), uma área por
 * vez. `--regiao` consulta só as cidades de uma região e junta o resultado à lista que já existe.
 *
 * `--minimo` corta por importância (0 a 100). `--comparar` confere a lista com o guia já publicado
 * em `data/countries/<CC>` e grava `comparacao.json`. As respostas das bases ficam no cache por
 * 7 dias; `--refazer` pergunta tudo outra vez. As regras ficam em `descoberta.mjs` e `classes.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  AREA_PARA_DIVIDIR,
  FOLGA_DO_CONTORNO_M,
  caixasDeIlha,
  areaDoGuia,
  contornoDoPais,
  dentroDaArea,
  dentroDeAlguma,
  longeDoContornoM,
  juntarCaixas,
  retanguloDoPais,
  tamanhoEmGraus,
} from './area.mjs';
import { caixasDasIlhas, lerCercas, regiaoDoPonto } from './cercas.mjs';
import {
  RAIZES,
  classificarFicha,
  classificarItem,
  classificarRegistro,
  ehPatrimonioMundial,
} from './classes.mjs';
import {
  ErroDeUso,
  ROOT,
  distanciaM,
  executar,
  gravarJson,
  gravarLista,
  hojeLocal,
  lerArgumentos,
  lerJson,
} from './comum.mjs';
import { anotarCitacoes, compararComGuia, montarLista } from './descoberta.mjs';
import { nomeComum } from './nomes.mjs';
import { opcoesDoOpenStreetMap, registrosDoOpenStreetMap } from './openstreetmap.mjs';
import { lugaresDaOverture } from './overture.mjs';
import { criarPesos } from './posicoes.mjs';
import { lugaresDaWikidata } from './wikidata.mjs';
import { idiomasDoPais, paginasNaArea } from './wikipedia.mjs';
import { enderecoDaPagina, lugaresDaPagina } from './wikivoyage.mjs';

const DIAS_DE_CACHE = 7;
/** Os Wikivoyages com mais guias; o do idioma local entra se existir */
const IDIOMAS_DO_WIKIVOYAGE = ['en', 'pt', 'de', 'fr', 'es', 'it'];
const OUTROS_WIKIVOYAGES = new Set('nl pl ru sv ro el he uk fi tr ja zh cs vi fa hi bn'.split(' '));
const LICENCAS = {
  wikidata: 'CC0-1.0',
  wikipedia: 'CC-BY-SA-4.0',
  wikivoyage: 'CC-BY-SA-4.0',
};

function lerArea(texto) {
  if (!texto) return undefined;
  const [south, west, north, east] = texto.split(',').map(Number);
  return { south, west, north, east };
}

/** Área pedida na linha de comando; depois, a que já está nos arquivos do guia. */
function areaInformada(pasta, opcao) {
  if (opcao) return lerArea(opcao);
  for (const nome of ['candidatos.json', 'regioes.json', 'descobertos.json']) {
    const arquivo = path.join(pasta, nome);
    const area = fs.existsSync(arquivo) ? lerJson(arquivo).area : undefined;
    if (area) return area;
  }
  return undefined;
}

/** Guarda a resposta de cada base: rodar de novo não repete os pedidos. */
async function comCache({ cache, nome, chave, refazer }, buscar) {
  const arquivo = path.join(cache, `_${nome}.json`);
  if (!refazer && fs.existsSync(arquivo)) {
    const guardado = lerJson(arquivo);
    const dias = (Date.now() - Date.parse(guardado.em)) / 86_400_000;
    if (guardado.chave === chave && dias < DIAS_DE_CACHE) return guardado.dados;
  }
  const dados = await buscar();
  gravarJson(arquivo, { em: new Date().toISOString(), chave, dados });
  return dados;
}

const enderecoDoArtigo = (idioma, titulo) =>
  `https://${idioma}.wikipedia.org/wiki/${encodeURIComponent(titulo.replaceAll(' ', '_'))}`;

const doItem = (item) => ({
  origem: 'wikidata',
  id: item.id,
  url: `https://www.wikidata.org/wiki/${item.id}`,
  licenca: LICENCAS.wikidata,
  wikidata: item.id,
  nomes: [
    ...new Set([
      ...Object.values(item.nomes ?? {}),
      ...(item.outrosNomes ?? []),
      ...(item.artigos ?? []).map((a) => a.titulo.replace(/\s*\(.*\)$/, '')),
    ]),
  ],
  nomesPorIdioma: item.nomes ?? {},
  artigos: item.artigos ?? [],
  lat: item.lat ?? null,
  lng: item.lng ?? null,
  sites: item.sites ?? [],
  sinais: {
    idiomas: item.idiomas ?? 0,
    guias: item.wikivoyage ?? 0,
    patrimonio: (item.patrimonio ?? []).length > 0,
    patrimonioMundial: ehPatrimonioMundial(item),
  },
});

const doArtigo = ({ idioma, titulo, posicao, wikidata }) => ({
  origem: `wikipedia:${idioma}`,
  id: titulo,
  url: enderecoDoArtigo(idioma, titulo),
  licenca: LICENCAS.wikipedia,
  wikidata: wikidata ?? null,
  nomes: [titulo.replace(/\s*\(.*\)$/, '')],
  artigos: [{ projeto: 'wikipedia', idioma, titulo, url: enderecoDoArtigo(idioma, titulo) }],
  lat: Number(posicao.lat.toFixed(6)),
  lng: Number(posicao.lng.toFixed(6)),
  sites: [],
  sinais: { idiomas: 1 },
});

const daFicha = (ficha, pagina) => ({
  origem: `wikivoyage:${ficha.idioma}`,
  id: ficha.pagina,
  url: ficha.url,
  licenca: LICENCAS.wikivoyage,
  wikidata: ficha.wikidata,
  nomes: ficha.nomes,
  lat: ficha.lat,
  lng: ficha.lng,
  perto: pagina.posicao,
  sites: ficha.sites,
  sinais: {},
});

const daOverture = (registro) => ({
  origem: `overture:${registro.fonte}`,
  id: registro.id,
  url: null,
  licenca: registro.licenca,
  wikidata: null,
  nomes: registro.nomes,
  lat: registro.lat,
  lng: registro.lng,
  pais: registro.pais,
  sites: registro.sites,
  sinais: { confianca: registro.confianca ?? 0 },
});

/** Em volta de cada cidade, em graus (perto de 35 km): pega os passeios de um dia */
const MARGEM_DA_CIDADE = 0.35;

/** Caixas das cidades cercadas e das ajustadas à mão, de todas as regiões ou de uma. */
function caixasDasCidades(pais, regiao) {
  const cercas = lerCercas(pais);
  if (!cercas) return [];
  const daRegiao = Object.entries(cercas.regioes).filter(([id]) => !regiao || id === regiao);
  return [
    ...daRegiao.flatMap(([, r]) => Object.values(r.cidades).flatMap((c) => c.caixas)),
    ...Object.entries(cercas.ajustes ?? {})
      .filter(([chave]) => !regiao || chave.startsWith(`${regiao}|`))
      .map(([, caixa]) => caixa),
  ];
}

/** Os retângulos a consultar: o pedido, o país pequeno inteiro ou em volta das cidades. */
export function areasDaBusca({ pais, informada, regiao, caixas }) {
  if (regiao) {
    if (caixas.length === 0) {
      throw new ErroDeUso(
        `Não há cidades cercadas na região "${regiao}". Confira regioes.json e rode coleta:cercas`,
      );
    }
    return juntarCaixas(caixas, MARGEM_DA_CIDADE);
  }
  if (informada) return [areaDoGuia(pais, informada)];
  const inteiro = retanguloDoPais(pais);
  if (inteiro && tamanhoEmGraus(inteiro) <= AREA_PARA_DIVIDIR) return [areaDoGuia(pais)];
  if (caixas.length > 0) return juntarCaixas(caixas, MARGEM_DA_CIDADE);
  return [areaDoGuia(pais)];
}

/** Sem posição não dá para saber: `false`. */
function foraDoPais(ponto, { pais, areas, contorno, ilhas = [], paises = [] }) {
  if (!Number.isFinite(ponto.lat)) return false;
  const longe = longeDoContornoM(ponto, contorno, ilhas);
  return (
    !dentroDeAlguma(ponto, areas) ||
    (longe !== null && longe > FOLGA_DO_CONTORNO_M) ||
    (paises.length > 0 && !paises.includes(pais.slice(0, 2)))
  );
}

/** Consulta as quatro bases. A que falhar entra em `falhas` e não derruba as outras. */
async function consultarBases({ pais, area, contorno, ilhas, cache, refazer }) {
  const falhas = new Map();
  const idiomas = idiomasDoPais(pais);
  const tentar = async (nome, buscar, vazio, extra) => {
    const chave = JSON.stringify([area, idiomas, extra]);
    const inicio = Date.now();
    console.log(`${nome}: consultando...`);
    try {
      const dados = await comCache({ cache, nome, chave, refazer }, buscar);
      const segundos = Math.round((Date.now() - inicio) / 1000);
      console.log(`${nome}: ${dados.length} registro(s) na área (${segundos} s)`);
      return dados;
    } catch (erro) {
      falhas.set(nome, erro.message);
      console.log(`${nome}: NÃO CONSULTADA (${erro.message})`);
      return vazio;
    }
  };

  const overture = await tentar(
    'overture-lugares',
    async () => (await lugaresDaOverture(area, cache)).lugares,
    [],
  );

  const artigos = [];
  for (const idioma of idiomas) {
    artigos.push(...(await tentar(`wikipedia-${idioma}`, () => paginasNaArea(idioma, area), [])));
  }
  const paginas = [];
  const doGuia = [...IDIOMAS_DO_WIKIVOYAGE, ...idiomas.filter((i) => OUTROS_WIKIVOYAGES.has(i))];
  for (const idioma of doGuia) {
    const lidas = await tentar(
      `wikivoyage-${idioma}`,
      () => paginasNaArea(idioma, area, { projeto: 'wikivoyage', comTexto: true }),
      [],
    );
    paginas.push(...lidas);
  }
  const fichas = paginas.flatMap((pagina) =>
    lugaresDaPagina(pagina).map((ficha) => ({ ficha, pagina })),
  );

  const extras = [
    ...new Set(
      [...artigos.map((a) => a.wikidata), ...fichas.map(({ ficha }) => ficha.wikidata)].filter(
        Boolean,
      ),
    ),
  ];
  const itens = await tentar(
    'wikidata',
    () =>
      lugaresDaWikidata({
        area,
        idiomas,
        raizes: RAIZES,
        extras,
        noPais: (ponto) => !foraDoPais(ponto, { pais, areas: [area], contorno, ilhas }),
        interessa: (item) =>
          [null, 'fechado ou extinto'].includes(classificarItem(item).descarte) &&
          !foraDoPais(item, { pais, areas: [area], contorno, ilhas, paises: item.paises }),
      }),
    [],
    RAIZES,
  );
  return { overture, artigos, paginas, fichas, itens, idiomas, falhas };
}

/** Uma área por vez; o que aparece em duas entra uma vez só. */
async function consultarAreas({ pais, areas, contorno, ilhas, cache, refazer }) {
  const juntos = {
    overture: new Map(),
    artigos: new Map(),
    fichas: new Map(),
    itens: new Map(),
    paginas: new Map(),
  };
  const falhas = new Map();
  let idiomas;
  for (const [i, area] of areas.entries()) {
    const [s, o, n, l] = [area.south, area.west, area.north, area.east].map((v) => v.toFixed(2));
    console.log(`\n--- área ${i + 1} de ${areas.length}: ${s},${o},${n},${l}`);
    const pasta = areas.length > 1 ? path.join(cache, `area-${i}`) : cache;
    const bases = await consultarBases({ pais, area, contorno, ilhas, cache: pasta, refazer });
    ({ idiomas } = bases);
    for (const r of bases.overture) juntos.overture.set(r.id, r);
    for (const a of bases.artigos) juntos.artigos.set(`${a.idioma} ${a.titulo}`, a);
    for (const p of bases.paginas) juntos.paginas.set(`${p.idioma} ${p.titulo}`, p);
    for (const f of bases.fichas) {
      juntos.fichas.set(`${f.pagina.idioma} ${f.pagina.titulo} ${f.ficha.nomes?.[0]}`, f);
    }
    for (const item of bases.itens) juntos.itens.set(item.id, item);
    for (const [nome, motivo] of bases.falhas) falhas.set(nome, motivo);
  }
  return {
    ...Object.fromEntries(Object.entries(juntos).map(([k, mapa]) => [k, [...mapa.values()]])),
    idiomas,
    falhas,
  };
}

/** Os registros do OpenStreetMap das áreas, sem repetir. */
async function mapaDasAreas(areas, cache) {
  const registros = new Map();
  for (const [i, area] of areas.entries()) {
    console.log(`openstreetmap: consultando a área ${i + 1} de ${areas.length}...`);
    const pasta = areas.length > 1 ? path.join(cache, `area-${i}`) : cache;
    for (const r of (await registrosDoOpenStreetMap(area, pasta)).registros) {
      registros.set(r.id ?? r, r);
    }
  }
  return [...registros.values()];
}

/**
 * A busca de uma região pega o que há em volta dela. O que cai em outra região vai para ela, com
 * `achadoEm`: assim o que apareceu na busca da capital serve para as outras. O que não cai em nenhuma
 * fica onde foi achado.
 */
export function repartirPorRegiao(lugares, regiao, cercas) {
  for (const l of lugares) {
    l.regionId = (cercas && regiaoDoPonto(cercas, l, regiao)) ?? regiao;
    if (l.regionId !== regiao) l.achadoEm = regiao;
  }
  return lugares;
}

/**
 * Junta a busca de uma região à lista que já existe, sem repetir lugar nem `slug`. Sai só o que a
 * busca anterior da mesma região tinha achado; o que outra busca achou nela continua.
 */
export function juntarListas(anteriores, novos, regiao) {
  const achadoPor = (l) => l.achadoEm ?? l.regionId;
  const novosPorSlug = new Map(novos.map((l) => [l.slug, l]));
  const outros = anteriores.filter((l) => {
    if (achadoPor(l) === regiao) return false;
    // A busca da própria região vale mais que a de passagem, feita a partir de outra
    const novo = novosPorSlug.get(l.slug);
    return !(l.achadoEm && novo && !novo.achadoEm && distanciaM(l, novo) <= 300);
  });
  const porSlug = new Map(outros.map((l) => [l.slug, l]));
  const juntos = [...outros];
  for (const lugar of novos) {
    const igual = porSlug.get(lugar.slug);
    if (igual && distanciaM(igual, lugar) <= 300) continue;
    let slug = lugar.slug;
    for (let n = 2; porSlug.has(slug); n++) slug = `${lugar.slug}-${n}`;
    const novo = { ...lugar, slug };
    porSlug.set(slug, novo);
    juntos.push(novo);
  }
  return juntos.sort(
    (a, b) => b.importancia.nota - a.importancia.nota || a.name.localeCompare(b.name),
  );
}

/** A região da cidade cercada mais próxima, para quem não caiu em nenhuma `area` de regioes.json. */
function regiaoMaisPerto(lugares, pais) {
  const cercas = lerCercas(pais);
  if (!cercas) return;
  const cidades = Object.entries(cercas.regioes).flatMap(([regionId, r]) =>
    Object.values(r.cidades).flatMap((c) =>
      c.caixas.map(([s, o, n, l]) => ({ regionId, lat: (s + n) / 2, lng: (o + l) / 2 })),
    ),
  );
  if (cidades.length === 0) return;
  for (const lugar of lugares) {
    if (lugar.regionId) continue;
    let menor = Infinity;
    for (const cidade of cidades) {
      const metros = distanciaM(lugar, cidade);
      if (metros < menor) [menor, lugar.regionId] = [metros, cidade.regionId];
    }
  }
}

/** Do que veio das bases aos registros que valem; o resto sai com o motivo. */
function prepararRegistros(
  { overture, artigos, paginas, fichas, itens },
  { pais, areas, contorno, ilhas },
) {
  const itemPorId = new Map(itens.map((i) => [i.id, i]));
  const classePorItem = new Map(itens.map((i) => [i.id, classificarItem(i)]));
  const registros = [];
  const descartados = [];
  const guardar = (registro, { classe, descarte }, paises = []) => {
    let motivo = descarte;
    // O de outro país nem teve o nome pedido: este motivo vem antes de "sem nome"
    const onde = { pais, areas, contorno, ilhas, paises };
    if (!motivo && foraDoPais(registro, onde)) motivo = 'fora do país';
    if (!motivo && registro.nomes.length === 0) motivo = 'sem nome';
    if (motivo) descartados.push({ motivo, registros: [{ ...registro, classe }] });
    else registros.push({ ...registro, classe });
  };

  for (const item of itens) {
    guardar(doItem(item), classePorItem.get(item.id), item.paises);
  }
  for (const artigo of artigos) {
    const doItemDele = classePorItem.get(artigo.wikidata) ?? { classe: null, descarte: null };
    guardar(doArtigo(artigo), doItemDele, itemPorId.get(artigo.wikidata)?.paises);
  }
  for (const { ficha, pagina } of fichas) {
    guardar(daFicha(ficha, pagina), classificarFicha(ficha));
  }
  const daBase = overture.map((registro) => ({
    registro: daOverture(registro),
    classe: classificarRegistro(registro),
  }));
  anotarCitacoes(
    daBase.map(({ registro }) => registro),
    paginas.map((p) => ({
      ...p,
      url: enderecoDaPagina(p),
      licenca: LICENCAS.wikivoyage,
    })),
  );
  for (const { registro, classe } of daBase) {
    guardar(registro, classe, registro.pais ? [registro.pais] : []);
  }
  return { registros, descartados };
}

function lerPublicados(pais) {
  const pasta = path.join(ROOT, 'data/countries', pais);
  const regioes = path.join(pasta, 'regions');
  const arquivos = [
    path.join(pasta, 'full.json'),
    ...(fs.existsSync(regioes)
      ? fs.readdirSync(regioes).map((nome) => path.join(regioes, nome))
      : []),
  ].filter((arquivo) => arquivo.endsWith('.json') && fs.existsSync(arquivo));
  const porSlug = new Map(
    arquivos.flatMap((arquivo) => (lerJson(arquivo).places ?? []).map((l) => [l.slug, l])),
  );
  if (porSlug.size === 0) throw new ErroDeUso(`Não há guia publicado de "${pais}" para comparar`);
  return [...porSlug.values()];
}

const contar = (lista, chave) => {
  const totais = {};
  for (const dado of lista) totais[chave(dado)] = (totais[chave(dado)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(totais).sort((a, b) => b[1] - a[1]));
};

function porRegiao(lugares, pasta) {
  const arquivo = path.join(pasta, 'regioes.json');
  const regioes = fs.existsSync(arquivo) ? (lerJson(arquivo).regioes ?? []) : [];
  for (const lugar of lugares) {
    lugar.regionId =
      regioes.find((r) => r.area && dentroDaArea(lugar, r.area))?.regionId ?? lugar.regionId;
  }
}

async function main(argv) {
  const { pais, pasta, cache, opcoes } = lerArgumentos(argv, {
    area: { type: 'string' },
    regiao: { type: 'string' },
    minimo: { type: 'string', default: '0' },
    comparar: { type: 'boolean', default: false },
    refazer: { type: 'boolean', default: false },
  });
  const minimo = Number(opcoes.minimo);
  if (!Number.isFinite(minimo)) throw new ErroDeUso('"--minimo" precisa ser um número de 0 a 100');
  const publicados = opcoes.comparar ? lerPublicados(pais) : null;
  const informada = areaInformada(pasta, opcoes.area);
  const { regiao } = opcoes;
  const caixas = caixasDasCidades(pais, regiao);
  const areas = areasDaBusca({ pais, informada, regiao, caixas });
  const contorno = contornoDoPais(pais);
  // Ilha pequena não está no contorno: vale o que está na caixa de uma cidade cercada nela
  const ilhas = caixasDeIlha(caixasDasIlhas(lerCercas(pais) ?? {}), contorno);
  console.log(`${areas.length} área(s) para consultar`);

  const bases = await consultarAreas({
    pais,
    areas,
    contorno,
    ilhas,
    cache,
    refazer: opcoes.refazer,
  });
  const { registros, descartados } = prepararRegistros(bases, { pais, areas, contorno, ilhas });
  console.log(`\nJuntando ${registros.length} registro(s) em lugares...`);
  const peso = criarPesos(registros.map((r) => r.nomes.map(nomeComum)));
  const lista = montarLista(registros, { pais, idiomas: bases.idiomas, peso, minimo });
  const fora = [...descartados, ...lista.descartados];
  porRegiao(lista.lugares, pasta);
  if (regiao) repartirPorRegiao(lista.lugares, regiao, lerCercas(pais));
  else regiaoMaisPerto(lista.lugares, pais);
  // O OpenStreetMap só ajuda a conferir a posição: não põe lugar na lista
  try {
    const doMapa = await mapaDasAreas(areas, cache);
    const opcoesDoMapa = opcoesDoOpenStreetMap(lista.lugares, doMapa, { pais });
    for (const l of lista.lugares) l.opcoesDePosicao.push(...opcoesDoMapa.get(l.slug));
    console.log(`openstreetmap: ${doMapa.length} registro(s) com nome na área`);
  } catch (erro) {
    bases.falhas.set('openstreetmap', erro.message);
    console.log(`openstreetmap: NÃO CONSULTADO (${erro.message})`);
  }

  const falhas = Object.fromEntries(bases.falhas);
  const arquivoDaLista = path.join(pasta, 'descobertos.json');
  if (regiao && fs.existsSync(arquivoDaLista)) {
    lista.lugares = juntarListas(lerJson(arquivoDaLista).lugares ?? [], lista.lugares, regiao);
  }
  gravarLista(arquivoDaLista, {
    pais,
    criadoEm: hojeLocal(),
    ...(informada ? { area: informada } : {}),
    licencas:
      'Overture Maps: licença em cada fonte. Wikidata: CC0. Wikipédia e Wikivoyage: CC BY-SA 4.0. ' +
      'OpenStreetMap (só em opcoesDePosicao): © colaboradores do OpenStreetMap, ODbL 1.0.',
    basesNaoConsultadas: falhas,
    resumo: {
      lugares: lista.lugares.length,
      porTipo: contar(lista.lugares, (l) => l.tipo),
      registrosDescartados: contar(fora, (d) => d.motivo),
    },
    fechados: fora
      .filter((d) => d.motivo === 'fechado ou extinto')
      .map(({ registros: [r] }) => ({ nome: r.nomes[0] ?? r.id, origem: r.origem, id: r.id })),
    // O Wikivoyage cita sem dar a posição: vale procurar à mão
    semPosicao: fora
      .filter((d) => d.motivo === 'sem posição em nenhuma base')
      .map(({ registros: [r] }) => ({ nome: r.nomes[0], tipo: r.classe?.tipo, url: r.url })),
    lugares: lista.lugares,
  });

  console.log(`\n${lista.lugares.length} lugar(es) na lista:`);
  for (const [tipo, n] of Object.entries(contar(lista.lugares, (l) => l.tipo))) {
    console.log(`  ${tipo}: ${n}`);
  }
  console.log('\nRegistros descartados:');
  for (const [motivo, n] of Object.entries(contar(fora, (d) => d.motivo))) {
    console.log(`  ${motivo}: ${n}`);
  }

  if (publicados) {
    const { encontrados, soOArredor, faltam } = compararComGuia(publicados, lista.lugares, fora, {
      peso,
    });
    gravarJson(path.join(pasta, 'comparacao.json'), {
      pais,
      criadoEm: hojeLocal(),
      publicados: publicados.length,
      encontrados: encontrados.length,
      soOArredor: soOArredor.length,
      porCategoria: Object.fromEntries(
        Object.entries(contar(publicados, (p) => p.category)).map(([categoria, total]) => [
          categoria,
          `${encontrados.filter((e) => e.category === categoria).length} de ${total}`,
        ]),
      ),
      motivosDosQueFaltam: contar(faltam, (f) => f.motivo),
      faltam,
      lugaresSoOArredor: soOArredor,
      lugaresEncontrados: encontrados,
    });
    console.log(
      `\nComparação: a lista encontra ${encontrados.length} dos ${publicados.length} lugares publicados.`,
    );
    console.log(`  de outros ${soOArredor.length}, só tem a cidade ou a área em volta`);
    for (const [motivo, n] of Object.entries(contar(faltam, (f) => f.motivo))) {
      console.log(`  faltam ${n}: ${motivo}`);
    }
  }
  if (bases.falhas.size > 0) {
    console.log(`\nLISTA INCOMPLETA. Sem resposta de: ${[...bases.falhas.keys()].join(', ')}`);
    return 1;
  }
  return 0;
}

executar(import.meta.url, main, { internet: true });
