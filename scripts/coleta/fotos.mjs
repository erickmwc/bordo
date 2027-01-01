#!/usr/bin/env node
/**
 * Fotos de um guia novo. Quem procura e baixa é o mini servidor (servidor/tarefas/candidatas.mjs);
 * aqui ficam o pedido, as folhas para olhar e o registro da escolha.
 *
 *   pnpm coleta:fotos <CC> --pedir [--todos] [--slugs a,b] [--por-lugar 3] [--dias 5]
 *     Põe em data/pedidos-fotos.json os lugares ainda sem registro em photos.json. O servidor lê
 *     este arquivo na `main`, a cada 5 minutos.
 *   pnpm coleta:fotos <CC> --receber
 *     Baixa as candidatas e monta as folhas em cache/fotos/<CC>/folhas/.
 *   pnpm coleta:fotos <CC> --gravar
 *     Lê cache/fotos/<CC>/escolhas.json ({ "slug": 2, "outro-slug": null }), grava photos.json e
 *     monta a folha final. `null` = nenhuma serve.
 *   pnpm coleta:fotos <CC> --encerrar
 *     Tira o pedido do arquivo; o servidor apaga as candidatas.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ErroDeUso, ROOT, executar, gravarJson, lerArgumentos, lerJson } from './comum.mjs';
import { limiteDoLugar } from './posicoes.mjs';
import { idiomasDoPais } from './wikipedia.mjs';

const PEDIDOS = path.join(ROOT, 'data/pedidos-fotos.json');
const SITE = process.env.BORDO_SITE ?? 'https://bordo.painel.central.nom.br';
const LUGARES_POR_FOLHA = 4;
const FOTOS_NA_FOLHA_FINAL = 12;
const RAIO_KM = 1;
const RAIO_DE_AREA_KM = 5;
const CATEGORIAS_DE_AREA = ['park', 'village', 'scenic_drive', 'experience'];

const lerSeExistir = (arquivo) => (fs.existsSync(arquivo) ? lerJson(arquivo) : null);

/** Fichas do guia; antes de elas existirem, os candidatos da coleta. */
export function lerLugares(pais) {
  const pasta = path.join(ROOT, 'data/countries', pais);
  const regioes = path.join(pasta, 'regions');
  const arquivos = [
    path.join(pasta, 'full.json'),
    ...(fs.existsSync(regioes)
      ? fs
          .readdirSync(regioes)
          .filter((f) => f.endsWith('.json'))
          .map((f) => path.join(regioes, f))
      : []),
  ];
  const candidatos =
    lerSeExistir(path.join(ROOT, 'data/coleta', pais, 'candidatos.json'))?.lugares ?? [];
  const fichas = arquivos.flatMap((arquivo) => lerSeExistir(arquivo)?.places ?? []);
  const outrosNomes = new Map(candidatos.map((c) => [c.slug, c.outrosNomes ?? []]));
  const porSlug = new Map();
  for (const lugar of fichas.length > 0 ? fichas : candidatos) {
    if (!porSlug.has(lugar.slug)) {
      porSlug.set(lugar.slug, { ...lugar, outrosNomes: outrosNomes.get(lugar.slug) ?? [] });
    }
  }
  return [...porSlug.values()];
}

export function montarPedido({ pais, lugares, porLugar, dias, agora }) {
  const semPosicao = lugares.filter((l) => !Number.isFinite(l.lat) || !Number.isFinite(l.lng));
  if (semPosicao.length > 0) {
    throw new ErroDeUso(`Lugares sem posição: ${semPosicao.map((l) => l.slug).join(', ')}`);
  }
  return {
    id: `${pais}-${agora.toISOString().slice(0, 16).replace(/\D/g, '')}`,
    criadoEm: agora.toISOString(),
    dias,
    porLugar,
    idiomas: idiomasDoPais(pais),
    lugares: lugares.map((l) => ({
      slug: l.slug,
      nomes: [...new Set([l.localName, ...(l.outrosNomes ?? []), l.name].filter(Boolean))],
      cidade: l.city ?? l.baseCity ?? '',
      lat: l.lat,
      lng: l.lng,
      raioKm:
        CATEGORIAS_DE_AREA.includes(l.category) || limiteDoLugar(l) > 300
          ? RAIO_DE_AREA_KM
          : RAIO_KM,
      ...(l.wikipediaTitle
        ? { wikipediaTitle: l.wikipediaTitle, wikipediaLang: l.wikipediaLang ?? 'en' }
        : {}),
    })),
  };
}

