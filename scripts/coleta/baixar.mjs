#!/usr/bin/env node
/**
 * Baixa as páginas de cada candidato e guarda só o texto em `cache/coleta/<CC>/<slug>/<n>.txt`
 * (fora do git). O resumo vai para `data/coleta/<CC>/paginas-status.json`.
 *
 * Uso: pnpm coleta:baixar <CC> [--regiao <id>] [--lote piloto] [--refazer] [--pasta <ensaio>]
 *
 * Página já baixada hoje não é pedida de novo; `--refazer` baixa tudo outra vez. Respeita o
 * `robots.txt`, espera entre pedidos ao mesmo site e não contorna bloqueio, login nem captcha.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  ErroDeUso,
  ROOT,
  detalharErro,
  executar,
  gravarJson,
  hojeLocal,
  lerArgumentos,
  lerCandidatos,
  lerCopias,
  lerJson,
  montarCopia,
  pausa,
  redeBloqueou,
} from './comum.mjs';
import { lerRobots, robotsPermite } from './robots.mjs';
import { decodificar, htmlParaTexto, pdfParaTexto } from './texto.mjs';
import { USER_AGENT as AGENTE_DA_WIKIMEDIA } from './wikipedia.mjs';

const AGENTE = 'ColetaGuia';
const USER_AGENT = `Mozilla/5.0 (compatible; ${AGENTE}/1.0)`;
const PAUSA_MS = Number(process.env.COLETA_PAUSA_MS ?? 2000);
const TEMPO_LIMITE_MS = 30_000;
const TAMANHO_MAXIMO = 20 * 1024 * 1024;
const SITES_AO_MESMO_TEMPO = 4;
/** Com menos texto que isto, a página pode depender de JavaScript: vale abrir no navegador */
const TEXTO_CURTO = 400;
const TEXTO_VAZIO = 60;
/** Google Maps, TripAdvisor e guias cujos termos proíbem a coleta */
const FONTES_PROIBIDAS =
  /(^|\.)(tripadvisor\.[a-z.]+|lonelyplanet\.com|ricksteves\.com|dk\.com|maps\.app\.goo\.gl|maps\.google\.[a-z.]+)$|^(www\.)?google\.[a-z.]+\/maps/;

export const ESTADOS = {
  abriu: 'abriu',
  vazia: 'vazia',
  recusada: 'recusada pelo site',
  bloqueada: 'bloqueada pela rede deste ambiente',
  falhou: 'não existe ou site fora do ar',
};

/** Fim de uma tentativa sem texto: `estado` é uma chave de `ESTADOS`. */
class SemPagina extends Error {
  constructor(estado, motivo) {
    super(motivo);
    this.estado = estado;
  }
}

function traduzirErroDeRede(erro) {
  if (erro instanceof SemPagina) return erro;
  const detalhe = detalharErro(erro);
  if (redeBloqueou(detalhe)) {
    return new SemPagina('bloqueada', 'o site não está na lista liberada deste ambiente');
  }
  if (/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED/.test(detalhe)) {
    return new SemPagina('falhou', 'o endereço do site não foi encontrado');
  }
  if (/timeout|aborted|ETIMEDOUT/i.test(detalhe)) {
    return new SemPagina('falhou', 'o site demorou demais para responder');
  }
  return new SemPagina('falhou', `falha de conexão: ${detalhe.split('\n')[0].slice(0, 120)}`);
}

function conferirResposta(status, headers) {
  if (headers['cf-mitigated'] === 'challenge') {
    throw new SemPagina('recusada', 'o site pede uma verificação contra robôs');
  }
  if ([401, 403, 407, 429, 451].includes(status)) {
    throw new SemPagina('recusada', `o site recusou o pedido (erro ${status})`);
  }
  if (status >= 400) throw new SemPagina('falhou', `o site respondeu com erro ${status}`);
}

function conferirDesafio(texto) {
  if (
    /^(?:just a moment|attention required|access denied)/i.test(texto) ||
    (texto.length < TEXTO_CURTO &&
      /captcha|verify you are (?:a )?human|are you a robot/i.test(texto))
  ) {
    throw new SemPagina('recusada', 'o site pede uma verificação contra robôs');
  }
}

function conferirLogin(pedida, final) {
  const login = /\/(?:log-?in|sign-?in|prijava|auth)(?:[/.?]|$)/i;
  if (login.test(final) && !login.test(pedida)) {
    throw new SemPagina('recusada', 'o site pede login');
  }
}

