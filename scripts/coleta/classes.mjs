/**
 * O que cada tipo de lugar vira no guia. `categoria` é a do app. As marcas:
 * - `grande`: praia, serra, vila. Duas fontes podem marcar pontos diferentes dela;
 * - `fraco`: só entra na lista se outra base também citar o lugar;
 * - `comida`: idem, e só se mistura com outra casa de comida;
 * - `compra`: loja que um guia de viagem cita. Livraria antiga e feira valem a visita, shopping não.
 */
const lugar = (categoria, tipo, marcas = {}) => ({ categoria, tipo, ...marcas });
const GRANDE = { grande: true };
const FRACO = { fraco: true };

/** País e divisão que não é cidade nem ilha nunca são um lugar para visitar. */
const PAIS = 'Q6256';

/** Ordem importa: vale a primeira raiz que o item tiver. */
const RAIZES_DA_WIKIDATA = [
  ['Q33506', lugar('museum', 'museu')],
  ['Q2281788', lugar('attraction', 'aquário')],
  ['Q43501', lugar('attraction', 'zoológico')],
  ['Q194195', lugar('attraction', 'parque de diversões')],
  ['Q839954', lugar('attraction', 'sítio arqueológico')],
  ['Q57821', lugar('monument', 'fortificação')],
  ['Q23413', lugar('monument', 'castelo')],
  ['Q16560', lugar('monument', 'palácio')],
  ['Q82117', lugar('monument', 'porta da cidade')],
  ['Q24398318', lugar('church', 'templo ou igreja')],
  ['Q44539', lugar('church', 'templo ou igreja')],
  ['Q44613', lugar('church', 'mosteiro')],
  ['Q5003624', lugar('memorial', 'memorial')],
  ['Q152081', lugar('memorial', 'memorial')],
  ['Q39614', lugar('memorial', 'cemitério', FRACO)],
  ['Q39715', lugar('monument', 'farol')],
  ['Q179700', lugar('monument', 'estátua')],
  ['Q483453', lugar('monument', 'fonte')],
  ['Q4989906', lugar('monument', 'monumento')],
  ['Q153562', lugar('attraction', 'teatro ou ópera')],
  ['Q24354', lugar('attraction', 'teatro ou ópera')],
  ['Q330284', lugar('experience', 'mercado')],
  ['Q852190', lugar('attraction', 'naufrágio')],
  ['Q6017969', lugar('viewpoint', 'mirante')],
  ['Q40080', lugar('park', 'praia', GRANDE)],
  ['Q34038', lugar('park', 'cachoeira')],
  ['Q35509', lugar('park', 'caverna')],
  ['Q1376606', lugar('park', 'piscina natural')],
  ['Q177380', lugar('park', 'fonte termal')],
  ['Q244326', lugar('attraction', 'salinas', GRANDE)],
  ['Q46169', lugar('park', 'parque nacional', GRANDE)],
  ['Q473972', lugar('park', 'área protegida', GRANDE)],
  ['Q179049', lugar('park', 'área protegida', GRANDE)],
  ['Q1107656', lugar('park', 'jardim')],
  ['Q22698', lugar('park', 'parque', GRANDE)],
  ['Q8072', lugar('park', 'vulcão', GRANDE)],
  ['Q23790', lugar('park', 'monumento natural', GRANDE)],
  ['Q150784', lugar('park', 'cânion', GRANDE)],
  ['Q8514', lugar('park', 'deserto', GRANDE)],
  ['Q131681', lugar('park', 'represa', { grande: true, fraco: true })],
  ['Q23397', lugar('park', 'lago', GRANDE)],
  ['Q123705', lugar('village', 'bairro', GRANDE)],
  ['Q486972', lugar('village', 'cidade ou vila', GRANDE)],
  ['Q3257686', lugar('village', 'cidade ou vila', GRANDE)],
  ['Q174782', lugar('attraction', 'praça')],
  ['Q21000333', lugar('attraction', 'rua de comércio')],
  ['Q23442', lugar('park', 'ilha', GRANDE)],
  ['Q46831', lugar('park', 'serra ou montanha', GRANDE)],
  ['Q8502', lugar('park', 'serra ou montanha', GRANDE)],
  ['Q39816', lugar('park', 'vale', GRANDE)],
  ['Q39594', lugar('park', 'baía', GRANDE)],
  ['Q185113', lugar('viewpoint', 'ponta ou cabo', GRANDE)],
  ['Q191992', lugar('viewpoint', 'ponta ou cabo', GRANDE)],
  ['Q75520', lugar('park', 'planalto', GRANDE)],
  ['Q12280', lugar('monument', 'ponte')],
  ['Q109607', lugar('attraction', 'ruínas')],
  ['Q35112127', lugar('attraction', 'edifício histórico')],
  ['Q12518', lugar('monument', 'torre')],
  ['Q570116', lugar('attraction', 'atração')],
];
/**
 * Só vale quando nenhuma raiz acima serve. Os `RECUPERAVEIS` voltam se um guia de viagem indicar o
 * lugar: há sede de governo e escola que são atração.
 */
