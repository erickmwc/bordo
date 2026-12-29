/** Compara nomes de lugares: palavras, tipos em vários idiomas e quando dois nomes dizem o mesmo. */
import { latinizar } from './comum.mjs';

const LIGACOES = new Set(
  'a as o os e i u na no da de do das dos em the of and in at la le el di del der die das und'.split(
    ' ',
  ),
);

/** "Đurđevića", "Djurdjevica" e "Ђурђевића" viram a mesma palavra. */
export function palavrasDoNome(nome) {
  const todas = latinizar((nome ?? '').replace(/\([^)]*\)/g, ' '))
    .replace(/dj/g, 'd')
    .match(/[\p{L}\p{N}]+/gu);
  const uteis = (todas ?? []).filter((p) => !LIGACOES.has(p));
  return new Set(uteis);
}

/** "jezero" e "jezera" são a mesma palavra em outra forma */
export function parecidas(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i >= 5 && a.length - i <= 3 && b.length - i <= 3;
}

/** Palavras que dizem o tipo do lugar, em vários idiomas: "Praia de X" é "X Beach". */
const GENERICAS = new Map(
  [
    'praia playa plage spiaggia strand beach',
    'igreja iglesia eglise chiesa kirche church',
    'capela capilla chapelle cappella kapelle chapel',
    'catedral cathedrale cattedrale kathedrale cathedral',
    'mosteiro monasterio monastere monastero kloster monastery',
    'museu museo musee museum',
    'forte fuerte fort fortaleza fortezza forteresse fortress festung',
    'castelo castillo castello chateau schloss burg castle',
    'palacio palazzo palais palast palace',
    'ilha isla ile isola insel island',
    'ilheu ilhota islote ilot islet',
    'monte mont monti mount berg mountain',
    'pico pic peak gipfel',
    'farol faro phare leuchtturm lighthouse',
    'mercado mercato marche markt market',
    'praca plaza piazza platz square',
    'ponta punta pointe point',
    'cabo cap capo cape kap',
    'baia bahia baie bucht bay',
    'gruta caverna cueva grotte grotta hohle cave',
    'parque parc parco park',
    'jardim jardin giardino garten garden',
    'natural naturel naturale',
    'nacional national nazionale',
    'ponte puente pont brucke bridge',
    'torre turm tower',
    'vale valle vallee tal valley',
    'cachoeira cascata cascada cascade wasserfall waterfall',
    'vulcao volcan volcano vulcano vulkan',
    'lago lac see lake',
    'cidade ciudad ville citta stadt city vila aldeia village',
    'teatro theatre theater',
    'biblioteca bibliotheque bibliothek library',
    'templo temple tempio tempel',
    'templos temples templi',
    'centro centre center zentrum',
    'historico historique storico historic',
    'antigo antiguo ancien antico old',
    'deserto desierto desert wuste',
    'santo santa sao san saint sainte st sankt',
  ].flatMap((linha) => {
    const palavras = linha.split(' ');
    return palavras.map((p) => [p, palavras[0]]);
  }),
);
const NOSSA_SENHORA =
  /\b(?:nossa senhora|nuestra senora|our lady|notre[ -]dame|nostra signora|n\.? ?s(?:ra|enhora)?\.?(?= d[aeo]s? ))\b/g;

/** Nome com as palavras de tipo sempre no mesmo idioma, só para comparar. */
export function nomeComum(nome) {
  return latinizar(nome.replace(/\([^)]*\)/g, ' '))
    .replace(NOSSA_SENHORA, 'nossasenhora')
    .replace(/[\p{L}\p{N}]+/gu, (p) => GENERICAS.get(p) ?? p);
}
export const TIPOS_COMUNS = new Set(GENERICAS.values());
export const soTipo = (nome) => [...palavrasDoNome(nome)].every((p) => TIPOS_COMUNS.has(p));

/**
 * Tipos que só a comparação de posições usa, somados aos de `nomeComum`. Sinônimos ficam na mesma
 * linha; a primeira palavra dá nome ao grupo.
 */
