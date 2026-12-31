#!/usr/bin/env node
/**
 * Lista grande de um país, sem IA: separa de `descobertos.json` os lugares com artigo na Wikipédia,
 * posição e algum sinal de interesse, e usa as primeiras frases do artigo como descrição. Sem artigo,
 * o lugar entra com `texto: null` quando um guia do Wikivoyage o cita ou duas bases o confirmam.
 * Grava só em `data/coleta/<CC>/lista-automatica/`; não mexe no guia nem publica nada.
 *
 * Uso: node scripts/coleta/lista-automatica.mjs <CC>
 *      node scripts/coleta/lista-automatica.mjs --pedido   (lê data/coleta/pedido-lista.json)
 *
 * O texto guardado é um trecho da Wikipédia (CC BY-SA 4.0), sempre com o endereço do artigo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { distanciaDaCaixaKm, lerCercas } from './cercas.mjs';
import { ErroDeUso, ROOT, executar, gravarJson, lerJson } from './comum.mjs';
import { consultar } from './wikipedia.mjs';

/** A API só entrega a introdução de 20 artigos por pedido */
const POR_PEDIDO = 20;
const TAMANHO_DO_TEXTO = 450;
const TEXTO_MINIMO = 60;
const IDIOMAS = ['pt', 'es', 'en'];
const TIPOS_FORA = new Set(['cidade ou vila']);
/** Até onde um lugar conta como sendo da cidade, a partir da cerca dela */
const RAIO_DA_CIDADE_KM = 12;

/** Não é passeio, a não ser que um guia de viagem cite ou seja patrimônio */
const NOME_DE_SERVICO =
  /\b(universidad|universidade|university|facultad|faculdade|escuela|escola|school|colegio|colégio|college|instituto|institute|hospital|sanatorio|cl[ií]nica|cárcel|penitenciaría|aeropuerto|aeroporto|airport|estación|estação|station|cooperativa|sindicato|embajada|embaixada|embassy|regimiento|torres? le parc)\b/i;

/** Palavra inteira, inclusive com acento (`\b` não entende "é") */
const palavra = (lista) => new RegExp(`(?<![\\p{L}])(?:${lista})(?![\\p{L}])`, 'iu');

const PRESENTE = {
  pt: palavra('é|são|está|estão|fica|localiza-se|constitui|abriga'),
  es: palavra('es|son|está|están|se encuentra|se ubica|se halla|constituye|alberga'),
  en: palavra('is|are|stands|houses'),
};
const PASSADO = {
  pt: palavra('(?:foi|era) (?:um|uma|o|a)|demolid[oa]|extint[oa]|desativad[oa]'),
  es: palavra('(?:fue|era) (?:un|una|el|la)|demolid[oa]|desaparecid[oa]|extint[oa]'),
  en: palavra('was (?:a|an|the)|demolished|defunct'),
};
const FECHOU =
  /cerró sus puertas|cerrad[oa] definitivamente|clausurad[oa] definitivamente|fechou (as|suas) portas|closed permanently|permanently closed/i;

/** O resumo diz que fechou, ou fala no passado antes de dizer o que o lugar é hoje? */
export function falaNoPassado(idioma, resumo) {
  if (FECHOU.test(resumo)) return true;
  const primeira = frases(resumo)[0] ?? '';
  const passado = primeira.search(PASSADO[idioma]);
  if (passado < 0) return false;
  const presente = primeira.search(PRESENTE[idioma]);
  return presente < 0 || passado < presente;
}

/** Prédio de moradia ou escritório, usina e parecidos: só entram se um guia ou o patrimônio citar */
const SEM_PASSEIO =
  /edificio (de departamentos|de apartamentos|residencial|de oficinas)|complejo (habitacional|de departamentos|de torres)|casa colectiva|central (térmica|eléctrica|termoeléctrica)|aut[óo]dromo|establecimiento (educativo|penitenciario)|apartment building|office (building|tower)|residential (building|complex|tower)|power (station|plant)|edifício (residencial|de apartamentos|de escritórios)/i;