const RECUPERAVEIS = new Set([
  'escola, hospital ou repartição',
  'esporte',
  'comércio comum',
  'empresa ou órgão',
]);
const DESCARTADAS_DA_WIKIDATA = [
  ['Q27686', 'hospedagem'],
  ['Q1248784', 'transporte'],
  ['Q55488', 'transporte'],
  ['Q34442', 'transporte'],
  ['Q44782', 'transporte'],
  ['Q3914', 'escola, hospital ou repartição'],
  ['Q16917', 'escola, hospital ou repartição'],
  ['Q40357', 'escola, hospital ou repartição'],
  ['Q483110', 'esporte'],
  ['Q11315', 'comércio comum'],
  ['Q56061', 'divisão administrativa'],
  ['Q43229', 'empresa ou órgão'],
  ['Q1190554', 'não é um lugar'],
  ['Q11446', 'não é um lugar'],
];
/** Construção, acidente geográfico, bem cultural. Tipo sem nenhuma destas não é um lugar (língua, filme). */
const RAIZES_DE_LUGAR = ['Q811979', 'Q811430', 'Q618123', 'Q210272', 'Q17350442'];
/** Construção que continua visitável mesmo com data de fim (ruína, forte desativado). Bem tombado também. */
const VISITAVEL_DEPOIS_DO_FIM = new Set(
  'Q839954 Q57821 Q23413 Q16560 Q82117 Q24398318 Q44539 Q44613 Q39715 Q109607 Q852190 Q35112127'.split(
    ' ',
  ),
);

export const RAIZES = [
  PAIS,
  ...RAIZES_DA_WIKIDATA.map(([id]) => id),
  ...DESCARTADAS_DA_WIKIDATA.map(([id]) => id),
  ...RAIZES_DE_LUGAR,
];
const ESTACAO = 'Q55488';
const PATRIMONIO_MUNDIAL = 'Q9259';

/** `{ classe }`, `{ descarte }` com o motivo, ou os dois vazios quando o tipo não diz nada. */
export function classificarItem({ raizes = [], tipos = [], fim, patrimonio = [] }) {
  if (raizes.includes(PAIS)) return { classe: null, descarte: 'divisão administrativa' };
  const classe = RAIZES_DA_WIKIDATA.find(([id]) => raizes.includes(id))?.[1] ?? null;
  if (fim && patrimonio.length === 0 && !raizes.some((r) => VISITAVEL_DEPOIS_DO_FIM.has(r))) {
    return { classe, descarte: 'fechado ou extinto' };
  }
  if (classe) return { classe, descarte: null };
  // Estação tombada pode ser atração (Gare do Oriente); as outras são só transporte
  if (raizes.includes(ESTACAO) && patrimonio.length > 0) {
    return { classe: lugar('monument', 'estação', FRACO), descarte: null };
  }
  const descarte = DESCARTADAS_DA_WIKIDATA.find(([id]) => raizes.includes(id))?.[1] ?? null;
  if (RECUPERAVEIS.has(descarte)) {
    return { classe: lugar(null, null, { fraco: true, reservado: descarte }), descarte: null };
  }
  if (descarte) return { classe: null, descarte };
  if (tipos.length === 0) return { classe: null, descarte: null };
  return raizes.some((r) => RAIZES_DE_LUGAR.includes(r))
    ? { classe: lugar('attraction', 'outro', FRACO), descarte: null }
    : { classe: null, descarte: 'não é um lugar' };
}

