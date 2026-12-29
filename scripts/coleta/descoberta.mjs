/**
 * Regras da descoberta: juntam os registros das bases abertas numa lista de lugares, sem ler nem
 * gravar nada. Quem consulta as bases e grava o resultado é `descobrir.mjs`.
 *
 * Um registro é `{ origem, id, url, licenca, nomes, lat, lng, classe, sites, sinais }`, com
 * `wikidata` quando a base diz qual é o item e `perto` (a cidade da página) quando falta a posição.
 */
import { PARECE_COMERCIO, classePeloNome, ehSoGeografia } from './classes.mjs';
import { distanciaM, latinizar } from './comum.mjs';
import {
  confirmarPosicao,
  motivoDeArredondamento,
  palavrasDoNome,
  semelhanca,
} from './posicoes.mjs';

/** Palavras que dizem o tipo do lugar, em vários idiomas: "Praia de X" é "X Beach". */
const GENERICAS = new Map(
  [
    'praia playa plage spiaggia strand beach',
    'igreja iglesia eglise chiesa kirche church',
    'capela capilla chapelle cappella kapelle chapel',
    'catedral cathedrale cattedrale kathedrale cathedral',
    'mosteiro monasterio monastere monastero kloster monastery',
    'museu museo musee museum',
    'forte fuerte fort fortaleza fortezza forteresse fortress festung',
    'castelo castillo castello chateau schloss burg castle',
    'palacio palazzo palais palast palace',
    'ilha isla ile isola insel island',
    'ilheu ilhota islote ilot islet',
    'monte mont monti mount berg mountain',
    'pico pic peak gipfel',
    'farol faro phare leuchtturm lighthouse',
    'mercado mercato marche markt market',
    'praca plaza piazza platz square',
    'ponta punta pointe point',
    'cabo cap capo cape kap',
    'baia bahia baie bucht bay',
    'gruta caverna cueva grotte grotta hohle cave',
    'parque parc parco park',
    'jardim jardin giardino garten garden',
    'natural naturel naturale',
    'nacional national nazionale',
    'ponte puente pont brucke bridge',
    'torre turm tower',
    'vale valle vallee tal valley',
    'cachoeira cascata cascada cascade wasserfall waterfall',
    'vulcao volcan volcano vulcano vulkan',
    'lago lac see lake',
    'cidade ciudad ville citta stadt city vila aldeia village',
    'teatro theatre theater',
    'biblioteca bibliotheque bibliothek library',
    'templo temple tempio tempel',
    'templos temples templi',
    'centro centre center zentrum',
    'historico historique storico historic',
    'antigo antiguo ancien antico old',
    'deserto desierto desert wuste',
    'santo santa sao san saint sainte st sankt',
  ].flatMap((linha) => {
    const palavras = linha.split(' ');
    return palavras.map((p) => [p, palavras[0]]);
  }),
);
const NOSSA_SENHORA =
  /\b(?:nossa senhora|nuestra senora|our lady|notre[ -]dame|nostra signora|n\.? ?s(?:ra|enhora)?\.?(?= d[aeo]s? ))\b/g;

/** Nome com as palavras de tipo sempre no mesmo idioma, só para comparar. */
export function nomeComum(nome) {
  return latinizar(nome.replace(/\([^)]*\)/g, ' '))
    .replace(NOSSA_SENHORA, 'nossasenhora')
    .replace(/[\p{L}\p{N}]+/gu, (p) => GENERICAS.get(p) ?? p);
}
const TIPOS_COMUNS = new Set(GENERICAS.values());
const soTipo = (nome) => [...palavrasDoNome(nome)].every((p) => TIPOS_COMUNS.has(p));

const RAIO_M = { igual: 1000, parecido: 500, contido: 300, grande: 3000, soTipo: 100 };
const PARECIDO = 0.7;
const CONFIANCA_MINIMA = 0.5;
/** Citação sem posição: vale para um lugar de mesmo nome a esta distância da cidade da página */
const RAIO_DA_PAGINA_M = 20_000;

