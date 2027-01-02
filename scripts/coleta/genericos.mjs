/**
 * Trava da montagem do guia: nada de texto vazio e, no guia básico, nada de lugar genérico (bairro,
 * cidade, povoado ou ilha sem atração própria). Regra do dono em `AGENTS.md`, "O que entra no guia
 * básico". Um desses só entra com `porqueEntra`: o que se vê ali e a história, numa frase.
 * As joias escondidas já trazem o motivo em `gem.why`.
 */
const TEXTO_VAZIO = /descrit[oa] na fonte consultada|explorar além dos pontos principais/i;
const NOME_GENERICO = /^(bairro|barrio|ilha|isla|isola|île|island|ilhota|povoado|vila de)\b/iu;
const COMECO_GENERICO =
  /^(?:(?:é|um|uma|o|a|pequen[oa]|antig[oa]|grande|principal|tradicional) )*(bairro|povoado|povoação|vilarejo|vila|aldeia|cidade|localidade|município|capital d[oae]|zona|região)(?![\p{L}])/iu;

/** Motivo de o lugar não poder entrar, ou `null`. */
export function problemaDoLugar(lugar, { basico }) {
  const texto = lugar.summary ?? '';
  if (!texto.trim()) return 'sem texto';
  if (TEXTO_VAZIO.test(texto) || TEXTO_VAZIO.test(lugar.practicalTips ?? '')) {
    return 'texto vazio, que não diz nada do lugar';
  }
  const generico =
    lugar.category === 'village' || NOME_GENERICO.test(lugar.name) || COMECO_GENERICO.test(texto);
  if (basico && generico && !lugar.porqueEntra?.trim() && !lugar.gem?.why) {
    return 'bairro, cidade, povoado ou ilha sem "porqueEntra"';
  }
  return null;
}

export function conferirGenericos(lugares, opcoes) {
  return lugares.flatMap((lugar) => {
    const motivo = problemaDoLugar(lugar, opcoes);
    return motivo ? [{ slug: lugar.slug, name: lugar.name, motivo }] : [];
  });
}