const MAIS_TIPOS = new Map(
  [
    'igreja paroquia paroquial matriz cerkev crkva knisja parrocchia parroquia parish',
    'capela kapelica kapela kappella',
    'catedral procatedral se katedrala konkatidral',
    'mosteiro convento samostan manastir kunvent convent couvent',
    'museu muzej muzeum muzew',
    'castelo grad',
    'forte fortim fortaleza tvrdava trdnjava utrdba forti fortizza',
    'palacio dvorec dvorac palazz',
    'praia bajja plaza beaches',
    'baia bajja golfo gulf',
    'gruta jama spilja pecina ghar caves grutas grotte',
    'cachoeira slap waterfalls cascatas',
    'lago jezero lagoa',
    'ponte most',
    'praca trg misrah largo',
    'torre stolp torri kula',
    'monte montanha pico serra planina morro gora',
    'cidade vila aldeia povoacao vas selo mjesto rahal',
    'ribeira rio river reka rijeka potok',
    'vale dolina wied',
    'desfiladeiro canion canyon gorge soteska korita kanjon',
    'monumento estatua statue monument spomenik busto',
    'memorial spomenik',
    'restaurante restaurant ristorante gostilna konoba',
    'salinas salina saltpans soline',
    'floresta bosque forest gozd suma',
    'dunas duna dunes',
    'mirante miradouro miradoiro viewpoint belvedere razgledisce vidikovac',
    'porto port harbour harbor cais luka',
    'rua avenida street triq ulica',
    'trilha trail caminho pot staza',
    'ponta punta ras rt',
    'jardim gnien vrt',
    'mercado suq trznica',
  ].map((linha) => {
    const palavras = linha.split(' ');
    return [palavras[0], new Set(palavras)];
  }),
);
/** Palavra → tipos que ela pode dizer: "bajja" é praia e baía; "spomenik", monumento e memorial. */
const TIPOS_DA_PALAVRA = new Map([...TIPOS_COMUNS].map((p) => [p, [p]]));
for (const [tipo, palavras] of MAIS_TIPOS) {
  for (const p of palavras) {
    TIPOS_DA_PALAVRA.set(p, [...new Set([...(TIPOS_DA_PALAVRA.get(p) ?? []), tipo])]);
  }
}
// Fazem parte do nome próprio: "Parque Natural X" e "Parque X" podem ser dois lugares
for (const p of ['santo', 'natural', 'nacional', 'antigo', 'historico', 'centro']) {
  TIPOS_DA_PALAVRA.delete(p);
}

/** Categoria da Overture, classe do OpenStreetMap ou `tipo` do lugar → o mesmo grupo de tipos. */
const TIPOS_DA_CATEGORIA = [
  [/church|worship|chapel|cathedral|religious|igreja/, ['igreja', 'capela', 'catedral']],
  [/monaster|convent|mosteiro/, ['mosteiro']],
  [/museu/, ['museu']],
  [/lighthouse|farol/, ['farol']],
  [/fort|castle|castelo/, ['forte', 'castelo']],
  [/palace|palácio/, ['palacio']],
  [/beach|praia/, ['praia']],
  [/^bay$|baía/, ['baia']],
  [/cave|caverna/, ['gruta']],
  [/waterfall|cachoeira/, ['cachoeira']],
  [/^lake$|lagoon|^lago$/, ['lago']],
  [/bridge|^ponte$/, ['ponte']],
  [/plaza|square|praça/, ['praca']],
  [/mountain|peak|volcano|ridge|serra|vulcão/, ['monte', 'vulcao']],
  [/city|town|village|hamlet|locality|suburb|neighbou?rhood|cidade|bairro/, ['cidade']],
  [/^valley$|^vale$/, ['vale']],
  [/river|stream/, ['ribeira']],
  [/canyon|gorge|cânion/, ['desfiladeiro']],
  [/^(?:monument|memorial|statue)$|estátua/, ['monumento', 'memorial']],
  [/restaurant|eatery|food_and_drink|comida/, ['restaurante']],
  [/salt|salinas/, ['salinas']],
  [/^(?:forest|wood)$/, ['floresta']],
  [/dune|^sand$/, ['dunas']],
  [/^viewpoint$|mirante/, ['mirante']],
  [/^(?:island|islet)$|^ilha$/, ['ilha', 'ilheu']],
  [/^cape$|ponta ou cabo/, ['ponta', 'cabo']],
  [/market|mercado/, ['mercado']],
  [/^garden$|jardim/, ['jardim']],
  [/theat(?:re|er)|teatro/, ['teatro']],
];
const tiposDaCategoria = (textos) =>
  new Set(
    textos
      .filter(Boolean)
      .flatMap((t) => TIPOS_DA_CATEGORIA.filter(([p]) => p.test(t)).flatMap(([, tipos]) => tipos)),
  );

