/**
 * Trava da montagem do guia: nada de texto vazio e, no guia básico, nada de lugar genérico. Bairro e
 * povoado passam pelos parâmetros de `faltaNaArea`; ilha e o resto só entram com `porqueEntra`, o que
 * se vê ali, numa frase. Regra em `AGENTS.md`, "O que entra no guia básico".
 * As joias escondidas já trazem o motivo em `gem.why`.
 */
import { distanciaM } from './comum.mjs';

const TEXTO_VAZIO = /descrit[oa] na fonte consultada|explorar além dos pontos principais/i;
const NOME_GENERICO = /^(bairro|barrio|ilha|isla|isola|île|island|ilhota|povoado|vila de)\b/iu;
const COMECO_GENERICO =
  /^(?:(?:é|um|uma|o|a|pequen[oa]|antig[oa]|grande|principal|tradicional) )*(bairro|povoado|povoação|vilarejo|vila|aldeia|cidade|localidade|município|capital d[oae]|zona|região)(?![\p{L}])/iu;

const EH_BAIRRO = /^(?:bairro|barrio)(?![\p{L}])/iu;
const COMECO_DE_BAIRRO = /^(?:(?:é|um|uma|o|a|antig[oa]|tradicional) )*bairro(?![\p{L}])/iu;

/** Até onde se vai a pé num passeio pelo bairro, e quantas atrações fazem um passeio. */
const A_PE_KM = 1.5;
const ATRACOES_MINIMAS = 3;
const COMER = new Set(['restaurant', 'cafe']);

const escrito = (texto) => typeof texto === 'string' && texto.trim() !== '';

/**
 * Parâmetros de bairro e povoado, em `area: { tipo, rua, historia, fama }`, cada um com o fato que a
 * fonte confirma. As atrações a pé são contadas aqui, pelas posições do próprio guia.
 * - Bairro: o que se vê na rua, fama, e mais história ou 3 atrações a pé.
 * - Povoado: o que se vê na rua, e mais fama, história ou 3 atrações a pé.
 */
export function faltaNaArea(lugar, lugares) {
  const { tipo, rua, historia, fama } = lugar.area ?? {};
  if (tipo !== 'bairro' && tipo !== 'povoado') return ['a ficha "area", com o tipo'];
  const perto = lugares.filter(
    (l) =>
      l.slug !== lugar.slug &&
      l.category !== 'village' &&
      !COMER.has(l.category) &&
      distanciaM(l, lugar) <= A_PE_KM * 1000,
  ).length;
  const conteudo = escrito(historia) || perto >= ATRACOES_MINIMAS;
  const falta = [];
  if (!escrito(rua)) falta.push('o que se vê só de andar na rua');
  if (tipo === 'bairro' && !escrito(fama)) falta.push('fama');
  if (tipo === 'bairro' && !conteudo) falta.push('história ou 3 atrações a pé');
  if (tipo === 'povoado' && !conteudo && !escrito(fama)) {
    falta.push('fama, história ou 3 atrações a pé');
  }
  return falta;
}

/** Motivo de o lugar não poder entrar, ou `null`. */
export function problemaDoLugar(lugar, { basico, lugares = [] }) {
  const texto = lugar.summary ?? '';
  if (!texto.trim()) return 'sem texto';
  if (TEXTO_VAZIO.test(texto) || TEXTO_VAZIO.test(lugar.practicalTips ?? '')) {
    return 'texto vazio, que não diz nada do lugar';
  }
  if (!basico || lugar.gem?.why) return null;
  const ehArea =
    lugar.category === 'village' || EH_BAIRRO.test(lugar.name) || COMECO_DE_BAIRRO.test(texto);
  if (ehArea) {
    const falta = faltaNaArea(lugar, lugares);
    return falta.length > 0 ? `bairro ou povoado sem ${falta.join('; sem ')}` : null;
  }
  if ((NOME_GENERICO.test(lugar.name) || COMECO_GENERICO.test(texto)) && !escrito(lugar.porqueEntra)) {
    return 'ilha, cidade ou lugar genérico sem "porqueEntra"';
  }
  return null;
}

export function conferirGenericos(lugares, { basico }) {
  return lugares.flatMap((lugar) => {
    const motivo = problemaDoLugar(lugar, { basico, lugares });
    return motivo ? [{ slug: lugar.slug, name: lugar.name, motivo }] : [];
  });
}