const citadoPorGuia = (lugar) =>
  (lugar.importancia?.guiasDoWikivoyage ?? 0) > 0 || Boolean(lugar.importancia?.patrimonio);

/** Título do artigo por idioma, a partir das fontes do lugar. */
export function artigosDoLugar(lugar) {
  const artigos = {};
  for (const fonte of lugar.fontes ?? []) {
    const [base, idioma] = (fonte.origem ?? '').split(':');
    if (base === 'wikipedia' && IDIOMAS.includes(idioma)) artigos[idioma] ??= fonte.id;
  }
  return artigos;
}

/** Por que o lugar fica fora da lista; `null` = entra. */
export function motivoDeFora(lugar) {
  const sinais = lugar.importancia ?? {};
  if (Object.keys(artigosDoLugar(lugar)).length === 0) return 'sem artigo na Wikipédia';
  if (lugar.lat == null || lugar.lng == null) return 'sem posição';
  if (TIPOS_FORA.has(lugar.tipo)) return 'cidade ou vila';
  if ((sinais.basesIndependentes ?? 0) < 2 && (sinais.idiomasNaWikipedia ?? 0) < 3) {
    return 'sinal fraco (uma base só e menos de 3 idiomas)';
  }
  if (!citadoPorGuia(lugar) && NOME_DE_SERVICO.test(`${lugar.name} ${lugar.localName ?? ''}`)) {
    return 'escola, hospital, estação ou parecido';
  }
  return null;
}

/** Sem artigo na Wikipédia: entra se um guia de viagem cita ou se duas bases têm o lugar. */
export function entraSemTexto(lugar) {
  if (lugar.lat == null || lugar.lng == null || TIPOS_FORA.has(lugar.tipo)) return false;
  if (Object.keys(artigosDoLugar(lugar)).length > 0) return false;
  if (citadoPorGuia(lugar)) return true;
  return (
    (lugar.importancia?.basesIndependentes ?? 0) >= 2 &&
    !NOME_DE_SERVICO.test(`${lugar.name} ${lugar.localName ?? ''}`)
  );
}

/** O endereço que melhor prova o lugar: o guia de viagem, depois a Wikidata. */
function fonteSemTexto(lugar) {
  const fontes = (lugar.fontes ?? []).filter((f) => f.url);
  const de = (base) => fontes.find((f) => f.origem.split(':')[0] === base);
  return de('wikivoyage') ?? de('wikidata') ?? fontes[0] ?? null;
}

