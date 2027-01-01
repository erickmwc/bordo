#!/usr/bin/env node
/**
 * Situação de todos os guias, lida dos arquivos do projeto (da `main` e dos ramos de trabalho). Não usa IA.
 * É a fonte do painel "Mapa dos guias" e da fila automática (`.claude/skills/fila-automatica/SKILL.md`).
 *
 *   pnpm coleta:situacao                          mostra uma linha por país
 *   pnpm coleta:situacao --saida <pasta>          grava um JSON por país, pronto para o painel
 *   pnpm coleta:situacao --fila "CO:basico,IT"    diz qual é o próximo trabalho da fila
 *   ... --publicar                                com a publicação automática ligada no painel
 *
 * Busca os ramos novos antes de ler; `--sem-buscar` pula isso.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ErroDeUso, ROOT, executar } from './comum.mjs';

/** Onde uma região está. O número só cresce. */
export const PASSOS = [
  'não começou',
  'lista pronta',
  'lugares escolhidos',
  'textos prontos',
  'guia montado',
  'com fotos',
  'no app',
];
const NO_APP = PASSOS.length - 1;
/** País (`IT`) ou estado brasileiro (`BR-AL`). Pastas de ensaio, como `PT-LX`, ficam de fora. */
const CC = /^(?:[A-Z]{2}|BR-[A-Z]{2})$/;
/** Ramo em que a fila trabalha: um por país */
export const ramoDaFila = (cc) => `claude/fila-${cc}`;
/** Alguém mexeu no país há menos disso, fora da fila: a fila espera, para um não atropelar o outro */
const HORAS_OCUPADO = 3;
const COMIDA = new Set(['restaurant', 'cafe', 'bar']);

const nomesDePais = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
const numero = new Intl.NumberFormat('pt-BR');
const plural = (n, um, varios) => `${numero.format(n)} ${n === 1 ? um : varios}`;

/**
 * Junta o que cada ramo sabe de um país: em cada região vale o passo mais adiantado. A divisão que vale
 * é a da primeira fonte que tiver uma (`fontes` vem da mais atual para a mais antiga): região que só
 * existe num ramo velho foi dividida ou renomeada depois. O que está no app fica sempre.
 */
export function juntarRegioes(app, fontes) {
  const divisao = new Set((fontes.find((f) => f.length > 0) ?? []).map((r) => r.id));
  const regioes = new Map(app.map((r) => [r.id, { ...r }]));
  for (const fonte of fontes) {
    for (const r of fonte) {
      if (!divisao.has(r.id) && !regioes.has(r.id)) continue;
      const antes = regioes.get(r.id);
      if (!antes) {
        regioes.set(r.id, { ...r });
        continue;
      }
      const maior = r.passo > antes.passo ? r : antes;
      regioes.set(r.id, {
        ...maior,
        nome: antes.nome !== antes.id ? antes.nome : r.nome,
        escolhidos: Math.max(antes.escolhidos ?? 0, r.escolhidos ?? 0),
      });
    }
  }
  return [...regioes.values()];
}

/** O que falta no guia, em frases curtas. As de país básico dizem o que o completo teria a mais. */
export function pendencias({ nivel, regioes, lugares, fotos, pratos, obras, obrasSemCapa, joias }) {
  if (lugares === 0) return [];
  const noApp = regioes.filter((r) => r.passo === NO_APP);
  const semRegiao = regioes.length - noApp.length;
  const semComida = noApp.filter((r) => !r.restaurantes).length;
  const lista = [];
  if (semRegiao) lista.push(plural(semRegiao, 'região sem lugares', 'regiões sem lugares'));
  if (lugares > fotos) lista.push(plural(lugares - fotos, 'lugar sem foto', 'lugares sem foto'));
  if (nivel === 'basico' && semComida) {
    lista.push(plural(semComida, 'região sem restaurantes', 'regiões sem restaurantes'));
  }
  if (!pratos) lista.push('pratos típicos');
  if (!obras) lista.push('filmes, livros e música');
  else if (obrasSemCapa) lista.push(plural(obrasSemCapa, 'obra sem capa', 'obras sem capa'));
  if (nivel === 'basico' && !joias) lista.push('joias escondidas');
  return lista;
}

/**
 * Próximo trabalho da fila, na ordem dada. Termina a região mais adiantada antes de abrir outra.
 * `publicar` só aparece com a publicação automática ligada; sem ela, a região montada espera o dono
 * e a fila segue para a próxima.
 */
