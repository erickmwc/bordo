#!/usr/bin/env node
/**
 * Fotos sem IA, do começo ao fim: procura as candidatas, escolhe e monta a página de revisão.
 *
 *   node scripts/coleta/fotos-programa.mjs <CC> [--todos]   procura e escolhe (só quem não tem registro)
 *   node scripts/coleta/fotos-programa.mjs <CC> --medir     compara com as fotos já escolhidas no olho
 *   node scripts/coleta/fotos-programa.mjs <CC> --aplicar   grava as escolhas em photos.json
 *   node scripts/coleta/fotos-programa.mjs --pedido         roda data/coleta/pedido-fotos.json (GitHub)
 *
 * Resultado em data/coleta/<CC>/fotos/: candidatas.json, escolhas.json, revisar.html e, ao medir,
 * medicao.json e folhas/. Não publica nada. Fotos de fora da Wikimedia só entram como sugestão.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { citesPlace, readRequest, searchPlaces } from '../../servidor/tarefas/candidatas.mjs';
import { USER_AGENT } from '../../servidor/tarefas/fotos.mjs';
import { createWikimedia } from '../../servidor/tarefas/wikimedia.mjs';
import { ROOT, gravarJson, lerJson } from './comum.mjs';
import { REGRAS, escolher, nomeDoArquivo } from './escolher-fotos.mjs';
import { aplicarEscolhas, lerLugares, montarPedido } from './fotos.mjs';

const POR_LUGAR = 6;
const MAX_OPENVERSE = 150;
const PARES_POR_FOLHA = 12;

const pastaDo = (pais) => path.join(ROOT, 'data/coleta', pais, 'fotos');
const lerSeExistir = (arquivo) => (fs.existsSync(arquivo) ? lerJson(arquivo) : null);
const registroDo = (pais) =>
  lerSeExistir(path.join(ROOT, 'data/countries', pais, 'photos.json')) ?? { places: {}, media: {} };

async function baixarMiniatura(url, destino) {
  if (fs.existsSync(destino)) return true;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return false;
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, Buffer.from(await res.arrayBuffer()));
    await sleep(700);
    return true;
  } catch {
    return false;
  }
}

/** Saturação média quase zero = foto em preto e branco. Sem ImageMagick, `null`. */
function pretoEBranco(arquivo) {
  const r = spawnSync(
    'convert',
    [arquivo, '-colorspace', 'HSL', '-channel', 'G', '-separate', '-format', '%[fx:mean]', 'info:'],
    { encoding: 'utf8' },
  );
  const media = r.status === 0 ? Number.parseFloat(r.stdout) : Number.NaN;
  return Number.isFinite(media) ? media < 0.06 : null;
}

const miniatura = (pais, url) =>
  path.join(ROOT, 'cache/fotos', pais, 'programa', `${createHash('sha1').update(url).digest('hex')}.jpg`);

async function marcarCores(pais, lugares) {
  for (const achado of Object.values(lugares)) {
    for (const c of achado.candidatas) {
      if (c.origem !== 'artigo' && !c.citaOLugar) continue;
      const arquivo = miniatura(pais, c.previewUrl);
      if (!(await baixarMiniatura(c.previewUrl, arquivo))) continue;
      c.pretoEBranco = pretoEBranco(arquivo) === true;
      // Só interessa até a primeira que serve
      if (REGRAS.cuidadosa(c)) break;
    }
  }
}