const pedidosDeOutros = (pais) =>
  (lerSeExistir(PEDIDOS)?.pedidos ?? []).filter((p) => !p.id.startsWith(`${pais}-2`));

function pedir(pais, opcoes) {
  const registradas =
    lerSeExistir(path.join(ROOT, 'data/countries', pais, 'photos.json'))?.places ?? {};
  const pedidos = opcoes.slugs?.split(',').map((s) => s.trim());
  const todos = lerLugares(pais);
  const desconhecidos = pedidos?.filter((slug) => !todos.some((l) => l.slug === slug)) ?? [];
  if (desconhecidos.length > 0) {
    throw new ErroDeUso(`Lugares que não estão no guia: ${desconhecidos.join(', ')}`);
  }
  const lugares = todos.filter((l) =>
    pedidos ? pedidos.includes(l.slug) : opcoes.todos || registradas[l.slug] === undefined,
  );
  if (lugares.length === 0) throw new ErroDeUso('Nenhum lugar para pedir (use --todos ou --slugs)');
  const pedido = montarPedido({
    pais,
    lugares,
    porLugar: Number(opcoes['por-lugar'] ?? 3),
    dias: Number(opcoes.dias ?? 5),
    agora: new Date(),
  });
  gravarJson(PEDIDOS, { pedidos: [...pedidosDeOutros(pais), pedido] });
  console.log(
    `Pedido ${pedido.id}: ${lugares.length} lugares, ${pedido.porLugar} fotos por lugar.`,
  );
  console.log('Envie data/pedidos-fotos.json para a main; o servidor começa em até 10 minutos.');
}

function pedidoDo(pais) {
  const pedido = lerJson(PEDIDOS).pedidos.find((p) => p.id.startsWith(`${pais}-2`));
  if (!pedido) throw new ErroDeUso(`Não há pedido de fotos de ${pais} em aberto`);
  return pedido;
}

async function baixar(endereco) {
  const resposta = await fetch(endereco, {
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  });
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new ErroDeUso(`${endereco} respondeu com erro ${resposta.status}`);
  return Buffer.from(await resposta.arrayBuffer());
}