export function proximoTrabalho(fila, guias, { publicar = false } = {}) {
  const pulados = [];
  const montadas = [];
  for (const { cc, nivel } of fila) {
    const guia = guias.find((g) => g.cc === cc);
    if (guia?.ocupado) {
      pulados.push({ cc, motivo: `em uso no ramo ${guia.ocupado}` });
      continue;
    }
    const base = { cc, nome: guia?.nome ?? nomeDoPais(cc), nivel, ramos: guia?.ramos ?? [] };
    if (!guia?.regioes.length) return { acao: 'dividir', ...base, pulados, montadas };
    const faltam = guia.regioes.filter((r) => r.passo < NO_APP);
    const prontas = faltam.filter((r) => r.passo >= NO_APP - 1);
    if (prontas.length > 0) {
      const regioes = prontas.map(({ id, nome }) => ({ id, nome }));
      if (publicar) return { acao: 'publicar', ...base, regioes, pulados, montadas };
      montadas.push({ cc, regioes });
    }
    const abertas = faltam.filter((r) => !prontas.includes(r));
    const regiao = abertas.sort((a, b) => b.passo - a.passo)[0];
    if (regiao) return { acao: 'regiao', ...base, regiao, pulados, montadas };
    if (nivel === 'completo' && guia.nivel !== 'completo') {
      const resto = guia.regioes.find((r) => r.passo === NO_APP && !r.completa);
      if (resto) return { acao: 'completar', ...base, regiao: resto, pulados, montadas };
    }
  }
  return { acao: 'nada', pulados, montadas };
}

export function lerFila(texto) {
  return texto
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [cc, nivel = 'basico'] = item.split(':');
      if (!CC.test(cc) || !['basico', 'completo'].includes(nivel)) {
        throw new ErroDeUso(`--fila: não entendi "${item}". Exemplo: CO:basico,IT:completo`);
      }
      return { cc, nivel };
    });
}

function nomeDoPais(cc) {
  if (!cc.startsWith('BR-')) return nomesDePais.of(cc);
  const estados =
    'AC Acre,AL Alagoas,AP Amapá,AM Amazonas,BA Bahia,CE Ceará,DF Distrito Federal,ES Espírito Santo,GO Goiás,MA Maranhão,MT Mato Grosso,MS Mato Grosso do Sul,MG Minas Gerais,PA Pará,PB Paraíba,PR Paraná,PE Pernambuco,PI Piauí,RJ Rio de Janeiro,RN Rio Grande do Norte,RS Rio Grande do Sul,RO Rondônia,RR Roraima,SC Santa Catarina,SP São Paulo,SE Sergipe,TO Tocantins';
  const achado = estados.split(',').find((e) => e.startsWith(cc.slice(3)));
  return achado?.slice(3) ?? cc;
}