/** Tratamento abreviado ou por extenso: "D. Maria Pia" e "Dona Maria Pia". */
const TRATAMENTOS = new Set('d dom dona don s sr sra dr dra'.split(' '));
const RELIGIOSOS = new Set(['igreja', 'capela', 'catedral', 'mosteiro']);

/** Palavra que diz que é um negócio, em vários idiomas. */
const COMERCIO =
  /(?<![\p{L}\p{N}])(?:hotel|hostel|hostal|motel|albergue|pensao|pension|pousada|residenc\p{L}*|residences?|apart\p{L}*|apts?|guest ?house|villas?|resort|lodge|rooms?|sobe|quartos|alojamento|casa|suites?|b ?& ?b|camping|kamp|restaurant\p{L}*|churrasqu\p{L}*|pizz\p{L}*|grill|snack|bar|pub|disco|cafe\p{L}*|kavarna|gostilna|gostisce|padaria|pastelaria|bakery|mercearia|mini ?mercado|supermercado|supermarket|market|shop|store|loja|boutique|souvenirs?|artesanato|farmacia|pharmacy|clinica|banco|atm|diving|dive|scuba|surf|kite\p{L}*|fishing|tours?|travel|viagens|excurs\p{L}*|agencia|agency|rent|rental|taxi|transfers?|imobiliaria|real estate|spa|gym|ginasio|clube?|fc|escola|school|liceu|jardim de infancia|lda|ltd|sa|doo|d\.o\.o|studio|radio|tv)(?![\p{L}\p{N}])/gu;
/** Categorias da Overture que são sempre negócio ou serviço. "Lugar histórico" e afins não entram. */
const CATEGORIA_DE_COMERCIO =
  /hotel|lodging|resort|bed_and_breakfast|hostel|guest_?house|campground|vacation|restaurant|eatery|cafe|coffee|bar$|lounge|night_?club|dance_club|bakery|store|shop|retail|supermarket|service|agency|real_estate|sport_or_fitness|gym|school|college|education|hospital|clinic|pharmacy|bank$|atm|parking|gas_station|taxi|commercial|office/;
const CASA_DE_COMIDA_OU_PASSEIO = new Set(['restaurant', 'cafe', 'experience', 'nightlife']);

const palavrasDeComercio = (nome) =>
  new Set((latinizar(nome ?? '').match(COMERCIO) ?? []).map((p) => p.slice(0, 5)));

/**
 * O registro é um negócio, e o lugar procurado não: "Churrasqueira Sal Rei" só leva o nome da vila.
 * A palavra que o próprio lugar também tem no nome não conta ("Casa da Memória").
 */
export function soLevaONome(lugar, registro) {
  const doLugar = new Set(nomesDoLugar(lugar).flatMap((n) => [...palavrasDeComercio(n)]));
  const comida = ['restaurant', 'cafe'].includes(lugar.category);
  for (const nome of registro.nomes ?? [registro.nome]) {
    for (const p of palavrasDeComercio(nome)) {
      if (doLugar.has(p)) continue;
      if (comida && /^(?:resta|churr|pizz|grill|snack|bar|cafe|gosti)/.test(p)) continue;
      return true;
    }
  }
  // "Grad Negova", marcado como restaurante, ainda é o castelo: o nome diz o tipo. "Sal Rei" não diz
  const tipos = (nomes) =>
    nomes
      .flatMap((n) => [...palavrasDoNome(nomeComum(n ?? ''))])
      .filter((p) => TIPOS_DA_PALAVRA.has(p));
  const tiposDoLugar = new Set(tipos(nomesDoLugar(lugar)));
  if (tipos(registro.nomes ?? [registro.nome]).some((p) => tiposDoLugar.has(p))) return false;
  const { categoria } = registro;
  return (
    Boolean(categoria) &&
    CATEGORIA_DE_COMERCIO.test(categoria) &&
    !CASA_DE_COMIDA_OU_PASSEIO.has(lugar.category)
  );
}

