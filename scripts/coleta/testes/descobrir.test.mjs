import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { RAIZES, classificarFicha, classificarItem, classificarRegistro } from '../classes.mjs';
import { ROOT } from '../comum.mjs';
import {
  anotarCitacoes,
  calcularImportancia,
  compararComGuia,
  limparNome,
  montarLista,
} from '../descoberta.mjs';
import { nomeComum } from '../nomes.mjs';
import { idiomasDoPais } from '../wikipedia.mjs';
import { lerGraus, lugaresDaPagina } from '../wikivoyage.mjs';

const PRAIA = classificarItem({ raizes: ['Q40080'], tipos: ['Q40080'] }).classe;
const VILA = classificarItem({ raizes: ['Q486972'], tipos: ['Q532'] }).classe;
const MUSEU = classificarItem({ raizes: ['Q33506'], tipos: ['Q33506'] }).classe;
const DA_OVERTURE = (...ramos) => classificarRegistro({ ramos }).classe;

let numero = 0;
const registro = (origem, nomes, lat, lng, classe, extra = {}) => ({
  origem,
  id: `id-${++numero}`,
  url: `https://${origem.replace(':', '.')}.exemplo/${numero}`,
  licenca: 'CC0-1.0',
  nomes: [nomes].flat(),
  lat,
  lng,
  classe,
  sites: [],
  sinais: {},
  ...extra,
});
const montar = (...registros) => montarLista(registros, { pais: 'CV', idiomas: ['en', 'pt'] });

test('classes: atração fica, comércio, hospedagem e lugar fechado saem com o motivo', () => {
  assert.equal(PRAIA.categoria, 'park');
  assert.equal(PRAIA.grande, true);
  assert.equal(classificarItem({ raizes: ['Q27686'], tipos: ['Q27686'] }).descarte, 'hospedagem');
  assert.equal(classificarItem({ raizes: [], tipos: ['Q34770'] }).descarte, 'não é um lugar');
  // Hotel instalado num palácio continua sendo o palácio
  assert.equal(classificarItem({ raizes: ['Q27686', 'Q16560'] }).classe.tipo, 'palácio');
  assert.equal(
    classificarRegistro({ ramos: ['shopping', 'specialty_store'] }).descarte,
    'comércio comum',
  );
  assert.equal(
    classificarRegistro({
      ramos: ['arts_and_entertainment', 'museum'],
      situacao: 'permanently_closed',
    }).descarte,
    'fechado ou extinto',
  );
  assert.equal(classificarFicha({ tipo: 'ver', fechado: true }).descarte, 'fechado ou extinto');
  assert.equal(new Set(RAIZES).size, RAIZES.length);
});

test('classes: museu extinto sai; ruína e bem tombado com data de fim ficam', () => {
  const fim = ['1974-01-01'];
  assert.equal(classificarItem({ raizes: ['Q33506'], fim }).descarte, 'fechado ou extinto');
  assert.equal(classificarItem({ raizes: ['Q57821'], fim }).descarte, null);
  assert.equal(classificarItem({ raizes: ['Q33506'], fim, patrimonio: ['Q1'] }).descarte, null);
});

test('nomes: o tipo do lugar não depende do idioma', () => {
  assert.equal(nomeComum('Santa Maria Beach'), 'santo maria praia');
  assert.equal(nomeComum('Church of Our Lady of Grace'), 'igreja of nossasenhora of grace');
  assert.equal(limparNome('Fontainhas (Santo Antão)'), 'Fontainhas');
  assert.equal(limparNome('Sinagoga, Cape Verde', ['cape verde']), 'Sinagoga');
  assert.equal(limparNome('Museu, Arte e Cia', ['cape verde']), 'Museu, Arte e Cia');
});