const git = (...argumentos) =>
  execFileSync('git', argumentos, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
const tentar = (fazer, senao) => {
  try {
    return fazer();
  } catch {
    return senao;
  }
};
const texto = (ref, arquivo) => tentar(() => git('show', `${ref}:${arquivo}`), '');
const json = (ref, arquivo) => tentar(() => JSON.parse(texto(ref, arquivo)), null);
const pasta = (ref, caminho) =>
  tentar(() => git('ls-tree', '--name-only', `${ref}:${caminho}`).split('\n').filter(Boolean), []);

/** O que um ramo guarda de um país ainda em trabalho, região por região. */
function regioesDoRamo(ref, cc) {
  const coleta = `data/coleta/${cc}`;
  const guia = `data/countries/${cc}`;
  const nomes = new Map();
  for (const r of json(ref, `${coleta}/regioes.json`)?.regioes ?? []) {
    nomes.set(r.regionId, r.nome);
  }
  for (const r of json(ref, `${guia}/overview.json`)?.regions ?? []) {
    if (!nomes.has(r.id)) nomes.set(r.id, r.name);
  }
  const escolhidos = new Map();
  for (const l of json(ref, `${coleta}/candidatos.json`)?.lugares ?? []) {
    if (!l.pendente) escolhidos.set(l.regionId, (escolhidos.get(l.regionId) ?? 0) + 1);
  }
  const listadas = new Set(
    texto(ref, `${coleta}/lista-resumida.txt`)
      .split('\n')
      .map((linha) => linha.split(' | ')[3]),
  );
  const fatos = pasta(ref, `${coleta}/fatos`);
  const montadas = pasta(ref, `${guia}/regions`);
  const comFoto = json(ref, `${guia}/photos.json`)?.places ?? {};
  return [...nomes].map(([id, nome]) => {
    const r = { id, nome, passo: 0, lugares: 0, fotos: 0, escolhidos: escolhidos.get(id) ?? 0 };
    if (listadas.has(id)) r.passo = 1;
    if (r.escolhidos) r.passo = 2;
    if (fatos.includes(`${id}.json`)) {
      // Texto pela metade continua em "lugares escolhidos": a fila retoma de onde parou
      const escritos = json(ref, `${coleta}/fatos/${id}.json`)?.lugares?.length ?? 0;
      r.escritos = escritos;
      if (escritos >= r.escolhidos * 0.9) r.passo = 3;
    }
    if (montadas.includes(`${id}.json`)) {
      const lugares = json(ref, `${guia}/regions/${id}.json`)?.places ?? [];
      if (lugares.length > 0) {
        r.passo = 4;
        r.lugares = lugares.length;
        r.fotos = lugares.filter((l) => comFoto[l.slug]).length;
        // `null` em photos.json também conta: a foto foi procurada e nenhuma serve
        if (lugares.every((l) => l.slug in comFoto)) r.passo = 5;
      }
    }
    return r;
  });
}

/** O que já está no app, pelo pacote compilado da `main`. */
function doApp(ref, cc) {
  const pacote = json(ref, `apps/web/public/recommendations/${cc}.json`);
  if (!pacote) return null;
  const porRegiao = new Map();
  for (const l of pacote.places) {
    const r = porRegiao.get(l.regionId) ?? {
      id: l.regionId,
      nome: l.regionName ?? l.regionId,
      passo: NO_APP,
      lugares: 0,
      fotos: 0,
      restaurantes: 0,
      joias: 0,
    };
    r.lugares += 1;
    if (l.photoUrl) r.fotos += 1;
    if (COMIDA.has(l.category)) r.restaurantes += 1;
    if (l.gem?.why) r.joias += 1;
    porRegiao.set(l.regionId, r);
  }
  const { overview } = pacote;
  const ordem = overview.regions.map((r) => r.id);
  const obras = overview.culturalMedia ?? [];
  return {
    nome: pacote.countryName,
    pratos: overview.localFoodAndCulture?.length ?? 0,
    obras: obras.length,
    obrasSemCapa: obras.filter((o) => !o.coverUrl).length,
    regioes: [...porRegiao.values()].sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id)),
  };
}