export const nomesDoLugar = (lugar) => [
  ...new Set([lugar.localName, lugar.name, ...(lugar.outrosNomes ?? [])].filter(Boolean)),
];

/** O país escrito no fim do nome: "Pombas, Cape Verde". */
const nomesDoPais = new Map();
function palavrasDoPais(pais) {
  if (!pais) return new Set();
  if (!nomesDoPais.has(pais)) {
    const nomes = ['pt', 'en', 'es', 'fr', 'it', 'de'].map((idioma) =>
      new Intl.DisplayNames([idioma], { type: 'region' }).of(pais.slice(0, 2)),
    );
    nomesDoPais.set(pais, new Set(nomes.flatMap((n) => [...palavrasDoNome(n)])));
  }
  return nomesDoPais.get(pais);
}

const palavrasParaComparar = (nome) => {
  const todas = [...palavrasDoNome(nomeComum(nome).replace(/\bpro[- ]catedral\b/g, 'catedral'))];
  const semTratamento = todas.filter((p) => !TRATAMENTOS.has(p));
  return new Set(semTratamento.length > 0 ? semTratamento : todas);
};

/** `igual`, `equivalente` ou `null` para um par de nomes. */
function compararPar(nomeA, nomeB, { tiposDeA, tiposDeB, locais }) {
  const a = palavrasParaComparar(nomeA);
  const b = palavrasParaComparar(nomeB);
  if (a.size === 0 || b.size === 0) return null;
  let sobraA = [...a].filter((p) => !b.has(p));
  let sobraB = [...b].filter((p) => !a.has(p));
  if (sobraA.length === 0 && sobraB.length === 0) return 'igual';
  // O que os dois têm em comum precisa ser nome próprio, e não só o tipo ou a cidade
  const comuns = [...a].filter((p) => b.has(p));
  const ehTipo = (p) => TIPOS_DA_PALAVRA.has(p) || TIPOS_COMUNS.has(p);
  if (!comuns.some((p) => !ehTipo(p))) return null;
  // "Calheta do Maio", na ilha do Maio, é "Calheta"
  sobraA = sobraA.filter((p) => !locais.has(p));
  sobraB = sobraB.filter((p) => !locais.has(p));
  const tiposDe = (sobra) =>
    sobra.every((p) => TIPOS_DA_PALAVRA.has(p))
      ? new Set(sobra.flatMap((p) => TIPOS_DA_PALAVRA.get(p)))
      : null;
  const [sobramA, sobramB] = [tiposDe(sobraA), tiposDe(sobraB)];
  if (!sobramA || !sobramB) return null;
  const algumEm = (x, y) => [...x].some((t) => y.has(t));
  if (sobramA.size > 0 && sobramB.size > 0) {
    return algumEm(sobramA, sobramB) ? 'equivalente' : null;
  }
  // Só um lado escreve o tipo: o outro precisa ser daquele tipo, pela categoria ou pelo próprio nome
  const religioso = comuns.some((p) => p === 'nossasenhora');
  const confere = (sobram, tiposDoOutro) =>
    sobram.size === 0 ||
    algumEm(sobram, tiposDoOutro) ||
    comuns.some((p) => (TIPOS_DA_PALAVRA.get(p) ?? []).some((t) => sobram.has(t))) ||
    (religioso && algumEm(sobram, RELIGIOSOS));
  return confere(sobramA, tiposDeB) && confere(sobramB, tiposDeA) ? 'equivalente' : null;
}

/** As mesmas palavras, a menos de acento, idioma do tipo e abreviação. */
export const mesmoNome = (a, b) =>
  Boolean(a && b) &&
  compararPar(a, b, { tiposDeA: new Set(), tiposDeB: new Set(), locais: new Set() }) === 'igual';

/** Coisas que só valem se o lugar for uma delas: ponte, estação e escola levam o nome da vila. */
const SO_SE_O_LUGAR_FOR =
  /bridge|station|school|university|college|hospital|hotel|hostel|office|retail|commercial|industrial|sports|stadium|pitch|airport|helipad|terminal|dam|quarry|reservoir|cemetery/;