export const ehPatrimonioMundial = (item) => (item.patrimonio ?? []).includes(PATRIMONIO_MUNDIAL);

/** Começo do caminho na árvore da Overture → o que é. Vale o primeiro que combinar. */
const RAMOS_DA_OVERTURE = [
  [/^arts_and_entertainment>museum/, lugar('museum', 'museu')],
  [/>(?:aquarium|zoo|wildlife_sanctuary)$/, lugar('attraction', 'animais')],
  [/>amusement_park$/, lugar('attraction', 'parque de diversões')],
  [/>theatre_venue$/, lugar('attraction', 'teatro ou ópera', FRACO)],
  [/>art_gallery$/, lugar('museum', 'galeria', FRACO)],
  [/>(?:sculpture_park|sculpture_statue|street_art)$/, lugar('monument', 'arte na rua', FRACO)],
  [/>(?:observatory|planetarium)$/, lugar('attraction', 'ciência', FRACO)],
  [/>historic_site>lighthouse$/, lugar('monument', 'farol')],
  [/>historic_site>(?:castle|fort|palace)$/, lugar('monument', 'fortificação ou palácio')],
  [/^cultural_and_historic>historic_site/, lugar('attraction', 'lugar histórico')],
  [/>memorial_site>cemetery$/, lugar('memorial', 'cemitério', FRACO)],
  [/^cultural_and_historic>memorial_site/, lugar('monument', 'monumento')],
  [/>(?:religious_landmark|monastery|convent)/, lugar('church', 'templo ou igreja')],
  [/^cultural_and_historic>place_of_worship/, lugar('church', 'templo ou igreja', FRACO)],
  [/^cultural_and_historic>cultural_center/, lugar('attraction', 'centro cultural', FRACO)],
  [/^geographic_entities>land_feature>beach/, lugar('park', 'praia', GRANDE)],
  [/^geographic_entities>land_feature>cave/, lugar('park', 'caverna')],
  [/^geographic_entities>land_feature/, lugar('park', 'natureza', GRANDE)],
  [/>(?:waterfall|hot_springs)$/, lugar('park', 'cachoeira ou fonte termal')],
  [/>lake$/, lugar('park', 'lago', GRANDE)],
  [/>garden(?:>|$)/, lugar('park', 'jardim')],
  [/>bridge$/, lugar('monument', 'ponte', FRACO)],
  [/^geographic_entities/, lugar('attraction', 'outro', { grande: true, fraco: true })],
  [/>park>(?:dog_park|playground|water_park)/, null],
  [/^sports_and_recreation>park/, lugar('park', 'parque', GRANDE)],
  [/>hiking_trail$/, lugar('experience', 'trilha', GRANDE)],
  [/^shopping>market(?:>(?:farmers|night)_market)?$/, lugar('experience', 'mercado')],
  [/>(?:public_plaza|public_fountain)$/, lugar('attraction', 'praça', FRACO)],
  [/^food_and_drink/, lugar('restaurant', 'comida e bebida', { comida: true, fraco: true })],
];

export function classificarRegistro({ ramos = [], situacao }) {
  if (situacao && situacao !== 'open') return { classe: null, descarte: 'fechado ou extinto' };
  // Página sem categoria só serve para reforçar um lugar que outra base conhece
  if (ramos.length === 0) return { classe: lugar(null, null, FRACO), descarte: null };
  const caminho = ramos.join('>');
  const achado = RAMOS_DA_OVERTURE.find(([padrao]) => padrao.test(caminho));
  return achado?.[1]
    ? { classe: achado[1], descarte: null }
    : { classe: null, descarte: 'comércio comum' };
}

