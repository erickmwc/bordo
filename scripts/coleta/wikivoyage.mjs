/** Lugares citados nos guias do Wikivoyage: lê as fichas (`{{see | name=... | lat=...}}`) do texto. */

/** Nome da ficha em cada idioma → o que ela é */
const FICHAS = new Map(
  Object.entries({
    ver: 'see veja ver voir vedi',
    fazer: 'do faça hacer faire',
    comer: 'eat coma comer manger mangiare drink beba beber sortir',
    dormir: 'sleep durma dormir',
    comprar: 'buy compre comprar acheter',
    outra: 'listing listado item vcard marker marcador marqueur',
  }).flatMap(([tipo, nomes]) => nomes.split(' ').map((n) => [n, tipo])),
).set('se loger', 'dormir');
/** `type=` das fichas genéricas (alemão, inglês) */
const TIPOS = [
  ['dormir', /\b(?:sleep|hotel|hostel|lodging|appartement|campsite|pension|guesthouse|motel)\b/],
  ['comer', /\b(?:eat|drink|restaurant|cafe|bar|pub|bakery|food|nightlife|club|coffee)\b/],
  ['comprar', /\b(?:buy|shop|supermarket|mall|store)\b/],
  [
    'servico',
    /\b(?:go|airport|bus|train|station|port|ferry|bank|hospital|pharmacy|police|post|embassy|consulate|office|parking|listing|connect|information|tourist information)\b/,
  ],
  ['cidade', /\b(?:city|town|village|region|island|vicinity|district|other)\b/],
  ['fazer', /\b(?:do|diving|surfing|hiking|tour|trail|sport|fair|festival)\b/],
  ['ver', /./],
];
const CAMPOS = {
  nome: ['name', 'nome', 'nom', 'nombre'],
  nomeLocal: ['alt', 'name-local', 'nome-local', 'name-latin'],
  lat: ['lat', 'latitude', 'latitud'],
  lng: ['long', 'lng', 'longitude', 'longitud'],
  site: ['url', 'site', 'sito', 'sitio', 'web'],
  wikidata: ['wikidata'],
  tipo: ['type', 'tipo', 'group'],
  sobre: ['content', 'sobre', 'description', 'descrizione', 'descripción', 'contenido'],
};
const FECHADO =
  /\b(?:permanently closed|closed (?:permanently|for good|down)|(?:has|have) closed\b|no longer (?:exists|open)|fechad[oa] (?:definitivamente|permanentemente)|encerrad[oa] definitivamente|dauerhaft geschlossen|définitivement fermé|cerrado definitivamente|chiuso definitivamente)/i;

/** "14.93", "14°55'10.73N" ou vazio. */
export function lerGraus(texto) {
  const limpo = (texto ?? '').trim();
  if (/^-?\d+(?:\.\d+)?$/.test(limpo)) return Number(limpo);
  const m = limpo.match(
    /^(\d+)\s?°\s?(?:(\d+(?:\.\d+)?)\s?['′’]\s?)?(?:(\d+(?:\.\d+)?)\s?(?:["″”]|'')?\s?)?([NSEWLO])$/i,
  );
  if (!m) return null;
  const graus = Number(m[1]) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600;
  return Number((/[SWO]/i.test(m[4]) ? -graus : graus).toFixed(6));
}

const semMarcas = (texto) =>
  texto
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[\s\S]*?(?:\/>|<\/ref>)/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\S+\s?([^\]]*)\]/g, '$1')
    .replace(/'{2,}|<[^>]+>|\{\{[^{}]*\}\}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Separa os `|` que são da ficha dos que estão dentro de links ou de outra ficha. */
function separarCampos(miolo) {
  const partes = [''];
  let dentro = 0;
  for (let i = 0; i < miolo.length; i++) {
    const par = miolo.slice(i, i + 2);
    if (par === '{{' || par === '[[') dentro++;
    if (par === '}}' || par === ']]') dentro--;
    if (miolo[i] === '|' && dentro === 0) partes.push('');
    else partes[partes.length - 1] += miolo[i];
    if (['{{', '[[', '}}', ']]'].includes(par)) partes[partes.length - 1] += miolo[++i];
  }
  return partes;
}

function* fichasDoTexto(texto) {
  for (const inicio of texto.matchAll(/\{\{\s*([^|{}\n]+?)\s*(?=[|\n])/g)) {
    const base = FICHAS.get(inicio[1].toLowerCase());
    if (!base) continue;
    let fundo = 0;
    let fim = inicio.index;
    for (; fim < texto.length; fim++) {
      const par = texto.slice(fim, fim + 2);
      if (par === '{{') fundo++;
      if (par === '}}') fundo--;
      if (par === '{{' || par === '}}') fim++;
      if (fundo === 0) break;
    }
    const campos = {};
    for (const parte of separarCampos(texto.slice(inicio.index + 2, fim - 1)).slice(1)) {
      const igual = parte.indexOf('=');
      if (igual > 0) campos[parte.slice(0, igual).trim().toLowerCase()] = parte.slice(igual + 1);
    }
    yield { base, campos };
  }
}

export const enderecoDaPagina = ({ idioma, titulo }) =>
  `https://${idioma}.wikivoyage.org/wiki/${encodeURIComponent(titulo.replaceAll(' ', '_'))}`;

/** Lugares de uma página. Os sem posição vêm com `lat: null`: ainda valem como citação. */
export function lugaresDaPagina({ idioma, titulo, texto }) {
  const url = enderecoDaPagina({ idioma, titulo });
  const lugares = [];
  for (const { base, campos } of fichasDoTexto(texto ?? '')) {
    const ler = (chave) => {
      const nome = CAMPOS[chave].find((c) => campos[c]?.trim());
      return nome ? campos[nome].trim() : '';
    };
    const nome = semMarcas(ler('nome'));
    if (!nome) continue;
    const tipo =
      base === 'outra'
        ? TIPOS.find(([, padrao]) => padrao.test(ler('tipo').toLowerCase() || 'see'))[0]
        : base;
    const lat = lerGraus(ler('lat'));
    const lng = lerGraus(ler('lng'));
    const site = ler('site');
    lugares.push({
      idioma,
      pagina: titulo,
      url,
      tipo,
      nomes: [nome, ...semMarcas(ler('nomeLocal')).split(/\s*[,;]\s*/)].filter(Boolean),
      ...(lat !== null && lng !== null ? { lat, lng } : { lat: null, lng: null }),
      sites: /^https?:\/\//.test(site) ? [site] : [],
      wikidata: ler('wikidata').match(/^Q\d+$/)?.[0] ?? null,
      fechado: FECHADO.test(`${nome} ${ler('sobre')}`),
    });
  }
  return lugares;
}
