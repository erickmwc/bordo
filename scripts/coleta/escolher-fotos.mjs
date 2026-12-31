/**
 * Escolhe a foto de cada lugar sem IA, a partir das candidatas já classificadas pela busca.
 * Na dúvida, fica sem foto: foto errada é pior que foto nenhuma.
 */

/** O nome do arquivo indica que a foto não mostra o lugar como o viajante o vê. Só o nome: a
 * descrição costuma citar o ano da construção, placas e detalhes de fotos boas. */
const RUIM =
  /\b(portrait|selfie|bus|autobus|car|truck|train station|airport|boarding|aircraft|airplane|ferry ticket|sign|signpost|road sign|banner|menu|ticket|coin|banknote|medal|map|satellite|nasa|iss\d|aerial view of the island|herbarium|specimen|insect|beetle|lizard|gecko|flower|leaf|interior detail|detail of|tombstone|grave|bust|document|manuscript|engraving|drawing|painting|lithograph|postcard|1[89]\d\d)\b/i;

export const nomeDoArquivo = (url) => {
  const texto = String(url ?? '').split('?')[0];
  const achado = texto.includes('File:') ? texto.split('File:')[1] : texto.split('/').pop();
  try {
    return decodeURIComponent(achado ?? '')
      .replace(/^\d+px-/, '')
      .replaceAll('_', ' ');
  } catch {
    return achado ?? '';
  }
};

/** Regras medidas lado a lado. `simples` = a sugerida primeiro; `cuidadosa` = com os filtros. */
export const REGRAS = {
  primeira: () => true,
  simples: (c) => c.origem === 'artigo' || c.citaOLugar,
  cuidadosa: (c) =>
    (c.origem === 'artigo' || c.citaOLugar) &&
    !c.pretoEBranco &&
    !RUIM.test(nomeDoArquivo(c.source)),
  /** A padrão: achada só pelo nome e sem GPS é quase sempre um homônimo de outro lugar. */
  local: (c) =>
    REGRAS.cuidadosa(c) && (c.distanciaKm !== null || c.origem === 'artigo' || c.origem === 'categoria'),
  exigente: (c) =>
    REGRAS.cuidadosa(c) && c.citaOLugar && (c.origem === 'artigo' || c.distanciaKm !== null),
};

/**
 * `{ slug: numero | null }`, sem repetir a mesma foto em dois lugares. `jaUsadas`: endereços de
 * fotos que outros lugares do guia já têm.
 */
export function escolher(lugares, regra = 'local', jaUsadas = []) {
  const vale = REGRAS[regra];
  const usadas = new Set(jaUsadas.map(nomeDoArquivo));
  const escolhas = {};
  // Quem tem a imagem do próprio artigo escolhe primeiro
  const ordem = Object.entries(lugares).sort(
    ([, a], [, b]) =>
      Number(b.candidatas[0]?.origem === 'artigo') - Number(a.candidatas[0]?.origem === 'artigo'),
  );
  for (const [slug, achado] of ordem) {
    const i = achado.candidatas.findIndex((c) => vale(c) && !usadas.has(nomeDoArquivo(c.photoUrl)));
    if (i >= 0) usadas.add(nomeDoArquivo(achado.candidatas[i].photoUrl));
    escolhas[slug] = i >= 0 ? i + 1 : null;
  }
  return escolhas;
}