const escapar = (texto) => String(texto ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function abrirNavegador() {
  for (const [origem, pacote] of [
    [import.meta.url, 'playwright'],
    [path.join(ROOT, 'apps/web/package.json'), '@playwright/test'],
  ]) {
    try {
      return createRequire(origem)(pacote).chromium.launch();
    } catch {
      // tenta o próximo
    }
  }
  throw new ErroDeUso('O navegador que monta as folhas não abriu');
}

/** Cada folha é uma imagem com títulos e fotos lado a lado. */
async function montarFolhas(folhas, pastaDasFotos) {
  const navegador = await abrirNavegador();
  try {
    const aba = await navegador.newPage({ viewport: { width: 1500, height: 900 } });
    for (const { arquivo, blocos } of folhas) {
      const corpo = blocos
        .map(({ titulo, fotos }) => {
          const quadros = fotos.map(({ arquivo: foto, legenda }) => {
            const caminho = path.join(pastaDasFotos, foto);
            const dados = fs.existsSync(caminho) ? fs.readFileSync(caminho).toString('base64') : '';
            return `<figure>${dados ? `<img src="data:;base64,${dados}">` : '<p>não baixou</p>'}
              <figcaption>${escapar(legenda)}</figcaption></figure>`;
          });
          return `<section><h2>${escapar(titulo)}</h2><div>${quadros.join('') || '<p>nenhuma candidata</p>'}</div></section>`;
        })
        .join('');
      await aba.setContent(`<meta charset="utf-8"><style>
        body{margin:12px;font:15px sans-serif;background:#fff;color:#111}
        h2{font-size:19px;margin:10px 0 4px}
        div{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
        figure{margin:0} img{width:100%;height:300px;object-fit:contain;background:#ddd}
        figcaption{height:36px;overflow:hidden;font-size:14px}</style>${corpo}`);
      await aba.evaluate(() =>
        Promise.all([...document.images].map((i) => i.decode().catch(() => {}))),
      );
      fs.mkdirSync(path.dirname(arquivo), { recursive: true });
      await aba.screenshot({ path: arquivo, fullPage: true, type: 'jpeg', quality: 85 });
    }
  } finally {
    await navegador.close();
  }
}

const emGrupos = (lista, tamanho) =>
  Array.from({ length: Math.ceil(lista.length / tamanho) }, (_, i) =>
    lista.slice(i * tamanho, (i + 1) * tamanho),
  );

async function receber(pais, pasta) {
  const pedido = pedidoDo(pais);
  const endereco = `${SITE}/candidatas/${pedido.id}`;
  const dados = await baixar(`${endereco}/index.json`);
  if (!dados) {
    console.log(`O servidor ainda não começou o pedido ${pedido.id}.`);
    return 2;
  }
  const resultado = JSON.parse(dados.toString('utf8'));
  console.log(
    `${resultado.situacao}: ${Object.keys(resultado.lugares).length} de ${pedido.lugares.length} lugares, ` +
      `${resultado.fotos?.salvas ?? 0} fotos, ${resultado.consultas} consultas em ${resultado.segundos} s.`,
  );
  for (const aviso of resultado.avisos ?? []) console.log(`  aviso: ${aviso}`);
  if (resultado.situacao !== 'pronto') return 2;

  fs.rmSync(pasta, { recursive: true, force: true });
  const pastaDasFotos = path.join(pasta, 'fotos');
  fs.mkdirSync(pastaDasFotos, { recursive: true });
  gravarJson(path.join(pasta, 'candidatas.json'), resultado);
  const nomes = pedido.lugares.flatMap(({ slug }) =>
    (resultado.lugares[slug]?.candidatas ?? []).map((_, i) => `${slug}-${i + 1}.jpg`),
  );
  for (const grupo of emGrupos(nomes, 8)) {
    await Promise.all(
      grupo.map(async (nome) => {
        const foto = await baixar(`${endereco}/fotos/${nome}`);
        if (foto) fs.writeFileSync(path.join(pastaDasFotos, nome), foto);
        else console.log(`  não baixou: ${nome}`);
      }),
    );
  }

  const comFoto = pedido.lugares.filter((l) => resultado.lugares[l.slug]?.candidatas.length > 0);
  const folhas = emGrupos(comFoto, LUGARES_POR_FOLHA).map((grupo, n) => ({
    arquivo: path.join(pasta, 'folhas', `folha-${String(n + 1).padStart(2, '0')}.jpg`),
    blocos: grupo.map((lugar) => ({
      titulo: `${lugar.slug} — ${lugar.nomes[0]} (${lugar.cidade})`,
      fotos: resultado.lugares[lugar.slug].candidatas.map((c, i) => ({
        arquivo: `${lugar.slug}-${i + 1}.jpg`,
        legenda: `${i + 1}. [${c.origem}${c.citaOLugar ? ', cita o lugar' : ''}${
          c.distanciaKm === null ? '' : `, ${c.distanciaKm} km`
        }] ${decodeURIComponent(c.source.split('File:')[1] ?? '').replaceAll('_', ' ')}`,
      })),
    })),
  }));
  await montarFolhas(folhas, pastaDasFotos);
  console.log(`${folhas.length} folha(s) em ${path.relative(ROOT, path.join(pasta, 'folhas'))}/`);
  const semFoto = pedido.lugares.filter((l) => !comFoto.includes(l));
  if (semFoto.length > 0) console.log(`Sem candidata: ${semFoto.map((l) => l.slug).join(', ')}`);
  return 0;
}

/** Junta as escolhas ao registro. Lugar sem foto que tem candidata precisa de uma decisão. */
export function aplicarEscolhas({ registro, lugares, escolhas }) {
  const desconhecidos = Object.keys(escolhas).filter((slug) => !lugares[slug]);
  if (desconhecidos.length > 0) {
    throw new ErroDeUso(`Escolhas de lugares fora do pedido: ${desconhecidos.join(', ')}`);
  }
  const places = { ...registro.places };
  for (const [slug, achado] of Object.entries(lugares)) {
    const numero = achado.candidatas.length === 0 ? null : escolhas[slug];
    // Quem já tem foto só muda se houver uma escolha nova
    if (numero === undefined && places[slug]?.photoUrl) continue;
    if (numero === undefined) throw new ErroDeUso(`Falta a escolha de "${slug}"`);
    const foto = numero === null ? null : achado.candidatas[numero - 1];
    if (foto === undefined) throw new ErroDeUso(`"${slug}" não tem a candidata ${numero}`);
    // Sem achar nada agora, uma foto já registrada continua valendo
    if (!foto && places[slug]?.photoUrl && achado.candidatas.length === 0) continue;
    const artigo = achado.wikipediaUrl
      ? {
          wikipediaUrl: achado.wikipediaUrl,
          sitelinks: achado.sitelinks ?? places[slug]?.sitelinks ?? 0,
        }
      : null;
    places[slug] = foto
      ? {
          photoUrl: foto.photoUrl,
          photoAuthor: foto.photoAuthor,
          photoLicense: foto.photoLicense,
          source: foto.source,
          ...artigo,
        }
      : artigo && { photoUrl: null, ...artigo };
  }
  const donos = new Map();
  for (const [slug, foto] of Object.entries(places)) {
    const url = foto?.photoUrl?.split('?')[0];
    if (!url) continue;
    if (donos.has(url)) throw new ErroDeUso(`Mesma foto em "${donos.get(url)}" e "${slug}"`);
    donos.set(url, slug);
  }
  return { ...registro, places };
}

async function gravar(pais, pasta) {
  const { lugares } = lerJson(path.join(pasta, 'candidatas.json'));
  const escolhas = lerJson(path.join(pasta, 'escolhas.json'));
  const arquivo = path.join(ROOT, 'data/countries', pais, 'photos.json');
  const registro = lerSeExistir(arquivo) ?? { places: {}, media: {} };
  const novo = aplicarEscolhas({ registro, lugares, escolhas });
  fs.writeFileSync(arquivo, `${JSON.stringify(novo, null, 1)}\n`, 'utf8');

  const nomes = new Map(lerLugares(pais).map((l) => [l.slug, l.name]));
  const escolhidas = Object.entries(escolhas).filter(([, numero]) => numero !== null);
  const folhas = emGrupos(escolhidas, FOTOS_NA_FOLHA_FINAL).map((grupo, n) => ({
    arquivo: path.join(pasta, `escolhidas-${n + 1}.jpg`),
    blocos: [
      {
        titulo: `Fotos escolhidas: ${pais}, folha ${n + 1}`,
        fotos: grupo.map(([slug, numero]) => ({
          arquivo: `${slug}-${numero}.jpg`,
          legenda: `${nomes.get(slug) ?? slug} — foto de ${novo.places[slug].photoAuthor}, ${novo.places[slug].photoLicense}`,
        })),
      },
    ],
  }));
  await montarFolhas(folhas, path.join(pasta, 'fotos'));
  console.log(`${escolhidas.length} foto(s) gravada(s) em ${path.relative(ROOT, arquivo)}.`);
}

async function main(argv) {
  const { pais, opcoes } = lerArgumentos(argv, {
    pedir: { type: 'boolean' },
    receber: { type: 'boolean' },
    gravar: { type: 'boolean' },
    encerrar: { type: 'boolean' },
    todos: { type: 'boolean' },
    slugs: { type: 'string' },
    'por-lugar': { type: 'string' },
    dias: { type: 'string' },
  });
  const pasta = path.join(ROOT, 'cache/fotos', pais);
  const acoes = ['pedir', 'receber', 'gravar', 'encerrar'].filter((a) => opcoes[a]);
  if (acoes.length !== 1) throw new ErroDeUso('Escolha --pedir, --receber, --gravar ou --encerrar');
  if (opcoes.pedir) return pedir(pais, opcoes);
  if (opcoes.receber) return receber(pais, pasta);
  if (opcoes.gravar) return gravar(pais, pasta);
  pedidoDo(pais);
  gravarJson(PEDIDOS, { pedidos: pedidosDeOutros(pais) });
  console.log('Pedido encerrado. Envie data/pedidos-fotos.json para a main.');
  return 0;
}

executar(import.meta.url, main, { internet: true });