/** O nome mais curto inteiro dentro do outro, com pelo menos duas palavras que não são só o tipo. */
function contido(a, b) {
  const [menor, maior] = [palavrasDoNome(a), palavrasDoNome(b)].sort((x, y) => x.size - y.size);
  const proprias = [...menor].filter((p) => !TIPOS_COMUNS.has(p));
  return proprias.length >= 2 && [...menor].every((p) => maior.has(p));
}

/** Semelhança dos nomes (0 a 1) e até que distância ela basta para ser o mesmo lugar. */
export function compararNomes(nomesA, nomesB, { grande = false, peso } = {}) {
  let melhor = { semelhanca: 0, raio: 0 };
  for (const a of nomesA) {
    for (const b of nomesB) {
      const nota = semelhanca(a, b, { peso });
      let raio = 0;
      if (nota > 0.999) raio = soTipo(a) ? RAIO_M.soTipo : grande ? RAIO_M.grande : RAIO_M.igual;
      else if (nota >= PARECIDO) raio = grande ? RAIO_M.grande / 2 : RAIO_M.parecido;
      else if (contido(a, b)) raio = RAIO_M.contido;
      if (raio > melhor.raio || (raio === melhor.raio && nota > melhor.semelhanca)) {
        melhor = { semelhanca: nota, raio };
      }
    }
  }
  return melhor;
}

const SEM_TIPO_CERTO = new Set([null, 'outro', 'atração', 'lugar histórico']);

/** Restaurante "Praia X" não é a praia; a vila "Monte X" não é o monte. */
function tiposCombinam(a, b) {
  if (Boolean(a?.comida) !== Boolean(b?.comida)) return a?.tipo === null || b?.tipo === null;
  if (!a || !b || SEM_TIPO_CERTO.has(a.tipo) || SEM_TIPO_CERTO.has(b.tipo)) return true;
  for (const so of ['village', 'church', 'museum']) {
    if ((a.categoria === so) !== (b.categoria === so)) return false;
  }
  return true;
}