test('repetidos: junta por nome e distância, em idiomas diferentes', () => {
  const { lugares } = montar(
    registro('wikidata', 'Praia de Santa Maria', 16.5975, -22.9071, PRAIA, {
      wikidata: 'Q1',
      sinais: { idiomas: 3 },
    }),
    registro(
      'overture:meta',
      'Santa Maria Beach',
      16.5991,
      -22.9102,
      DA_OVERTURE('geographic_entities', 'land_feature', 'beach'),
      { sinais: { confianca: 0.9 } },
    ),
  );
  assert.equal(lugares.length, 1);
  assert.deepEqual(
    lugares[0].fontes.map((f) => f.origem),
    ['wikidata', 'overture:meta'],
  );
  assert.ok(lugares[0].fontes.every((f) => f.licenca));
  assert.equal(lugares[0].importancia.basesIndependentes, 2);
  assert.equal(lugares[0].posicaoConfirmada, false);
});

test('repetidos: mesmo nome longe, ou de outro tipo, são lugares diferentes', () => {
  const citado = { sinais: { idiomas: 2 } };
  const { lugares } = montar(
    registro('wikidata', 'Ponta Preta', 16.5891, -22.9312, PRAIA, { wikidata: 'Q1', ...citado }),
    registro('wikidata', 'Ponta Preta', 15.2871, -23.7601, PRAIA, { wikidata: 'Q2', ...citado }),
    registro('wikidata', 'Santa Maria', 16.5981, -22.9052, VILA, { wikidata: 'Q3', ...citado }),
    registro('wikidata', 'Praia Santa Maria', 16.5975, -22.9071, PRAIA, {
      wikidata: 'Q4',
      ...citado,
    }),
  );
  assert.equal(lugares.length, 4);
  assert.equal(new Set(lugares.map((l) => l.slug)).size, 4);
});

test('lista: restaurante só entra quando um guia de viagem o cita', () => {
  const comida = DA_OVERTURE('food_and_drink', 'restaurant');
  const bar = (nome, lat) =>
    registro('overture:meta', nome, lat, -23.5, comida, { sinais: { confianca: 0.9 } });
  const citado = bar('Quintal da Música', 14.9181);
  anotarCitacoes(
    [citado],
    [
      {
        idioma: 'en',
        titulo: 'Praia',
        url: 'https://en.wikivoyage.org/wiki/Praia',
        licenca: 'CC-BY-SA-4.0',
        posicao: { lat: 14.92, lng: -23.51 },
        texto: 'At night, try the Quintal da Musica, with live music.',
      },
    ],
  );
  const { lugares, descartados } = montar(citado, bar('Bar do Zé Manel', 14.9301));
  assert.deepEqual(
    lugares.map((l) => l.name),
    ['Quintal da Música'],
  );
  assert.equal(lugares[0].category, 'restaurant');
  assert.equal(descartados[0].motivo, 'comércio comum');
});

test('lista: só um nome no mapa sai, e negócio marcado como atração também', () => {
  const historico = DA_OVERTURE('cultural_and_historic', 'historic_site');
  const { lugares, descartados } = montar(
    registro('wikidata', 'Ribeira Funda', 16.6512, -24.3112, VILA, { wikidata: 'Q1' }),
    registro('overture:meta', 'Pensão Carioca', 16.8812, -24.9912, historico, {
      sinais: { confianca: 0.9 },
    }),
    registro('overture:meta', 'Ruínas do Porto', 16.8412, -24.9412, historico, {
      sinais: { confianca: 0.2 },
    }),
  );
  assert.deepEqual(lugares, []);
  assert.deepEqual(descartados.map((d) => d.motivo).sort(), [
    'comércio comum',
    'registro pouco confiável',
    'só um nome no mapa',
  ]);
});

test('lista: o nome corrige o tipo errado da Overture', () => {
  const { lugares } = montar(
    registro(
      'wikidata',
      'Palácio do Povo',
      16.88647,
      -24.98689,
      classificarItem({
        raizes: ['Q811430'],
        tipos: ['Q811430'],
      }).classe,
      { wikidata: 'Q1', sinais: { idiomas: 4 } },
    ),
    registro('overture:meta', 'Palácio do Povo', 16.8866, -24.9871, PRAIA, {
      sinais: { confianca: 0.9 },
    }),
  );
  assert.equal(lugares[0].tipo, 'palácio');
});