/** A Wikimedia recusa quem não diz um contato */
const WIKIMEDIA = /(^|\.)(wikipedia|wikivoyage|wikimedia|wikidata)\.org$/;

async function pedir(url) {
  const resposta = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    headers: {
      'User-Agent': WIKIMEDIA.test(new URL(url).hostname) ? AGENTE_DA_WIKIMEDIA : USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5',
      'Accept-Language': 'en,pt;q=0.8,*;q=0.5',
    },
  });
  return resposta;
}

/** Endereço `http://` é tentado antes em `https://`, que é o que a rede deste ambiente aceita. */
async function pedirComHttps(url) {
  if (!url.startsWith('http://')) return { resposta: await pedir(url), url };
  const seguro = url.replace('http://', 'https://');
  try {
    return { resposta: await pedir(seguro), url: seguro };
  } catch (erro) {
    if (traduzirErroDeRede(erro).estado === 'bloqueada') throw erro;
    return { resposta: await pedir(url), url };
  }
}

async function lerCorpo(resposta) {
  const partes = [];
  let total = 0;
  for await (const parte of resposta.body ?? []) {
    total += parte.length;
    if (total > TAMANHO_MAXIMO) throw new SemPagina('falhou', 'o arquivo é grande demais');
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

const robotsPorSite = new Map();

function robotsDe(url) {
  const { origin } = new URL(url);
  if (!robotsPorSite.has(origin)) robotsPorSite.set(origin, buscarRobots(origin));
  return robotsPorSite.get(origin);
}

async function buscarRobots(origin) {
  let url = `${origin}/robots.txt`;
  for (let salto = 0; salto < 5; salto++) {
    const passo = await pedirComHttps(url);
    const { status, headers } = passo.resposta;
    if (status >= 300 && status < 400 && headers.get('location')) {
      await passo.resposta.body?.cancel();
      url = new URL(headers.get('location'), passo.url).href;
      continue;
    }
    if (status >= 500) throw new SemPagina('falhou', `robots.txt respondeu com erro ${status}`);
    const corpo = status === 200 ? (await lerCorpo(passo.resposta)).toString('utf8') : '';
    if (status !== 200) await passo.resposta.body?.cancel();
    // Site que devolve a página inicial no lugar do arquivo não tem regras
    return lerRobots(/^\s*</.test(corpo) ? '' : corpo, AGENTE);
  }
  return lerRobots('', AGENTE);
}

const ultimoPedido = new Map();

/** Confere o robots.txt e espera a vez de pedir de novo ao mesmo site. */
async function aguardarVez(url) {
  const { host } = new URL(url);
  const robots = await robotsDe(url);
  if (!robotsPermite(robots, url)) {
    throw new SemPagina('recusada', 'o robots.txt do site não permite abrir esta página');
  }
  const intervalo = Math.max(PAUSA_MS, robots.intervaloS * 1000);
  const espera = (ultimoPedido.get(host) ?? 0) + intervalo - Date.now();
  if (espera > 0) await pausa(espera);
  ultimoPedido.set(host, Date.now());
}

async function buscarPagina(pedida) {
  let url = pedida;
  let repetiu = false;
  for (let salto = 0; salto < 10; salto++) {
    await aguardarVez(url);
    const passo = await pedirComHttps(url);
    const { status, headers } = passo.resposta;
    if (status >= 300 && status < 400 && headers.get('location')) {
      await passo.resposta.body?.cancel();
      url = new URL(headers.get('location'), passo.url).href;
      if (!/^https?:/.test(url)) throw new SemPagina('falhou', 'a página leva a outro aplicativo');
      conferirLogin(pedida, url);
      continue;
    }
    if ((status === 429 || status >= 500) && !repetiu) {
      repetiu = true;
      await passo.resposta.body?.cancel();
      await pausa(Math.min(60_000, (Number(headers.get('retry-after')) || 0) * 1000));
      continue;
    }
    conferirResposta(status, Object.fromEntries(headers));
    const corpo = await lerCorpo(passo.resposta);
    return { final: passo.url, corpo, tipo: headers.get('content-type') ?? '' };
  }
  throw new SemPagina('falhou', 'a página fica redirecionando sem parar');
}

let navegador = null;

function abrirNavegador() {
  navegador ??= (async () => {
    // O Playwright do ambiente combina com o navegador instalado; o do projeto é a reserva
    const tentativas = [
      [import.meta.url, 'playwright'],
      [path.join(ROOT, 'apps/web/package.json'), '@playwright/test'],
    ];
    for (const [origem, pacote] of tentativas) {
      try {
        return await createRequire(origem)(pacote).chromium.launch();
      } catch {
        // tenta o próximo
      }
    }
    throw new SemPagina('vazia', 'a página depende de JavaScript e o navegador não abriu');
  })();
  return navegador;
}

async function lerComNavegador(url, pedida) {
  const contexto = await (await abrirNavegador()).newContext({ userAgent: USER_AGENT });
  try {
    await aguardarVez(url);
    const aba = await contexto.newPage();
    const resposta = await aba.goto(url, { waitUntil: 'load', timeout: TEMPO_LIMITE_MS });
    if (resposta) conferirResposta(resposta.status(), resposta.headers());
    await aba.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    conferirLogin(pedida, aba.url());
    return htmlParaTexto(await aba.content());
  } finally {
    await contexto.close();
  }
}

async function baixarPagina(url) {
  try {
    if (!URL.canParse(url) || !/^https?:/.test(url)) {
      throw new SemPagina('falhou', 'o endereço está escrito errado');
    }
    const { host, pathname } = new URL(url);
    if (FONTES_PROIBIDAS.test(host) || FONTES_PROIBIDAS.test(host + pathname)) {
      throw new SemPagina('recusada', 'este site não pode ser usado como fonte');
    }

    const { final, corpo, tipo } = await buscarPagina(url);
    if (/application\/pdf/i.test(tipo) || corpo.subarray(0, 5).toString('latin1') === '%PDF-') {
      const texto = await pdfParaTexto(corpo).catch((erro) => {
        throw new SemPagina('falhou', erro.message);
      });
      if (texto.length < TEXTO_VAZIO) throw new SemPagina('vazia', 'o PDF só tem imagens');
      return { estado: 'abriu', via: 'pdf', final, texto };
    }
    if (tipo && !/html|xml|text\/plain/i.test(tipo)) {
      throw new SemPagina('falhou', `não é uma página de texto (${tipo.split(';')[0]})`);
    }

    const conteudo = decodificar(corpo, tipo);
    let texto = /text\/plain/i.test(tipo) ? conteudo.trim() : htmlParaTexto(conteudo);
    let via = 'pagina';
    conferirDesafio(texto);
    if (texto.length < TEXTO_CURTO && !/text\/plain/i.test(tipo)) {
      try {
        const montado = await lerComNavegador(final, url);
        conferirDesafio(montado);
        if (montado.length > texto.length) [texto, via] = [montado, 'navegador'];
      } catch (erro) {
        // Se a página já tinha algum texto, ele vale mesmo sem o navegador
        const problema = traduzirErroDeRede(erro);
        if (texto.length < TEXTO_VAZIO || problema.estado === 'recusada') throw problema;
      }
    }
    if (texto.length < TEXTO_VAZIO) throw new SemPagina('vazia', 'a página não tem texto');
    return { estado: 'abriu', via, final, texto };
  } catch (erro) {
    const { estado, message } = traduzirErroDeRede(erro);
    return { estado, motivo: message };
  }
}

/** Uma fila por site, alguns sites ao mesmo tempo. */
async function baixarTudo(urls, aoTerminar) {
  const filas = new Map();
  for (const url of urls) {
    const site = URL.canParse(url) ? new URL(url).host.replace(/^www\./, '') : '';
    filas.set(site, [...(filas.get(site) ?? []), url]);
  }
  const pendentes = [...filas.values()];
  const trabalhar = async () => {
    for (let fila = pendentes.shift(); fila; fila = pendentes.shift()) {
      for (const url of fila) aoTerminar(url, await baixarPagina(url));
    }
  };
  try {
    await Promise.all(Array.from({ length: SITES_AO_MESMO_TEMPO }, trabalhar));
  } finally {
    await navegador?.then((aberto) => aberto.close()).catch(() => {});
  }
}

function escolherLugares(lugares, { regiao, lote }) {
  if (lote !== undefined && lote !== 'piloto') {
    throw new ErroDeUso(`Lote desconhecido: "${lote}". O único lote é "piloto"`);
  }
  if (regiao !== undefined && !lugares.some((l) => l.regionId === regiao)) {
    const regioes = [...new Set(lugares.map((l) => l.regionId))].join(', ');
    throw new ErroDeUso(`Região desconhecida: "${regiao}". Existem: ${regioes}`);
  }
  const escolhidos = lugares.filter(
    (l) => (!regiao || l.regionId === regiao) && (!lote || l.piloto === true),
  );
  if (escolhidos.length === 0) throw new ErroDeUso('Nenhum lugar com essa escolha');
  return escolhidos;
}

async function main(argv) {
  const { pais, pasta, cache, opcoes } = lerArgumentos(argv, {
    regiao: { type: 'string' },
    lote: { type: 'string' },
    refazer: { type: 'boolean', default: false },
  });
  const { dados } = lerCandidatos({ pais, pasta });
  const lugares = escolherLugares(dados.lugares, opcoes);
  const hoje = hojeLocal();
  const chave = (slug, url) => `${slug} ${url}`;

  const arquivoStatus = path.join(pasta, 'paginas-status.json');
  const anterior = fs.existsSync(arquivoStatus) ? lerJson(arquivoStatus).paginas : [];
  const status = new Map(anterior.map((p) => [chave(p.slug, p.url), p]));

  // A mesma página pode servir a vários lugares: um pedido só
  const pedidos = new Map();
  let reaproveitadas = 0;
  for (const { slug, paginas = [] } of lugares) {
    const copias = lerCopias(cache, slug);
    fs.rmSync(path.join(cache, slug), { recursive: true, force: true });
    paginas.forEach(({ url, tipo }, i) => {
      const destino = path.join(cache, slug, `${i + 1}.txt`);
      const copia = copias.find((c) => c.url === url && c.data === hoje);
      if (copia && !opcoes.refazer && status.get(chave(slug, url))?.estado === 'abriu') {
        fs.mkdirSync(path.dirname(destino), { recursive: true });
        const { final } = status.get(chave(slug, url));
        fs.writeFileSync(
          destino,
          montarCopia({ url, data: hoje, final, texto: copia.texto.trimEnd() }),
        );
        reaproveitadas++;
        return;
      }
      pedidos.set(url, [...(pedidos.get(url) ?? []), { slug, tipo, destino }]);
    });
  }

  await baixarTudo(pedidos.keys(), (url, { estado, motivo, via, final, texto }) => {
    for (const { slug, tipo, destino } of pedidos.get(url)) {
      if (estado === 'abriu') {
        fs.mkdirSync(path.dirname(destino), { recursive: true });
        fs.writeFileSync(destino, montarCopia({ url, data: hoje, final, texto }), 'utf8');
      }
      status.set(chave(slug, url), {
        slug,
        url,
        tipo,
        estado,
        ...(motivo ? { motivo } : {}),
        ...(via ? { via, caracteres: texto.length } : {}),
        ...(final && final !== url ? { final } : {}),
        data: hoje,
      });
      console.log(`${ESTADOS[estado].padEnd(35)} ${slug}  ${url}${motivo ? `  (${motivo})` : ''}`);
    }
  });

  // Na ordem dos candidatos, sem as páginas que saíram da lista
  const paginas = dados.lugares.flatMap((l) =>
    (l.paginas ?? []).map((p) => status.get(chave(l.slug, p.url))).filter(Boolean),
  );
  const contar = (lista) =>
    Object.fromEntries(
      Object.keys(ESTADOS).map((e) => [e, lista.filter((p) => p.estado === e).length]),
    );
  gravarJson(arquivoStatus, { pais, atualizadoEm: hoje, resumo: contar(paginas), paginas });

  const slugs = new Set(lugares.map((l) => l.slug));
  const destaVez = contar(paginas.filter((p) => slugs.has(p.slug)));
  const semPagina = lugares.filter((l) => !l.paginas?.length).map((l) => l.slug);
  console.log(`\n${lugares.length} lugar(es):`);
  for (const [estado, total] of Object.entries(destaVez)) {
    console.log(`  ${ESTADOS[estado]}: ${total}`);
  }
  if (reaproveitadas > 0) console.log(`  (${reaproveitadas} já tinham sido baixadas hoje)`);
  if (semPagina.length > 0) console.log(`  sem nenhuma página na lista: ${semPagina.join(', ')}`);
}

executar(import.meta.url, main, { internet: true });