/** Ramos que ainda têm algo de um país fora da `main`, do mais novo para o mais velho. */
function ramosDeTrabalho(principal) {
  const porPais = new Map();
  const ramos = git(
    'for-each-ref',
    '--sort=-committerdate',
    '--format=%(refname:short)',
    'refs/remotes/origin',
  )
    .split('\n')
    .filter((r) => /^origin\/./.test(r) && !/\/(main|publicado|HEAD)$/.test(r));
  for (const ramo of ramos) {
    const base = tentar(() => git('merge-base', ramo, principal).trim(), '');
    if (!base || base === git('rev-parse', ramo).trim()) continue;
    const mudou = git('diff', '--name-only', base, ramo, '--', 'data/coleta', 'data/countries');
    const paises = new Set(
      [...mudou.matchAll(/^data\/(?:coleta|countries)\/([A-Z]{2}(?:-[A-Z]{2})?)\//gm)]
        .map((m) => m[1])
        .filter((cc) => CC.test(cc)),
    );
    for (const arquivo of ['pedido.json', 'pedido-fotos.json']) {
      if (!mudou.includes(`data/coleta/${arquivo}\n`)) continue;
      const pedido = json(ramo, `data/coleta/${arquivo}`);
      for (const cc of pedido?.paises ?? [pedido?.pais]) if (CC.test(cc)) paises.add(cc);
    }
    const quando = git('log', '-1', '--format=%cI', ramo).trim();
    for (const cc of paises) {
      if (!porPais.has(cc)) porPais.set(cc, []);
      porPais.get(cc).push({ ramo, quando });
    }
  }
  return porPais;
}

export function situacao({ agora = new Date(), principal = 'origin/main' } = {}) {
  const indice = json(principal, 'apps/web/public/recommendations/countries-index.json');
  // Antes de ir para a main, o arquivo de níveis só existe na cópia de trabalho
  const decisoes =
    json(principal, 'data/guias.json') ??
    JSON.parse(fs.readFileSync(path.join(ROOT, 'data/guias.json'), 'utf8'));
  const ramos = ramosDeTrabalho(principal);
  const codigos = new Set([
    ...indice.countries.map((c) => c.code),
    ...pasta(principal, 'data/coleta').filter((p) => CC.test(p)),
    ...ramos.keys(),
  ]);
  return [...codigos].map((cc) => {
    const app = doApp(principal, cc);
    const meus = ramos.get(cc) ?? [];
    const completas = decisoes.regioesCompletas[cc] ?? [];
    const nivel = decisoes.niveis[cc] ?? 'basico';
    const daFila = meus.filter(({ ramo }) => ramo === `origin/${ramoDaFila(cc)}`);
    const fontes = [...daFila, { ramo: principal }, ...meus.filter((m) => !daFila.includes(m))];
    const regioes = juntarRegioes(
      app?.regioes ?? [],
      fontes.map(({ ramo }) => regioesDoRamo(ramo, cc)),
    ).map((r) => ({
      ...r,
      completa: r.passo === NO_APP && (nivel === 'completo' || completas.includes(r.id)),
    }));
    const noApp = regioes.filter((r) => r.passo === NO_APP);
    const soma = (campo) => noApp.reduce((total, r) => total + (r[campo] ?? 0), 0);
    const recente = meus.find(
      ({ ramo, quando }) =>
        ramo !== `origin/${ramoDaFila(cc)}` && agora - new Date(quando) < HORAS_OCUPADO * 3_600_000,
    );
    const guia = {
      cc,
      nome: app?.nome ?? nomeDoPais(cc),
      nivel,
      estado: app ? nivel : 'andamento',
      parcial: noApp.length < regioes.length,
      lugares: soma('lugares'),
      fotos: soma('fotos'),
      joias: soma('joias'),
      pratos: app?.pratos ?? 0,
      obras: app?.obras ?? 0,
      obrasSemCapa: app?.obrasSemCapa ?? 0,
      regioes,
      ramos: meus.map(({ ramo }) => ramo.replace('origin/', '')),
      ocupado: recente?.ramo.replace('origin/', '') ?? null,
      mexidoEm: meus[0]?.quando ?? null,
    };
    return { ...guia, pendencias: pendencias(guia), atualizadoEm: agora.toISOString() };
  });
}

async function main() {
  let opcoes;
  try {
    opcoes = parseArgs({
      options: {
        saida: { type: 'string' },
        fila: { type: 'string' },
        publicar: { type: 'boolean' },
        'sem-buscar': { type: 'boolean' },
      },
    }).values;
  } catch (erro) {
    throw new ErroDeUso(erro.message);
  }
  const fila = opcoes.fila === undefined ? null : lerFila(opcoes.fila);
  if (!opcoes['sem-buscar']) {
    // Cópia rasa não sabe de onde cada ramo saiu, e tudo pareceria trabalho novo
    const rasa = git('rev-parse', '--is-shallow-repository').trim() === 'true';
    const todos = '+refs/heads/*:refs/remotes/origin/*';
    git('fetch', '--quiet', '--prune', ...(rasa ? ['--unshallow'] : []), 'origin', todos);
  }
  const guias = situacao();
  if (opcoes.saida) {
    fs.mkdirSync(opcoes.saida, { recursive: true });
    for (const guia of guias) {
      fs.writeFileSync(path.join(opcoes.saida, `${guia.cc}.json`), `${JSON.stringify(guia)}\n`);
    }
  }
  if (fila) {
    console.log(JSON.stringify(proximoTrabalho(fila, guias, opcoes), null, 2));
    return 0;
  }
  for (const g of guias) {
    const prontas = g.regioes.filter((r) => r.passo === NO_APP).length;
    const resto = g.regioes
      .filter((r) => r.passo > 0 && r.passo < NO_APP)
      .map((r) => `${r.nome}: ${PASSOS[r.passo]}`);
    console.log(
      `${g.cc.padEnd(5)} ${g.estado.padEnd(9)} ${prontas}/${g.regioes.length} regiões, ` +
        `${g.lugares} lugares, ${g.fotos} fotos${g.ocupado ? `, em uso (${g.ocupado})` : ''}` +
        `${resto.length ? ` | ${resto.join('; ')}` : ''}`,
    );
  }
  return 0;
}

executar(import.meta.url, main);