test('importância: cresce com idiomas, guias e bases, e fica entre 0 e 100', () => {
  const nota = (...rs) => calcularImportancia(rs).nota;
  const base = registro('wikidata', 'X', 15.1, -23.6, MUSEU, { sinais: { idiomas: 1 } });
  const famoso = registro('wikidata', 'X', 15.1, -23.6, MUSEU, {
    sinais: { idiomas: 60, patrimonio: true, patrimonioMundial: true },
    sites: ['https://x.exemplo/'],
  });
  const guia = registro('wikivoyage:en', 'X', 15.1, -23.6, MUSEU);
  const outroGuia = registro('wikivoyage:de', 'X', 15.1, -23.6, MUSEU);
  const overture = registro('overture:meta', 'X', 15.1, -23.6, MUSEU, { sinais: { confianca: 1 } });
  assert.ok(nota(base) < nota(base, guia));
  assert.ok(nota(base, guia) < nota(base, guia, overture));
  assert.equal(nota(famoso, guia, outroGuia, overture), 100);
  // A Wikipédia e a Wikidata são a mesma base
  const artigo = registro('wikipedia:en', 'X', 15.1, -23.6, null);
  assert.equal(calcularImportancia([base, artigo]).basesIndependentes, 1);
});

test('Wikivoyage: lê a ficha em vários idiomas, com graus, link e lugar fechado', () => {
  const texto = `Intro {{pagebanner|x.jpg}}
{{see
| name=[[Forte Real|Forte Real de São Filipe]] | alt=Old Fort | url=https://forte.exemplo
| lat=14.91572 | long=-23.60611 | wikidata=Q123
| content=A {{km|2}} walk | hours= }}
* {{coma | nome=Café Sofia | lat=14°55'10.73N | long=23°30'26.78W | sobre= }}
{{vCard | type = hotel | name = Hotel X | lat = 14.9 | long = -23.5}}
{{Voir | nom=Musée Y | latitude= | longitude= | description=Fermé. Définitivement fermé }}
{{marker | type=city | name=Praia | lat=14.92 | long=-23.51}}`;
  const lugares = lugaresDaPagina({ idioma: 'en', titulo: 'Cidade Velha', texto });
  assert.deepEqual(
    lugares.map((l) => [l.tipo, l.nomes[0], l.lat]),
    [
      ['ver', 'Forte Real de São Filipe', 14.91572],
      ['comer', 'Café Sofia', 14.919647],
      ['dormir', 'Hotel X', 14.9],
      ['ver', 'Musée Y', null],
      ['cidade', 'Praia', 14.92],
    ],
  );
  assert.equal(lugares[0].wikidata, 'Q123');
  assert.deepEqual(lugares[0].sites, ['https://forte.exemplo']);
  assert.equal(lugares[0].url, 'https://en.wikivoyage.org/wiki/Cidade_Velha');
  assert.equal(lugares[3].fechado, true);
  assert.equal(lerGraus('abc'), null);
});

test('comparação: só conta nome igual ali perto; a cidade não vale pelo mercado', () => {
  const { lugares } = montar(
    registro('wikidata', 'Assomada', 15.0951, -23.6651, VILA, {
      wikidata: 'Q1',
      sinais: { idiomas: 8 },
      artigos: [{ projeto: 'wikipedia', idioma: 'en', titulo: 'Assomada', url: 'https://a' }],
    }),
  );
  const publicado = (slug, name, category, extra = {}) => ({
    slug,
    name,
    category,
    lat: 15.0962,
    lng: -23.6661,
    ...extra,
  });
  const artigo = { wikipediaTitle: 'Assomada', wikipediaLang: 'en' };
  const { encontrados, soOArredor, faltam } = compararComGuia(
    [
      publicado('vila', 'Assomada e o centro', 'village'),
      publicado('mercado', 'Mercado de Assomada', 'experience', artigo),
      publicado('festa', 'Festa de Assomada', 'experience'),
    ],
    lugares,
  );
  assert.deepEqual(
    encontrados.map((e) => e.slug),
    ['vila'],
  );
  assert.deepEqual(
    soOArredor.map((e) => e.slug),
    ['mercado'],
  );
  assert.deepEqual(
    faltam.map((e) => e.slug),
    ['festa'],
  );
});