/** Quadriculado de cerca de 5 km, para comparar só com quem está por perto. */
const CELULA = 0.05;
function criarGrade(vizinhas = 1) {
  const celulas = new Map();
  const casa = (v) => Math.floor(v / CELULA);
  return {
    guardar(ponto, dado) {
      const chave = `${casa(ponto.lat)} ${casa(ponto.lng)}`;
      celulas.set(chave, (celulas.get(chave) ?? new Set()).add(dado));
    },
    perto({ lat, lng }) {
      const lado = Math.ceil(vizinhas / Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
      const achados = new Set();
      for (let y = -vizinhas; y <= vizinhas; y++) {
        for (let x = -lado; x <= lado; x++) {
          for (const d of celulas.get(`${casa(lat) + y} ${casa(lng) + x}`) ?? []) achados.add(d);
        }
      }
      return achados;
    },
  };
}

/** O tipo certo vale mais que "outro", que vale mais que nenhum. */
const forca = (c) => {
  if (!c || (c.tipo === null && !c.reservado)) return 0;
  if (c.reservado) return 1;
  if (c.tipo === 'outro') return 2;
  return c.fraco ? 3 : 4;
};
const maisForte = (registros) =>
  registros.reduce((melhor, r) => (forca(r.classe) > forca(melhor) ? r.classe : melhor), null);

/**
 * Tipo final do lugar. A Overture erra muito o tipo (há palácio marcado como praia): antes dela
 * valem as outras bases e o próprio nome.
 */
function decidirClasse(registros, comuns) {
  const deFora = maisForte(registros.filter((r) => familia(r) !== 'overture'));
  // Ficha do Wikivoyage só diz "ver" ou "fazer"
  const vago = ['atração', 'passeio ou atividade'].includes(deFora?.tipo);
  if (forca(deFora) > 2 && !vago) return deFora;
  const daOverture = maisForte(registros.filter((r) => familia(r) === 'overture'));
  if ((deFora ?? daOverture)?.comida) return deFora ?? daOverture;
  const peloNome = comuns.map(classePeloNome).find(Boolean);
  // O nome diz o que é, mas não prova que vale a visita: o "fraco" da base continua
  if (peloNome) {
    const fraco = [deFora, daOverture].filter(Boolean).every((c) => c.fraco);
    const { reservado } = deFora ?? {};
    return { ...peloNome, ...(fraco ? { fraco } : {}), ...(reservado ? { reservado } : {}) };
  }
  if (forca(deFora) > 2) return deFora;
  if (forca(deFora) === 2 && daOverture?.tipo === 'lugar histórico') return deFora;
  return forca(daOverture) > forca(deFora) && !deFora?.reservado ? daOverture : deFora;
}

const ORDEM = ['wikidata', 'wikipedia', 'wikivoyage', 'overture'];
const familia = (registro) => registro.origem.split(':')[0];

/** Junta os registros do mesmo lugar: pelo item da Wikidata ou por nome e distância. */
export function juntarRepetidos(registros, { peso } = {}) {
  const temLugar = (r) => Number.isFinite(r.lat);
  const ordenados = [...registros].sort(
    (a, b) =>
      Number(temLugar(b)) - Number(temLugar(a)) ||
      ORDEM.indexOf(familia(a)) - ORDEM.indexOf(familia(b)) ||
      (b.sinais.idiomas ?? 0) - (a.sinais.idiomas ?? 0) ||
      (b.sinais.confianca ?? 0) - (a.sinais.confianca ?? 0),
  );
  const grupos = [];
  const porItem = new Map();
  const grade = criarGrade();
  for (const registro of ordenados) {
    const comuns = registro.nomes.map(nomeComum);
    const temPosicao = temLugar(registro);
    let grupo = registro.wikidata ? porItem.get(registro.wikidata) : undefined;
    let nota = 1;
    if (!grupo && temPosicao) {
      let melhor = null;
      for (const candidato of grade.perto(registro)) {
        if (!tiposCombinam(candidato.classe, registro.classe)) continue;
        // Dois itens da Wikidata só são o mesmo lugar com o mesmo nome
        const grande = Boolean(candidato.classe?.grande && (registro.classe?.grande ?? true));
        const { semelhanca: s, raio } = compararNomes(candidato.comuns, comuns, { grande, peso });
        const metros = distanciaM(candidato, registro);
        if (metros > raio || (familia(registro) === 'wikidata' && s <= 0.999)) continue;
        if (!melhor || s > melhor.s || (s === melhor.s && metros < melhor.metros)) {
          melhor = { candidato, s, metros };
        }
      }
      grupo = melhor?.candidato;
      nota = melhor?.s ?? 1;
    }
    if (!grupo && !temPosicao && registro.perto && !comuns.every(soTipo)) {
      grupo = grupos.find(
        (g) =>
          temLugar(g) &&
          tiposCombinam(g.classe, registro.classe) &&
          distanciaM(g, registro.perto) <= RAIO_DA_PAGINA_M &&
          compararNomes(g.comuns, comuns, { peso }).semelhanca > 0.999,
      );
    }
    if (!grupo) {
      grupo = { registros: [], comuns: [], classe: null, lat: registro.lat, lng: registro.lng };
      grupos.push(grupo);
      if (temPosicao) grade.guardar(registro, grupo);
    } else if (!Number.isFinite(grupo.lat) && temPosicao) {
      grupo.lat = registro.lat;
      grupo.lng = registro.lng;
      grade.guardar(registro, grupo);
    }
    grupo.registros.push({ ...registro, semelhanca: nota });
    grupo.comuns = [...new Set([...grupo.comuns, ...comuns])];
    if (forca(registro.classe) > forca(grupo.classe)) grupo.classe = registro.classe;
    if (registro.wikidata && !porItem.has(registro.wikidata)) porItem.set(registro.wikidata, grupo);
  }
  return grupos;
}

/**
 * Anota nos registros sem outra prova as páginas do Wikivoyage, de cidades próximas, que escrevem o
 * nome deles. Só nomes com duas palavras próprias: "Praia Grande" apareceria em qualquer texto.
 */
export function anotarCitacoes(registros, paginas) {
  const grade = criarGrade(Math.ceil(RAIO_DA_PAGINA_M / 5000));
  for (const pagina of paginas) {
    const texto = ` ${latinizar(pagina.texto ?? '').replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
    grade.guardar(pagina.posicao, { ...pagina, texto });
  }
  for (const registro of registros) {
    if (!Number.isFinite(registro.lat)) continue;
    const nomes = registro.nomes
      .filter(
        (n) => [...palavrasDoNome(nomeComum(n))].filter((p) => !TIPOS_COMUNS.has(p)).length > 1,
      )
      .map(
        (n) =>
          ` ${latinizar(n)
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim()} `,
      );
    if (nomes.length === 0) continue;
    const citacoes = [];
    for (const pagina of grade.perto(registro)) {
      if (distanciaM(pagina.posicao, registro) > RAIO_DA_PAGINA_M) continue;
      if (nomes.some((n) => pagina.texto.includes(n))) {
        const { idioma, titulo, url, licenca } = pagina;
        citacoes.push({ origem: `wikivoyage:${idioma}`, id: titulo, url, licenca });
      }
    }
    if (citacoes.length > 0) registro.citacoes = citacoes;
  }
}

/** Nota de 0 a 100: o quanto as bases abertas falam do lugar. Não diz se a visita vale a pena. */
export function calcularImportancia(registros) {
  const citacoes = registros.flatMap((r) => r.citacoes ?? []);
  const maior = (chave) => Math.max(0, ...registros.map((r) => r.sinais[chave] ?? 0));
  const algum = (chave) => registros.some((r) => r.sinais[chave]);
  const guias = new Set(
    [...registros.filter((r) => familia(r) === 'wikivoyage'), ...citacoes].map((r) => r.origem),
  ).size;
  const sinais = {
    idiomasNaWikipedia: maior('idiomas'),
    guiasDoWikivoyage: Math.max(guias, maior('guias')),
    basesIndependentes: new Set(
      [...registros, ...citacoes].map((r) =>
        familia(r) === 'wikidata' ? 'wikipedia' : familia(r),
      ),
    ).size,
    patrimonioMundial: algum('patrimonioMundial'),
    patrimonio: algum('patrimonio'),
    siteProprio: registros.some((r) => r.sites.length > 0),
    confiancaOverture: maior('confianca'),
  };
  const nota =
    30 * Math.min(1, Math.log2(1 + sinais.idiomasNaWikipedia) / 5) +
    (sinais.guiasDoWikivoyage > 0 ? 20 : 0) +
    (sinais.guiasDoWikivoyage > 1 ? 5 : 0) +
    (sinais.basesIndependentes > 1 ? 15 : 0) +
    (sinais.basesIndependentes > 2 ? 10 : 0) +
    (sinais.patrimonioMundial ? 15 : sinais.patrimonio ? 5 : 0) +
    (sinais.siteProprio ? 5 : 0) +
    5 * sinais.confiancaOverture;
  return { nota: Math.min(100, Math.round(nota)), ...sinais };
}

/** Motivo para deixar um grupo fora da lista, ou `null`. */
function motivoParaDescartar({ registros, classe, comuns }, importancia) {
  if (!registros.some((r) => Number.isFinite(r.lat))) return 'sem posição em nenhuma base';
  const citado = importancia.idiomasNaWikipedia > 0 || importancia.guiasDoWikivoyage > 0;
  if (classe?.comida) return citado ? null : 'comércio comum';
  if (importancia.guiasDoWikivoyage > 0) return null;
  if (classe?.reservado) return classe.reservado;
  if (!citado && ehSoGeografia(classe)) return 'só um nome no mapa';
  if (importancia.basesIndependentes > 1) return null;
  if (registros.every((r) => familia(r) === 'overture')) {
    if (classe?.fraco) return 'só numa base, sem sinal de ser atração';
    if (comuns.every(soTipo)) return 'nome que não diz qual lugar é';
    if (comuns.some((nome) => PARECE_COMERCIO.test(nome))) return 'comércio comum';
    return importancia.confiancaOverture >= CONFIANCA_MINIMA ? null : 'registro pouco confiável';
  }
  if (citado && classe?.tipo !== 'outro') return null;
  // Só na Wikidata: museu, site próprio ou vários idiomas; o resto são milhares de pontos sem nada
  if (classe?.categoria === 'museum' || importancia.siteProprio) return null;
  return importancia.idiomasNaWikipedia > 1 ? null : 'só numa base, sem sinal de ser atração';
}

/** "Fontainhas (Santo Antão)" e "Sinagoga, Cape Verde" → só o nome do lugar. */
export function limparNome(nome, nomesDoPais = []) {
  let limpo = nome.replace(/\s*\([^()]*\)\s*$/, '');
  const virgula = limpo.lastIndexOf(',');
  const fim = latinizar(limpo.slice(virgula + 1)).trim();
  if (virgula > 0 && nomesDoPais.includes(fim)) limpo = limpo.slice(0, virgula);
  return limpo.trim() || nome;
}

export function criarSlug(texto) {
  return (
    latinizar(texto)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/, '') || 'lugar'
  );
}

const REDE_SOCIAL =
  /(?:^|\.)(?:facebook|instagram|twitter|x|youtube|tiktok|linkedin|wa|whatsapp|linktr|booking|airbnb|tripadvisor|google|goo|foursquare|wikipedia|wikidata|wikimedia)\.[a-z.]+$/;
const MAXIMO_DE_PAGINAS = 4;

function sitesOficiais(registros) {
  const sites = registros
    .flatMap((r) => r.sites)
    .filter((s) => URL.canParse(s) && !REDE_SOCIAL.test(new URL(s).hostname));
  const porHost = new Map();
  for (const site of sites) {
    const host = new URL(site).hostname.replace(/^www\./, '');
    if (!porHost.has(host)) porHost.set(host, site);
  }
  return [...porHost.values()];
}

/** Entre as posições das bases, a confirmada; sem ela, a primeira que não esteja arredondada. */
function escolherPosicao(lugar, opcoes, pais) {
  const confirmacao = confirmarPosicao(lugar, opcoes, pais);
  if (confirmacao.confirmada) return confirmacao;
  return opcoes.find((o) => !motivoDeArredondamento(lugar, o)) ?? opcoes[0];
}

function montarLugar({ registros, classe }, importancia, { pais, idiomas, nomesDoPais }) {
  const nomesPorIdioma = Object.assign(
    {},
    ...registros.map((r) => r.nomesPorIdioma ?? {}).reverse(),
  );
  const nomes = [...new Set(registros.flatMap((r) => r.nomes))];
  const daOverture = registros.find((r) => familia(r) === 'overture' && r.semelhanca > 0.999);
  const locais = idiomas.filter((i) => i !== 'en' && i !== 'pt');
  const localName =
    locais.map((i) => nomesPorIdioma[i]).find(Boolean) ??
    nomesPorIdioma.mul ??
    (idiomas.length === 2 ? nomesPorIdioma.pt : undefined) ??
    daOverture?.nomes[0] ??
    nomes[0];
  const name = nomesPorIdioma.pt ?? localName;
  const limpar = (nome) => limparNome(nome, nomesDoPais);
  const lugar = {
    name: limpar(name),
    localName: limpar(localName),
    outrosNomes: [...new Set(nomes.map(limpar))]
      .filter((n) => n !== limpar(name) && n !== limpar(localName))
      .slice(0, 12),
    regionId: null,
    category: classe?.categoria ?? 'attraction',
    tipo: classe?.tipo ?? 'outro',
    ...(classe?.grande ? { grande: true } : {}),
  };
  const opcoes = registros
    .filter((r) => Number.isFinite(r.lat))
    .map((r) => ({
      origem: r.origem,
      nome: r.nomes[0],
      lat: r.lat,
      lng: r.lng,
      semelhanca: Number(r.semelhanca.toFixed(2)),
      nomeIgual: r.semelhanca > 0.999,
      ...(r.pais ? { pais: r.pais } : {}),
      id: r.id,
    }));
  const { lat, lng } = escolherPosicao(lugar, opcoes, pais);
  const artigos = registros.flatMap((r) => r.artigos ?? []);
  const naWikipedia = artigos.filter((a) => a.projeto === 'wikipedia');
  const artigo =
    idiomas.map((i) => naWikipedia.find((a) => a.idioma === i)).find(Boolean) ?? naWikipedia[0];
  const citacoes = registros.flatMap((r) => r.citacoes ?? []);
  const paginas = [
    ...sitesOficiais(registros)
      .slice(0, 1)
      .map((url) => ({ url, tipo: 'oficial' })),
    ...naWikipedia.slice(0, 2).map(({ url }) => ({ url, tipo: 'outra' })),
    ...[...registros.filter((r) => familia(r) === 'wikivoyage'), ...citacoes].map(({ url }) => ({
      url,
      tipo: 'outra',
    })),
  ];
  return {
    ...lugar,
    lat,
    lng,
    posicaoConfirmada: false,
    ...(artigo ? { wikipediaTitle: artigo.titulo, wikipediaLang: artigo.idioma } : {}),
    importancia,
    fontes: [...registros, ...citacoes].map((r) => ({
      origem: r.origem,
      id: r.id,
      url: r.url,
      licenca: r.licenca,
    })),
    paginas: [...new Map(paginas.map((p) => [p.url, p])).values()].slice(0, MAXIMO_DE_PAGINAS),
    opcoesDePosicao: opcoes,
  };
}

/** Lugares de nome igual na mesma região: podem ser o mesmo, com posição errada numa das bases. */
function marcarNomesIguais(lugares) {
  const porNome = new Map();
  for (const lugar of lugares) {
    const nome = nomeComum(lugar.name);
    if (!soTipo(nome)) porNome.set(nome, [...(porNome.get(nome) ?? []), lugar]);
  }
  for (const iguais of porNome.values()) {
    for (const lugar of iguais) {
      const outros = iguais.filter((o) => o !== lugar && distanciaM(o, lugar) <= RAIO_DA_PAGINA_M);
      if (outros.length > 0) lugar.mesmoNomeQue = outros.map((o) => o.slug);
    }
  }
}

/** Do conjunto de registros à lista pronta, da maior importância para a menor. */
export function montarLista(registros, { pais, idiomas, peso, minimo = 0 }) {
  const nomesDoPais = [...new Set(['en', ...idiomas])].map((idioma) =>
    latinizar(new Intl.DisplayNames([idioma], { type: 'region' }).of(pais.slice(0, 2))),
  );
  const lugares = [];
  const descartados = [];
  for (const grupo of juntarRepetidos(registros, { peso })) {
    const importancia = calcularImportancia(grupo.registros);
    grupo.classe = decidirClasse(grupo.registros, grupo.comuns);
    const motivo =
      motivoParaDescartar(grupo, importancia) ??
      (importancia.nota < minimo ? 'importância abaixo do mínimo pedido' : null);
    if (motivo) {
      descartados.push({ motivo, registros: grupo.registros });
      continue;
    }
    lugares.push(montarLugar(grupo, importancia, { pais, idiomas, nomesDoPais }));
  }
  lugares.sort((a, b) => b.importancia.nota - a.importancia.nota || a.name.localeCompare(b.name));
  const usados = new Set();
  const comSlug = lugares.map((lugar) => {
    const base = criarSlug(lugar.name);
    let slug = base;
    for (let n = 2; usados.has(slug); n++) slug = `${base}-${n}`;
    usados.add(slug);
    return { slug, ...lugar };
  });
  marcarNomesIguais(comSlug);
  return { lugares: comSlug, descartados };
}

/** "Rabil e a olaria" e "Morro: praia e cerâmica" também valem pela primeira parte. */
function nomesPublicados({ name, localName }) {
  const partes = name.split(/\s+e\s+|[,:/]\s*/).filter((p) => !soTipo(nomeComum(p)));
  return [name, localName, ...partes].filter(Boolean);
}

/** Festa e trilha não ficam num ponto: só valem com o nome igual, não com o da cidade. */
const SEM_PONTO = /^(?:festa|festival|carnaval|trilha|visita|passeio)\b/i;

/**
 * Procura cada lugar de um guia pronto na lista nova, por nome e distância. Quando a lista só tem a
 * cidade ou a área em volta (o mercado de X, e a lista tem X), conta em `soOArredor`. Para o que
 * falta, diz por quê.
 */
export function compararComGuia(publicados, lugares, descartados = [], { peso } = {}) {
  const preparar = (nomes) => [...new Set(nomes.map(nomeComum))];
  const lista = lugares.map((l) => ({
    lugar: l,
    comuns: preparar([l.name, l.localName, ...l.outrosNomes]),
  }));
  const fora = descartados.flatMap(({ motivo, registros }) =>
    registros
      .filter((r) => Number.isFinite(r.lat))
      .map((r) => ({ lugar: { ...r, motivo }, comuns: preparar(r.nomes) })),
  );
  const procurar = (publicado, onde, { longe = false } = {}) => {
    const comuns = preparar(nomesPublicados(publicado));
    let melhor = null;
    for (const { lugar, comuns: outros } of onde) {
      const metros = distanciaM(publicado, lugar);
      if (metros > (longe ? 30_000 : RAIO_M.grande)) continue;
      const { semelhanca: s, raio } = compararNomes(comuns, outros, {
        grande: Boolean(lugar.grande ?? lugar.classe?.grande),
        peso,
      });
      if (longe ? s < 0.999 : metros > raio) continue;
      const vila = [publicado.category, lugar.category].filter((c) => c === 'village').length;
      if ((vila === 1 || SEM_PONTO.test(publicado.name)) && s < 0.999) continue;
      // Com o mesmo nome, a vila casa com a vila e a praia com a praia
      const nota = s - (vila === 1 ? 0.0005 : 0);
      if (!melhor || nota > melhor.nota) melhor = { lugar, metros, nota };
    }
    return melhor;
  };
  const encontrados = [];
  const soOArredor = [];
  const faltam = [];
  for (const publicado of publicados) {
    const { slug, name, category } = publicado;
    const descrever = ({ lugar, metros }) => ({
      slug,
      name,
      category,
      naLista: lugar.slug,
      nomeNaLista: lugar.name,
      metros,
    });
    const achado = procurar(publicado, lista);
    if (achado) {
      encontrados.push(descrever(achado));
      continue;
    }
    const mesmoArtigo = lugares.find(
      (l) =>
        publicado.wikipediaTitle &&
        l.wikipediaTitle === publicado.wikipediaTitle &&
        distanciaM(publicado, l) <= RAIO_M.grande,
    );
    if (mesmoArtigo) {
      soOArredor.push(
        descrever({ lugar: mesmoArtigo, metros: distanciaM(publicado, mesmoArtigo) }),
      );
      continue;
    }
    const descartado = procurar(publicado, fora);
    const outroPonto = descartado ? null : procurar(publicado, lista, { longe: true });
    faltam.push({
      slug,
      name,
      category,
      motivo:
        descartado?.lugar.motivo ??
        (outroPonto ? 'a lista tem este nome em outro ponto' : 'nenhuma base tem este nome aqui'),
      ...(outroPonto ? { naLista: outroPonto.lugar.slug, metros: outroPonto.metros } : {}),
    });
  }
  return { encontrados, soOArredor, faltam };
}