export function classificarFicha({ tipo, fechado, lat = null }) {
  if (fechado) return { classe: null, descarte: 'fechado ou extinto' };
  switch (tipo) {
    case 'ver':
      return { classe: lugar('attraction', 'atração'), descarte: null };
    case 'fazer':
      return { classe: lugar('experience', 'passeio ou atividade'), descarte: null };
    case 'comer':
      return { classe: lugar('restaurant', 'comida e bebida', { comida: true }), descarte: null };
    case 'cidade':
      return { classe: lugar('village', 'cidade ou vila', GRANDE), descarte: null };
    case 'comprar':
      // Sem posição é quase sempre a lista de lojas do aeroporto
      return lat === null
        ? { classe: null, descarte: 'comércio comum' }
        : {
            classe: lugar('experience', 'loja ou feira', { compra: true, fraco: true }),
            descarte: null,
          };
    case 'dormir':
      return { classe: null, descarte: 'hospedagem' };
    default:
      return { classe: null, descarte: tipo === 'servico' ? 'transporte' : 'comércio comum' };
  }
}

/** Primeira palavra do nome (já no idioma comum de `nomeComum`) → o que o lugar é. */
const PELO_NOME = {
  praia: lugar('park', 'praia', GRANDE),
  igreja: lugar('church', 'templo ou igreja'),
  capela: lugar('church', 'templo ou igreja'),
  catedral: lugar('church', 'templo ou igreja'),
  mosteiro: lugar('church', 'mosteiro'),
  museu: lugar('museum', 'museu'),
  forte: lugar('monument', 'fortificação'),
  castelo: lugar('monument', 'castelo'),
  palacio: lugar('monument', 'palácio'),
  farol: lugar('monument', 'farol'),
  mercado: lugar('experience', 'mercado'),
  praca: lugar('attraction', 'praça'),
  ponta: lugar('viewpoint', 'ponta ou cabo', GRANDE),
  baia: lugar('park', 'baía', GRANDE),
  gruta: lugar('park', 'caverna'),
  monte: lugar('park', 'serra ou montanha', GRANDE),
  pico: lugar('park', 'serra ou montanha', GRANDE),
  torre: lugar('monument', 'torre'),
  ponte: lugar('monument', 'ponte'),
  teatro: lugar('attraction', 'teatro ou ópera'),
  jardim: lugar('park', 'jardim'),
  parque: lugar('park', 'parque', GRANDE),
  deserto: lugar('park', 'deserto', GRANDE),
  vulcao: lugar('park', 'vulcão', GRANDE),
  lago: lugar('park', 'lago', GRANDE),
  lagoa: lugar('park', 'lago', GRANDE),
  vale: lugar('park', 'vale', GRANDE),
  cachoeira: lugar('park', 'cachoeira'),
  ilha: lugar('park', 'ilha', GRANDE),
  ilheu: lugar('park', 'ilha', GRANDE),
};
export const classePeloNome = (nomeComum) => PELO_NOME[nomeComum.split(' ')[0]] ?? null;

/** Nome que só existe no mapa: sem ninguém falar dele, não é sugestão de visita. */
const SO_GEOGRAFIA = new Set(
  (
    'outro;natureza;serra ou montanha;ponta ou cabo;baía;vale;planalto;ilha;lago;represa;' +
    'cidade ou vila;bairro'
  ).split(';'),
);
export const ehSoGeografia = (classe) => !classe?.tipo || SO_GEOGRAFIA.has(classe.tipo);

/** Centro de compras e loja de rede: um guia cita, mas não é passeio */
export const PARECE_SHOPPING =
  /\b(?:centro comercial|centro commerciale|centre commercial|shopping|mall|outlet|supermercado|supermarket|hipermercado|corte ingles)\b/;

/** Negócio que a Overture marcou como atração */
export const PARECE_COMERCIO =
  /\b(?:hotel|hostel|pensao|residenc\w*|residences?|apart\w*|guest ?house|resort|fc|clube?|restaurant\w*|bar|cafe|lda|ltd|escola|school|agencia|tours?|rent|shop|loja)\b/;