/** Openverse (sem chave): só para quem ficou sem foto, e só como sugestão a conferir. */
async function procurarFora(pedido, semFoto) {
  const sugestoes = {};
  let consultas = 0;
  let parou = null;
  for (const lugar of pedido.places.filter((p) => semFoto.includes(p.slug))) {
    if (consultas >= MAX_OPENVERSE) {
      parou = 'limite diário';
      break;
    }
    const busca = new URLSearchParams({
      q: `${lugar.names[0]} ${lugar.city}`.trim().slice(0, 180),
      license: 'cc0,pdm,by,by-sa',
      page_size: '10',
    });
    consultas += 1;
    try {
      const res = await fetch(`https://api.openverse.org/v1/images/?${busca}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        parou = `HTTP ${res.status}`;
        if ([401, 403, 429].includes(res.status)) break;
        continue;
      }
      const achada = ((await res.json()).results ?? []).find(
        (r) =>
          r.source !== 'wikimedia' &&
          (r.width ?? 0) >= 800 &&
          citesPlace(lugar, `${r.title ?? ''} ${(r.tags ?? []).map((t) => t.name).join(' ')}`),
      );
      if (achada) {
        sugestoes[lugar.slug] = {
          previewUrl: achada.thumbnail ?? achada.url,
          photoUrl: achada.url,
          source: achada.foreign_landing_url,
          photoAuthor: achada.creator ?? '',
          photoLicense: `${achada.license} ${achada.license_version ?? ''}`.trim(),
          titulo: achada.title ?? '',
          banco: achada.source,
        };
      }
    } catch (err) {
      parou = err.message;
    }
    await sleep(3500);
  }
  return { sugestoes, consultas, parou };
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const https = (u) => (/^https:\/\//.test(u ?? '') ? u : '');

export function paginaDeRevisao({ pais, pedido, lugares, escolhas, sugestoes }) {
  const blocos = pedido.places
    .map((lugar) => {
      const nome = lugar.names.at(-1);
      const achado = lugares[lugar.slug]?.candidatas ?? [];
      const opcoes = achado
        .map(
          (c, i) => `<label><input type="radio" name="${esc(lugar.slug)}" value="${i + 1}"${
            escolhas[lugar.slug] === i + 1 ? ' checked' : ''
          }><img loading="lazy" src="${esc(https(c.previewUrl))}" alt=""><a href="${esc(https(c.source))}" target="_blank" rel="noreferrer">${esc(c.photoLicense)}</a></label>`,
        )
        .join('');
      const fora = sugestoes[lugar.slug];
      const google = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${nome} ${lugar.city}`)}`;
      return `<section><h2>${esc(nome)} <small>${esc(lugar.city)}</small></h2><div>${opcoes}
<label class="n"><input type="radio" name="${esc(lugar.slug)}" value="0"${escolhas[lugar.slug] ? '' : ' checked'}>Sem foto</label></div>
<p><a href="${esc(google)}" target="_blank" rel="noreferrer">Ver na internet</a>${
        fora
          ? ` · <a href="${esc(https(fora.source))}" target="_blank" rel="noreferrer">Sugestão de fora da Wikimedia (${esc(fora.photoLicense)})</a>`
          : ''
      }</p></section>`;
    })
    .join('\n');
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fotos ${esc(pais)}</title><style>body{font:15px sans-serif;margin:12px;background:#F6F1E7;color:#111}
div{display:flex;flex-wrap:wrap;gap:8px}label{display:block;width:220px;font-size:12px}img{width:100%;height:150px;object-fit:cover;display:block;border:4px solid transparent}
input:checked+img{border-color:#c4623f}h2{font-size:17px;margin:18px 0 4px}small{color:#666}.n{width:90px}button{position:sticky;top:6px;padding:10px 16px;font-size:15px}</style>
<button id="b">Baixar minhas escolhas</button>
${blocos}
<script>document.getElementById('b').onclick=()=>{const r={};document.querySelectorAll('input:checked').forEach(i=>r[i.name]=Number(i.value)||null);
const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,1)],{type:'application/json'}));a.download='escolhas.json';a.click()}</script></html>`;
}

/** Folhas lado a lado (esquerda: programa; direita: escolhida no olho) para julgar as diferenças. */
async function montarFolhas(pais, pasta, pares) {
  const dir = path.join(pasta, 'folhas');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const vazio = path.join(ROOT, 'cache/fotos', pais, 'vazio.png');
  fs.mkdirSync(path.dirname(vazio), { recursive: true });
  spawnSync('convert', ['-size', '300x200', 'xc:#dddddd', vazio]);
  for (let n = 0; n * PARES_POR_FOLHA < pares.length; n++) {
    const args = [];
    for (const par of pares.slice(n * PARES_POR_FOLHA, (n + 1) * PARES_POR_FOLHA)) {
      for (const [rotulo, url] of [
        [`${par.n} P ${par.slug.slice(0, 30)}`, par.programa],
        [`${par.n} OLHO`, par.olho],
      ]) {
        let arquivo = vazio;
        if (url && (await baixarMiniatura(url, miniatura(pais, url)))) arquivo = miniatura(pais, url);
        args.push('-label', url ? rotulo : `${rotulo} (sem foto)`, arquivo);
      }
    }
    const saida = path.join(dir, `folha-${String(n + 1).padStart(2, '0')}.jpg`);
    const r = spawnSync('montage', [
      '-pointsize',
      '15',
      ...args,
      '-tile',
      '4x',
      '-geometry',
      '300x200+6+6',
      '-quality',
      '70',
      saida,
    ], { encoding: 'utf8' });
    if (r.status !== 0) console.log(`Folha não montada: ${r.stderr || r.error?.message}`);
  }
}

export function medir({ pedido, lugares, registro }) {
  const linhas = [];
  for (const { slug } of pedido.places) {
    const certo = registro.places[slug];
    if (certo === undefined) continue;
    linhas.push({ slug, olho: certo?.photoUrl ?? null });
  }
  const resumo = {};
  for (const regra of Object.keys(REGRAS)) {
    const escolhas = escolher(lugares, regra);
    const r = { igual: 0, outra: 0, faltou: 0, semFotoOsDois: 0, programaPosOlhoNao: 0 };
    for (const { slug, olho } of linhas) {
      const c = escolhas[slug] ? lugares[slug].candidatas[escolhas[slug] - 1] : null;
      if (olho && c) r[nomeDoArquivo(olho) === nomeDoArquivo(c.source) ? 'igual' : 'outra'] += 1;
      else if (olho) r.faltou += 1;
      else if (c) r.programaPosOlhoNao += 1;
      else r.semFotoOsDois += 1;
    }
    resumo[regra] = r;
  }
  const olhoNasCandidatas = linhas.filter(
    ({ slug, olho }) =>
      olho && lugares[slug]?.candidatas.some((c) => nomeDoArquivo(c.source) === nomeDoArquivo(olho)),
  ).length;
  return { lugares: linhas.length, comFotoNoOlho: linhas.filter((l) => l.olho).length, olhoNasCandidatas, resumo, linhas };
}

async function rodar(pais, { todos = false, medirJunto = false } = {}) {
  const inicio = Date.now();
  const registro = registroDo(pais);
  const fichas = lerLugares(pais).filter((l) =>
    medirJunto ? registro.places[l.slug] !== undefined : todos || registro.places[l.slug] === undefined,
  );
  const comPosicao = fichas.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng));
  if (comPosicao.length === 0) return console.log(`${pais}: nenhum lugar para procurar`);
  const bruto = montarPedido({ pais, lugares: comPosicao, porLugar: POR_LUGAR, dias: 5, agora: new Date() });
  const pedido = readRequest(bruto, Date.now());
  if (!pedido) throw new Error(`${pais}: pedido de fotos inválido`);

  const pasta = pastaDo(pais);
  const parcial = path.join(ROOT, 'cache/fotos', pais, 'busca.json');
  const lugares = lerSeExistir(parcial) ?? {};
  const wiki = createWikimedia();
  await searchPlaces({
    wiki,
    request: pedido,
    done: lugares,
    save: async () => gravarJson(parcial, lugares),
    deadline: Date.now() + 100 * 60_000,
  });
  await marcarCores(pais, lugares);

  const escolhas = escolher(lugares);
  const semFoto = Object.keys(escolhas).filter((slug) => escolhas[slug] === null);
  const fora = await procurarFora(pedido, semFoto);

  gravarJson(path.join(pasta, 'candidatas.json'), { lugares, sugestoes: fora.sugestoes });
  gravarJson(path.join(pasta, 'escolhas.json'), escolhas);
  fs.writeFileSync(
    path.join(pasta, 'revisar.html'),
    paginaDeRevisao({ pais, pedido, lugares, escolhas, sugestoes: fora.sugestoes }),
  );
  const resumo = {
    pais,
    lugares: Object.keys(lugares).length,
    comFoto: Object.keys(escolhas).length - semFoto.length,
    consultasWikimedia: wiki.requests,
    openverse: { consultas: fora.consultas, sugestoes: Object.keys(fora.sugestoes).length, parou: fora.parou },
    minutos: Math.round((Date.now() - inicio) / 6000) / 10,
  };
  gravarJson(path.join(pasta, 'resumo.json'), resumo);
  console.log(JSON.stringify(resumo));

  if (medirJunto) {
    const medicao = medir({ pedido, lugares, registro });
    const pares = [];
    for (const { slug, olho } of medicao.linhas) {
      const c = escolhas[slug] ? lugares[slug].candidatas[escolhas[slug] - 1] : null;
      // Só o que o programa poria no app e não é igual ao que foi escolhido no olho
      if (!c || (olho && nomeDoArquivo(olho) === nomeDoArquivo(c.source))) continue;
      pares.push({
        n: pares.length + 1,
        slug,
        programa: c.previewUrl,
        olho: olho?.replace(/\/960px-/, '/500px-').split('?')[0] ?? null,
      });
    }
    gravarJson(path.join(pasta, 'medicao.json'), { ...medicao, pares });
    console.log(JSON.stringify({ pais, ...medicao.resumo }));
    await montarFolhas(pais, pasta, pares);
  }
}

