#!/usr/bin/env node
/**
 * Tira lugares de um guia e anota o motivo, para a conferência não os pedir de volta.
 *
 * Uso: pnpm coleta:tirar <CC> --lista <arquivo.json>
 *   [{ "slugs": ["minca"], "motivo": "povoado sem atração própria" }]
 *
 * Mexe em `data/countries/<CC>/` (regiões e fotos) e em `data/coleta/<CC>/` (candidatos, fatos e
 * recusados). Com `"faltaFonte": true`, o motivo vai para `faltaram.json`: o lugar vale a visita e
 * pode voltar quando alguém achar a fonte. Depois, rode `pnpm country:build <CC> --offline`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ErroDeUso, ROOT, executar, juntarNumeros, lerArgumentos, lerJson } from './comum.mjs';

/** Regrava com o recuo que o arquivo já tinha, para a mudança mostrar só o que saiu. */
export function regravar(arquivo, mudar) {
  if (!fs.existsSync(arquivo)) return;
  const antes = fs.readFileSync(arquivo, 'utf8');
  const dados = JSON.parse(antes);
  mudar(dados);
  const recuo = antes.match(/^[{[]\r?\n( +)/)?.[1].length ?? 0;
  let depois = JSON.stringify(dados, null, recuo);
  // `gravarJson` deixa listas de números numa linha só
  if (/\[-?\d/.test(antes)) depois = juntarNumeros(depois);
  fs.writeFileSync(arquivo, depois + (antes.endsWith('\n') ? '\n' : ''));
}

const jsons = (pasta) =>
  fs.existsSync(pasta)
    ? fs.readdirSync(pasta).filter((n) => n.endsWith('.json')).map((n) => path.join(pasta, n))
    : [];

export function tirar({ pais, guia, coleta, lista }) {
  const motivos = new Map(lista.flatMap((m) => m.slugs.map((slug) => [slug, m])));
  const nomes = new Map();
  const fica = (l) => !motivos.has(l.slug);

  for (const arquivo of [path.join(guia, 'full.json'), ...jsons(path.join(guia, 'regions'))]) {
    regravar(arquivo, (dados) => {
      for (const l of dados.places ?? []) if (!fica(l)) nomes.set(l.slug, l.name);
      dados.places = (dados.places ?? []).filter(fica);
      for (const l of dados.places) {
        const pares = l.logistics?.pairWellWithSlugs;
        if (pares) l.logistics.pairWellWithSlugs = pares.filter((slug) => !motivos.has(slug));
      }
    });
  }
  const semGuia = [...motivos.keys()].filter((slug) => !nomes.has(slug));
  regravar(path.join(guia, 'photos.json'), (dados) => {
    for (const slug of nomes.keys()) delete dados.places?.[slug];
  });
  for (const arquivo of [path.join(coleta, 'candidatos.json'), ...jsons(path.join(coleta, 'fatos'))]) {
    regravar(arquivo, (dados) => {
      dados.lugares = (dados.lugares ?? []).filter(fica);
      for (const { editorial } of dados.lugares) {
        if (editorial?.combinaCom) {
          editorial.combinaCom = editorial.combinaCom.filter((slug) => !motivos.has(slug));
        }
      }
    });
  }
  for (const [nome, falta] of [
    ['recusados', false],
    ['faltaram', true],
  ]) {
    const novos = [...nomes]
      .filter(([slug]) => Boolean(motivos.get(slug).faltaFonte) === falta)
      .map(([slug, name]) => ({ slug, name, motivo: motivos.get(slug).motivo }));
    if (novos.length === 0) continue;
    const arquivo = path.join(coleta, `${nome}.json`);
    if (!fs.existsSync(arquivo)) {
      fs.mkdirSync(coleta, { recursive: true });
      fs.writeFileSync(arquivo, `${JSON.stringify({ pais, [nome]: [] }, null, 2)}\n`);
    }
    regravar(arquivo, (dados) => (dados[nome] ?? dados.lugares).push(...novos));
  }
  return { tirados: nomes.size, semGuia };
}

async function main(argv) {
  const { pais, pasta, opcoes } = lerArgumentos(argv, { lista: { type: 'string' } });
  if (!opcoes.lista) throw new ErroDeUso('Falta --lista <arquivo.json>');
  const { tirados, semGuia } = tirar({
    pais,
    guia: path.join(ROOT, 'data/countries', pais),
    coleta: pasta,
    lista: lerJson(path.resolve(opcoes.lista)),
  });
  console.log(`${pais}: ${tirados} lugar(es) tirados.`);
  if (semGuia.length > 0) console.log(`Não estavam no guia: ${semGuia.join(', ')}`);
  return semGuia.length > 0 ? 1 : 0;
}

executar(import.meta.url, main);
