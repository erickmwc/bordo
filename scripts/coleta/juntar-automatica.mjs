#!/usr/bin/env node
/**
 * Junta a lista automática ao guia do app: grava `data/countries/<CC>/automatic.json` com os lugares
 * que a curadoria ainda não tem, já em português. O `country:build` põe esses depois dos curados.
 * Só contas, sem internet.
 *
 * Uso: node scripts/coleta/juntar-automatica.mjs <CC>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { lerCercas } from './cercas.mjs';
import { ErroDeUso, ROOT, distanciaM, executar, gravarJson, lerJson, semAcento } from './comum.mjs';

/** Mesmo ponto e uma palavra em comum no nome: é o mesmo lugar */
const PERTO_M = 200;
/** Até aqui o lugar é "de" uma cidade; mais longe, fica como passeio a partir da cidade-base */
const DA_CIDADE_M = 40_000;

const normal = (texto) =>
  semAcento(String(texto ?? ''))
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const GENERICAS = new Set(
  'parque nacional museo museu plaza praca iglesia igreja catedral teatro palacio lago cerro reserva natural centro casa monumento provincial municipal ciudad cidade santa santo argentina buenos aires'.split(
    ' ',
  ),
);
const palavras = (texto) =>
  normal(texto)
    .split(' ')
    .filter((p) => p.length > 3 && !GENERICAS.has(p));

/** A frase traduzida é procurada pela mesma chave que `traduzir.py` calcula. */
export const chaveDaFrase = (frase, idioma) =>
  crypto.createHash('sha1').update(`${idioma}|${frase}`).digest('hex').slice(0, 16);

export function textoEmPortugues(lugar, traducoes) {
  if (lugar.idioma === 'pt') return lugar.texto;
  const partes = (lugar.frases ?? []).map((f) => traducoes[chaveDaFrase(f, lugar.idioma)]);
  return partes.length > 0 && partes.every(Boolean) ? partes.join(' ') : null;
}

/** O lugar já está na curadoria? */
export function jaCurado(lugar, curados) {
  const nomes = new Set([lugar.nome, ...(lugar.nomes ?? [])].map(normal).filter(Boolean));
  const minhas = new Set([lugar.nome, ...(lugar.nomes ?? [])].flatMap(palavras));
  return curados.some((c) => {
    if (c.slug === lugar.slug) return true;
    const dele = [c.name, c.localName, c.wikipediaTitle].filter(Boolean);
    if (dele.map(normal).some((n) => nomes.has(n))) return true;
    return distanciaM(c, lugar) <= PERTO_M && dele.flatMap(palavras).some((p) => minhas.has(p));
  });
}

const centro = ([s, w, n, e]) => ({ lat: (s + n) / 2, lng: (w + e) / 2 });
const dentro = ({ lat, lng }, [s, w, n, e]) => lat >= s && lat <= n && lng >= w && lng <= e;

/** Cidade do lugar, no mesmo formato dos curados: cidade-base da região e a cidade onde fica. */
export function cidadeDoLugar(lugar, base, cidades) {
  const daBase = cidades.find((c) => c.nome === base);
  let city = base;
  if (!daBase?.caixas.some((caixa) => dentro(lugar, caixa))) {
    const perto = cidades
      .flatMap((c) =>
        c.caixas.map((caixa) => ({ nome: c.nome, m: distanciaM(lugar, centro(caixa)) })),
      )
      .sort((a, b) => a.m - b.m)[0];
    if (perto && perto.m <= DA_CIDADE_M) city = perto.nome;
  }
  const km = daBase ? Math.round(distanciaM(lugar, centro(daBase.caixas[0])) / 1000) : 0;
  const fora = city !== base || km > DA_CIDADE_M / 1000;
  return { city, baseCity: base, isOutsideBaseCity: fora, distanceFromBaseKm: fora ? km : 0 };
}

/** Para o dono ler: 60 lugares espalhados pela lista, já em português. */
export function textoDaAmostra(prontos, quantos = 60) {
  const passo = Math.max(1, prontos.length / quantos);
  const escolhidos = Array.from(
    { length: Math.min(quantos, prontos.length) },
    (_, i) => prontos[Math.floor(i * passo)],
  );
  return [
    '# Amostra da lista automática, em português',
    '',
    'Textos: Wikipédia (CC BY-SA 4.0). Os marcados com "traduzido" passaram por um tradutor automático.',
    '',
    ...escolhidos.flatMap((p) => [
      `## ${p.name}`,
      '',
      [p.city, p.highlight ? 'citado em guia' : null, p.textTranslated ? 'traduzido' : null]
        .filter(Boolean)
        .join(' · '),
      '',
      p.summary,
      '',
      `[artigo](${p.wikipediaUrl})`,
      '',
    ]),
  ].join('\n');
}

const maisComum = (valores) => {
  const n = new Map();
  for (const v of valores) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/** A categoria "village" no app quer dizer povoado; bairro não é */
const categoria = (l) => (l.categoria === 'village' ? 'attraction' : l.categoria);

export function montarAutomaticos({ lugares, traducoes, curados, cercas }) {
  const prontos = [];
  const contagem = { jaNaCuradoria: 0, semTraducao: 0, semCidadeBase: 0 };
  for (const lugar of lugares) {
    if (jaCurado(lugar, curados)) {
      contagem.jaNaCuradoria += 1;
      continue;
    }
    const texto = textoEmPortugues(lugar, traducoes);
    if (!texto) {
      contagem.semTraducao += 1;
      continue;
    }
    const base = maisComum(
      curados.filter((c) => c.regionId === lugar.regionId).map((c) => c.baseCity ?? c.city),
    );
    if (!base) {
      contagem.semCidadeBase += 1;
      continue;
    }
    const cidades = Object.entries(cercas?.regioes?.[lugar.regionId]?.cidades ?? {}).map(
      ([nome, c]) => ({ nome: nome.replace(/\s*\(.*\)$/, ''), caixas: c.caixas }),
    );
    prontos.push({
      slug: lugar.slug,
      name: lugar.nome,
      regionId: lugar.regionId,
      ...cidadeDoLugar(lugar, base, cidades),
      category: categoria(lugar),
      lat: lugar.lat,
      lng: lugar.lng,
      summary: texto,
      textTranslated: lugar.idioma !== 'pt',
      highlight: Boolean(lugar.destaque),
      languages: lugar.idiomas ?? 0,
      wikipediaUrl: lugar.fonte,
    });
  }
  return { prontos, contagem };
}

async function main([pais]) {
  if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(pais ?? '')) {
    throw new ErroDeUso('Diga o código do país, como AR ou BR-AL');
  }
  const lista = path.join(ROOT, 'data/coleta', pais, 'lista-automatica');
  const guia = path.join(ROOT, 'data/countries', pais);
  const curados = fs
    .readdirSync(path.join(guia, 'regions'))
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => lerJson(path.join(guia, 'regions', f)).places ?? []);
  const traducoes = path.join(lista, 'traducoes.json');
  const { prontos, contagem } = montarAutomaticos({
    lugares: lerJson(path.join(lista, 'lugares.json')).lugares,
    traducoes: fs.existsSync(traducoes) ? lerJson(traducoes) : {},
    curados,
    cercas: lerCercas(pais),
  });
  gravarJson(path.join(guia, 'automatic.json'), { countryCode: pais, places: prontos });
  fs.writeFileSync(path.join(lista, 'amostra-pt.md'), textoDaAmostra(prontos));
  console.log(`${prontos.length} lugares automáticos no guia`, contagem);
  return 0;
}

executar(import.meta.url, main);