const ABREVIATURA =
  /(?:^|[\s(])(?:\p{Lu}|Av|Avda|Dr|Dra|Gral|Sta|Sto|St|Pte|Cnel|Tte|Ing|Prof|km|ca|c|aprox|Mt|Fr|Mons|Pbro|Cap|Alte|Brig|Sgt|No|Nro|núm|m)\.$/u;

export function frases(texto) {
  const partes = texto.split(/(?<=[.!?])\s+(?=[\p{Lu}"“«¿¡])/u);
  const juntas = [];
  for (const parte of partes) {
    const anterior = juntas.at(-1);
    if (anterior && ABREVIATURA.test(anterior)) juntas[juntas.length - 1] = `${anterior} ${parte}`;
    else juntas.push(parte);
  }
  return juntas;
}

/** Tira pronúncia e parênteses vazios e fica com as primeiras frases inteiras. */
export function resumir(extrato, limite = TAMANHO_DO_TEXTO) {
  const limpo = String(extrato ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/(\p{Ll}{2})\.(?=\p{Lu}\p{Ll})/gu, '$1. ')
    .replace(
      /\((?:[^()]|\([^()]*\))*(?:pronunci|\bIPA\b|escuchar|ouvir|listen|\/[^)]*\/|\[[^\]]*\])(?:[^()]|\([^()]*\))*\)/giu,
      '',
    )
    .replace(/\(\s*[;,]?\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;:])/g, '$1')
    .trim();
  let texto = '';
  for (const frase of frases(limpo)) {
    if (texto && texto.length + frase.length + 1 > limite) break;
    texto = texto ? `${texto} ${frase}` : frase;
  }
  if (texto.length <= limite * 1.6) return texto;
  return `${texto.slice(0, limite).replace(/\s+\S*$/, '')}…`;
}

/** Introdução (e o título em português) de cada artigo pedido, pelo título que foi pedido. */
export async function buscarIntroducoes(idioma, titulos, pedir = consultar) {
  const achados = new Map();
  for (let i = 0; i < titulos.length; i += POR_PEDIDO) {
    const lote = titulos.slice(i, i + POR_PEDIDO);
    const paginas = new Map();
    const troca = new Map();
    let continuar = {};
    do {
      const dados = await pedir(idioma, {
        titles: lote.join('|'),
        redirects: '1',
        prop: `extracts|pageprops${idioma === 'pt' ? '' : '|langlinks'}`,
        exintro: '1',
        explaintext: '1',
        exlimit: String(POR_PEDIDO),
        ppprop: 'disambiguation',
        ...(idioma === 'pt' ? {} : { lllang: 'pt', lllimit: 'max' }),
        ...continuar,
      });
      for (const { from, to } of [
        ...(dados.query?.normalized ?? []),
        ...(dados.query?.redirects ?? []),
      ]) {
        troca.set(from, to);
      }
      for (const pagina of dados.query?.pages ?? []) {
        if (pagina.missing || pagina.invalid) continue;
        const lida = paginas.get(pagina.title) ?? { titulo: pagina.title };
        if (pagina.extract) lida.extrato = pagina.extract;
        if (pagina.pageprops?.disambiguation !== undefined) lida.desambiguacao = true;
        lida.emPortugues ??= pagina.langlinks?.[0]?.title;
        paginas.set(pagina.title, lida);
      }
      continuar = dados.continue;
    } while (continuar);
    for (const pedido of lote) {
      let titulo = pedido;
      for (let pulos = 0; pulos < 3 && troca.has(titulo); pulos++) titulo = troca.get(titulo);
      const pagina = paginas.get(titulo);
      if (pagina && !pagina.desambiguacao) achados.set(pedido, pagina);
    }
  }
  return achados;
}

const endereco = (idioma, titulo) =>
  `https://${idioma}.wikipedia.org/wiki/${encodeURIComponent(titulo.replaceAll(' ', '_'))}`;

/** Monta a lista: texto em português quando o artigo existe, senão espanhol, senão inglês. */
export async function montarListaAutomatica(descobertos, pedir = consultar, aviso = () => {}) {
  const fora = [];
  const escolhidos = [];
  const semTexto = [];
  for (const lugar of descobertos) {
    if (entraSemTexto(lugar)) {
      semTexto.push(lugar);
      continue;
    }
    const motivo = motivoDeFora(lugar);
    if (motivo) fora.push({ slug: lugar.slug, name: lugar.name, motivo });
    else escolhidos.push({ lugar, artigos: artigosDoLugar(lugar) });
  }

  const textos = {};
  for (const idioma of ['es', 'en']) {
    const titulos = escolhidos.filter((e) => e.artigos[idioma]).map((e) => e.artigos[idioma]);
    aviso(`Wikipédia em ${idioma}: ${titulos.length} artigos`);
    textos[idioma] = await buscarIntroducoes(idioma, titulos, pedir);
  }
  for (const e of escolhidos) {
    e.artigos.pt ??=
      textos.es.get(e.artigos.es)?.emPortugues ?? textos.en.get(e.artigos.en)?.emPortugues;
  }
  const emPortugues = escolhidos.filter((e) => e.artigos.pt).map((e) => e.artigos.pt);
  aviso(`Wikipédia em pt: ${emPortugues.length} artigos`);
  textos.pt = await buscarIntroducoes('pt', emPortugues, pedir);

  const lugares = [];
  const artigosUsados = new Set();
  const ordenados = escolhidos.sort(
    (a, b) => (b.lugar.importancia?.nota ?? 0) - (a.lugar.importancia?.nota ?? 0),
  );
  for (const { lugar, artigos } of ordenados) {
    const tirar = (motivo, frase) =>
      fora.push({ slug: lugar.slug, name: lugar.name, motivo, ...(frase ? { frase } : {}) });
    const idioma = IDIOMAS.find(
      (i) => resumir(textos[i].get(artigos[i])?.extrato).length >= TEXTO_MINIMO,
    );
    if (!idioma) {
      tirar('sem texto ou texto curto demais');
      continue;
    }
    // Vale o artigo em qualquer idioma: eles nem sempre são atualizados juntos
    const resumos = IDIOMAS.map((i) => [i, resumir(textos[i].get(artigos[i])?.extrato)]).filter(
      ([, resumo]) => resumo,
    );
    const passado = resumos.find(([i, resumo]) => falaNoPassado(i, resumo));
    if (passado) {
      tirar('pode não existir mais (o artigo fala no passado)', frases(passado[1])[0]);
      continue;
    }
    const semPasseio = resumos
      .map(([, resumo]) => frases(resumo)[0])
      .find((frase) => SEM_PASSEIO.test(frase));
    if (semPasseio && !citadoPorGuia(lugar)) {
      tirar('moradia, escritório, usina ou parecido', semPasseio);
      continue;
    }
    const pagina = textos[idioma].get(artigos[idioma]);
    const chave = `${idioma}:${pagina.titulo}`;
    if (artigosUsados.has(chave)) {
      tirar('mesmo artigo de outro lugar');
      continue;
    }
    artigosUsados.add(chave);
    lugares.push({
      slug: lugar.slug,
      nome:
        idioma === 'pt' ? pagina.titulo.replace(/\s*\(.*\)$/, '') : (lugar.localName ?? lugar.name),
      regionId: lugar.regionId,
      categoria: lugar.category,
      tipo: lugar.tipo,
      lat: lugar.lat,
      lng: lugar.lng,
      importancia: lugar.importancia?.nota ?? 0,
      texto: resumir(pagina.extrato),
      idioma,
      fonte: endereco(idioma, pagina.titulo),
      licenca: 'CC-BY-SA-4.0',
    });
  }
  for (const lugar of semTexto) {
    const fonte = fonteSemTexto(lugar);
    lugares.push({
      slug: lugar.slug,
      nome: lugar.localName ?? lugar.name,
      regionId: lugar.regionId,
      categoria: lugar.category,
      tipo: lugar.tipo,
      lat: lugar.lat,
      lng: lugar.lng,
      importancia: lugar.importancia?.nota ?? 0,
      texto: null,
      idioma: null,
      fonte: fonte?.url ?? null,
      licenca: fonte?.licenca ?? null,
    });
  }
  lugares.sort((a, b) => b.importancia - a.importancia);
  return { lugares, fora };
}

/** Quantos lugares há em cada cidade das cercas; um lugar conta só na mais próxima. */
export function contarPorCidade(lugares, cercas) {
  const cidades = Object.values(cercas?.regioes ?? {}).flatMap((r) =>
    Object.entries(r.cidades).map(([nome, c]) => ({
      nome: nome.replace(/\s*\(.*\)$/, ''),
      caixas: c.caixas,
      total: 0,
      comTexto: 0,
      comida: 0,
    })),
  );
  for (const lugar of lugares) {
    let melhor = null;
    let menor = RAIO_DA_CIDADE_KM;
    for (const cidade of cidades) {
      const km = Math.min(...cidade.caixas.map((caixa) => distanciaDaCaixaKm(lugar, caixa)));
      if (km <= menor && (km < menor || !melhor)) [melhor, menor] = [cidade, km];
    }
    if (!melhor) continue;
    melhor.total += 1;
    if (lugar.texto) melhor.comTexto += 1;
    if (lugar.tipo === 'comida e bebida') melhor.comida += 1;
  }
  return cidades.filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
}

const contar = (itens, campo) => {
  const n = new Map();
  for (const item of itens) n.set(item[campo], (n.get(item[campo]) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]);
};

const tabela = (titulo, linhas) => [
  `## ${titulo}`,
  '',
  '| | lugares |',
  '|---|---|',
  ...linhas.map(([nome, n]) => `| ${nome} | ${n} |`),
  '',
];

/** Amostra espalhada pela lista inteira, sempre a mesma para a mesma lista. */
export function amostrar(lugares, quantos = 60) {
  const passo = Math.max(1, lugares.length / quantos);
  return Array.from(
    { length: Math.min(quantos, lugares.length) },
    (_, i) => lugares[Math.floor(i * passo)],
  );
}

export function relatorioDaLista({ pais, lugares, fora, segundos, curados, cercas }) {
  const comTexto = lugares.filter((l) => l.texto);
  const juntos = lugares.filter((l) => curados.has(l.slug)).length;
  return [
    `# Lista automática: ${pais}`,
    '',
    `${lugares.length} lugares, montados em ${Math.round(segundos)} segundos, sem IA.`,
    `${comTexto.length} têm texto da Wikipédia; ${lugares.length - comTexto.length} só têm nome, tipo, posição e fonte.`,
    `${juntos} deles também estão na coleta com curadoria (${curados.size} lugares).`,
    '',
    '## Por cidade',
    '',
    `Até ${RAIO_DA_CIDADE_KM} km da cerca de cada cidade.`,
    '',
    '| | lugares | com texto | comida e bebida |',
    '|---|---|---|---|',
    ...contarPorCidade(lugares, cercas).map(
      (c) => `| ${c.nome} | ${c.total} | ${c.comTexto} | ${c.comida} |`,
    ),
    '',
    ...tabela('Por região', contar(lugares, 'regionId')),
    ...tabela('Idioma do texto', contar(comTexto, 'idioma')),
    ...tabela('Por tipo', contar(lugares, 'tipo').slice(0, 25)),
    ...tabela('O que ficou de fora', contar(fora, 'motivo')),
  ].join('\n');
}

export function textoDaAmostra(lugares) {
  return [
    '# Amostra',
    '',
    'Textos: Wikipédia, CC BY-SA 4.0.',
    '',
    ...amostrar(lugares).flatMap((l) => [
      `## ${l.nome}`,
      '',
      `${l.regionId} · ${l.tipo} · ${l.idioma ? `texto em ${l.idioma}` : 'sem texto'} · ${l.fonte ?? 'sem endereço'}`,
      '',
      ...(l.texto ? [l.texto, ''] : []),
    ]),
  ].join('\n');
}

function paisDoPedido(argv) {
  const [primeiro] = argv;
  const pais =
    primeiro === '--pedido'
      ? lerJson(path.join(ROOT, 'data/coleta/pedido-lista.json')).pais
      : primeiro;
  if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(pais ?? '')) {
    throw new ErroDeUso('Diga o código do país, como AR ou BR-AL');
  }
  return pais;
}