/** Rio e riacho são linhas compridas: o meio delas não marca lugar nenhum. */
const LINHA_DE_AGUA = /^(?:river|stream|canal|drain|ditch)$/;
/** Categorias do app que cabem em qualquer tipo de lugar */
const CATEGORIA_VAGA = new Set(['park', 'viewpoint', 'experience', 'attraction', 'scenic_drive']);
const TIPOS_QUE_ANDAM_JUNTOS = [
  ['monte', 'vulcao', 'mirante', 'pico'],
  ['forte', 'castelo', 'palacio', 'torre', 'monumento', 'memorial'],
  ['igreja', 'capela', 'catedral', 'mosteiro'],
  ['ponta', 'cabo', 'farol', 'mirante', 'praia'],
  ['praia', 'baia', 'dunas'],
  ['ilha', 'ilheu'],
  ['vale', 'desfiladeiro'],
];

/**
 * O OpenStreetMap diz o que cada coisa é: o pico "Babji zob" não é a gruta que leva o nome dele, e a
 * vila não é o lago. (Na Overture a categoria erra demais para servir de prova contra.)
 */
export function tipoDesmente(lugar, { categoria }) {
  if (!categoria) return false;
  if (LINHA_DE_AGUA.test(categoria)) return true;
  const palavras = new Set(
    [lugar.name, lugar.localName].filter(Boolean).flatMap((n) => [...palavrasDoNome(nomeComum(n))]),
  );
  const doLugar = new Set([
    ...[...palavras].flatMap((p) => TIPOS_DA_PALAVRA.get(p) ?? []),
    ...tiposDaCategoria([lugar.tipo, CATEGORIA_VAGA.has(lugar.category) ? null : lugar.category]),
  ]);
  const doRegistro = tiposDaCategoria([categoria]);
  // "Morro Curral", o bar, não é o monte
  if (tiposDaCategoria([lugar.tipo, lugar.category]).has('restaurante')) {
    return doRegistro.size > 0 && !doRegistro.has('restaurante');
  }
  const combina = [...doRegistro].some(
    (t) =>
      doLugar.has(t) ||
      TIPOS_QUE_ANDAM_JUNTOS.some((g) => g.includes(t) && g.some((outro) => doLugar.has(outro))),
  );
  if (combina) return false;
  if (SO_SE_O_LUGAR_FOR.test(categoria)) return true;
  return doLugar.size > 0 && doRegistro.size > 0;
}

/**
 * Diz se o registro tem o nome do lugar:
 * - `igual`: as mesmas palavras, a menos de acento, idioma do tipo e abreviação ("D." e "Dona");
 * - `equivalente`: um dos dois escreve a mais só o tipo certo, a cidade, a ilha ou o país;
 * - `null`: outro lugar, ou um comércio que só leva o nome dele.
 *
 * `soPrincipal` deixa `outrosNomes` de fora.
 */
export function grauDoNome(lugar, registro, { pais, soPrincipal = false } = {}) {
  if (soLevaONome(lugar, registro)) return null;
  if (registro.origem === 'openstreetmap' && tipoDesmente(lugar, registro)) return null;
  const nomes = (registro.nomes ?? [registro.nome]).filter(Boolean);
  const opcoes = {
    tiposDeA: tiposDaCategoria([lugar.tipo, lugar.category]),
    tiposDeB: tiposDaCategoria([registro.categoria]),
    locais: new Set([
      ...palavrasDoNome(lugar.baseCity),
      ...palavrasDoNome((lugar.regionId ?? '').replaceAll('-', ' ')),
      ...palavrasDoPais(pais),
    ]),
  };
  // `coleta:descobrir` põe em `outrosNomes` os nomes que ele mesmo juntou: não valem como prova
  const principais = [lugar.localName, lugar.name];
  const doLugar = soPrincipal || lugar.importancia ? principais : nomesDoLugar(lugar);
  let melhor = null;
  for (const a of doLugar.filter(Boolean)) {
    for (const b of nomes) {
      const grau = compararPar(a, b, opcoes);
      if (grau === 'igual') return 'igual';
      melhor ??= grau;
    }
  }
  return melhor;
}