function aplicar(pais) {
  const pasta = pastaDo(pais);
  const { lugares } = lerJson(path.join(pasta, 'candidatas.json'));
  const escolhas = lerJson(path.join(pasta, 'escolhas.json'));
  const arquivo = path.join(ROOT, 'data/countries', pais, 'photos.json');
  const novo = aplicarEscolhas({ registro: registroDo(pais), lugares, escolhas });
  fs.writeFileSync(arquivo, `${JSON.stringify(novo, null, 1)}\n`, 'utf8');
  console.log(`${Object.values(escolhas).filter(Boolean).length} foto(s) em ${path.relative(ROOT, arquivo)}`);
}

async function main(args) {
  if (args.includes('--pedido')) {
    const { paises, medir: medirJunto = false } = lerJson(path.join(ROOT, 'data/coleta/pedido-fotos.json'));
    let falhas = 0;
    for (const pais of paises) {
      if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(pais)) throw new Error('País inválido no pedido');
      try {
        await rodar(pais, { medirJunto });
      } catch (err) {
        falhas += 1;
        console.log(`${pais}: ${err.message}`);
      }
    }
    if (falhas) process.exitCode = 1;
    return;
  }
  const pais = args.find((a) => /^[A-Z]{2}(-[A-Z]{2})?$/.test(a));
  if (!pais) throw new Error('Informe o código do país. Exemplo: node scripts/coleta/fotos-programa.mjs ME');
  if (args.includes('--aplicar')) return aplicar(pais);
  await rodar(pais, { todos: args.includes('--todos'), medirJunto: args.includes('--medir') });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'scripts/coleta/fotos-programa.mjs')) {
  await main(process.argv.slice(2));
}