async function main(argv) {
  const inicio = Date.now();
  const pais = paisDoPedido(argv);
  const pasta = path.join(ROOT, 'data/coleta', pais);
  const descobertos = lerJson(path.join(pasta, 'descobertos.json')).lugares;
  const candidatos = path.join(pasta, 'candidatos.json');
  const curados = new Set(
    fs.existsSync(candidatos) ? lerJson(candidatos).lugares.map((l) => l.slug) : [],
  );
  const { lugares, fora } = await montarListaAutomatica(descobertos, consultar, console.log);
  const saida = path.join(pasta, 'lista-automatica');
  fs.mkdirSync(saida, { recursive: true });
  const segundos = (Date.now() - inicio) / 1000;
  gravarJson(path.join(saida, 'lugares.json'), { pais, lugares });
  gravarJson(path.join(saida, 'fora.json'), {
    pais,
    lugares: fora.filter((f) => f.motivo !== 'sem artigo na Wikipédia'),
  });
  fs.writeFileSync(
    path.join(saida, 'relatorio.md'),
    relatorioDaLista({ pais, lugares, fora, segundos, curados, cercas: lerCercas(pais) }),
  );
  fs.writeFileSync(path.join(saida, 'amostra.md'), textoDaAmostra(lugares));
  console.log(`${lugares.length} lugares na lista, ${fora.length} fora, ${Math.round(segundos)} s`);
  return 0;
}

executar(import.meta.url, main, { internet: true });