test('idiomas: país fora da lista usa o idioma principal dele', () => {
  assert.deepEqual(idiomasDoPais('CV'), ['en', 'pt']);
  assert.deepEqual(idiomasDoPais('IS'), ['en', 'is', 'pt']);
  assert.deepEqual(idiomasDoPais('BR-AL'), ['en', 'pt']);
});

test('comando: explica o que falta sem ir à internet', () => {
  const rodar = (...args) =>
    spawnSync('node', [path.join(ROOT, 'scripts/coleta/descobrir.mjs'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
    });
  assert.match(rodar().stderr, /Informe o código do país/);
  assert.match(rodar('CV', '--minimo', 'muito').stderr, /número de 0 a 100/);
  assert.match(rodar('ZZ', '--comparar').stderr, /Não há guia publicado/);
  assert.match(rodar('CV', '--area', '1,2,3').stderr, /"area" inválida/);
});

test('compras: feira e livraria citadas por um guia ficam; shopping e loja sem posição saem', () => {
  const loja = classificarFicha({ tipo: 'comprar', lat: 38.71 }).classe;
  assert.equal(classificarFicha({ tipo: 'comprar' }).descarte, 'comércio comum');
  const shopping = classificarItem({ raizes: ['Q11315'], tipos: ['Q11315'] }).classe;
  const { lugares, descartados } = montar(
    registro('wikivoyage:en', 'Livraria Bertrand', 16.5975, -22.9071, loja),
    registro('wikivoyage:en', 'Centro Comercial do Mar', 16.6975, -22.9071, loja),
    registro('wikidata', 'Colombo', 16.7975, -22.9071, shopping, { wikidata: 'Q1' }),
    registro('wikivoyage:en', 'Colombo', 16.7975, -22.9071, loja, { wikidata: 'Q1' }),
  );
  assert.deepEqual(
    lugares.map((l) => l.name),
    ['Livraria Bertrand'],
  );
  assert.deepEqual(
    descartados.map((d) => d.motivo),
    ['comércio comum', 'comércio comum'],
  );
});

test('estação: só a tombada e conhecida fica, e não se mistura com a praça de mesmo nome', () => {
  const daEstacao = (patrimonio) =>
    classificarItem({ raizes: ['Q55488'], tipos: ['Q55488'], patrimonio });
  assert.equal(daEstacao([]).descarte, 'transporte');
  const { classe } = daEstacao(['Q1']);
  const praca = classificarItem({ raizes: ['Q174782'], tipos: ['Q174782'] }).classe;
  const { lugares, descartados } = montar(
    registro('wikidata', 'Rossio', 16.5975, -22.9071, praca, {
      wikidata: 'Q1',
      sinais: { idiomas: 20 },
    }),
    registro('wikidata', 'Rossio', 16.5979, -22.9075, classe, {
      wikidata: 'Q2',
      sinais: { idiomas: 17 },
    }),
    registro('wikidata', 'Parada Velha', 16.6975, -22.9071, classe, {
      wikidata: 'Q3',
      sinais: { idiomas: 2 },
    }),
  );
  assert.deepEqual(
    lugares.map((l) => l.tipo),
    ['praça', 'estação'],
  );
  assert.deepEqual(
    descartados.map((d) => d.motivo),
    ['transporte'],
  );
});
