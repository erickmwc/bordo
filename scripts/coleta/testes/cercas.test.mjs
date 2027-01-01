import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contornoDoPais } from '../area.mjs';
import { cercarCidades, criarCerca, opcaoNaCerca, regiaoNoMapa } from '../cercas.mjs';
import { ROOT, lerJson } from '../comum.mjs';
import { avaliarPosicoes } from '../posicoes.mjs';

const caixa = (lat, lng, meio = 0.02) => [lat - meio, lng - meio, lat + meio, lng + meio];
let proximo = 0;
const limite = (nome, lat, lng, extra = {}) => ({
  id: `l${proximo++}`,
  nomes: [nome],
  tipo: 'locality',
  caixa: extra.contorno === false ? [lat, lng, lat, lng] : caixa(lat, lng, extra.meio),
  contorno: true,
  divisao: null,
  populacao: 0,
  ...extra,
});
const LIMITES = [
  limite('L-Imdina', 35.887, 14.406),
  limite('Ir-Rabat', 35.88, 14.38),
  limite('Il-Mosta', 35.91, 14.42),
  { ...limite('Ir-Rabat', 36.043, 14.24), nomes: ['Ir-Rabat', 'Victoria'] },
  limite('Ix-Xagħra', 36.055, 14.268),
];
const REGIOES = cercarCidades(
  {
    norte: [
      ['Mdina', 'Mdina'],
      ['Rabat', 'Mdina'],
      ['Mosta', 'Mdina'],
    ],
    gozo: [
      ['Victoria', 'Victoria'],
      ['Xagħra', 'Victoria'],
      ['Comino', 'Victoria'],
    ],
  },
  LIMITES,
);
const RABAT = { slug: 'rabat', city: 'Rabat', baseCity: 'Mdina', regionId: 'norte' };
const VICTORIA = { slug: 'victoria', city: 'Victoria', baseCity: 'Victoria', regionId: 'gozo' };

test('duas Rabat no país: cada região fica com a sua, e uma não serve para a outra', () => {
  const julgar = criarCerca({ regioes: REGIOES }, contornoDoPais('MT'));
  assert.equal(julgar({ ...RABAT, lat: 35.8817, lng: 14.3989 }).situacao, 'dentro');
  assert.equal(julgar({ ...VICTORIA, lat: 36.0436, lng: 14.2431 }).situacao, 'dentro');
  const trocada = julgar({ ...RABAT, lat: 36.0436, lng: 14.2431 });
  assert.deepEqual([trocada.situacao, trocada.nivel], ['fora', 'cidade']);
  assert.equal(julgar({ ...VICTORIA, lat: 35.8817, lng: 14.3989 }).situacao, 'fora');
  assert.equal(julgar({ ...RABAT, lat: 34.008, lng: -6.854 }).nivel, 'pais');
});

test('cidade sem limite nos mapas: vai para conferência, e o ajuste à mão resolve', () => {
  const blueLagoon = {
    slug: 'x',
    city: 'Comino',
    baseCity: 'Victoria',
    regionId: 'gozo',
    lat: 36.014,
    lng: 14.323,
  };
  assert.deepEqual(REGIOES.gozo.semCerca, ['Comino']);
  assert.equal(criarCerca({ regioes: REGIOES })(blueLagoon).situacao, 'conferir');
  const dados = { regioes: REGIOES, ajustes: { 'gozo|Comino': [36.0, 14.31, 36.02, 14.35] } };
  assert.equal(criarCerca(dados)(blueLagoon).situacao, 'dentro');
});

test('lugar liberado à mão passa pela cerca da cidade, mas nunca vai parar em outro país', () => {
  const dados = { regioes: REGIOES, liberados: { rabat: 'conferido' } };
  const julgar = criarCerca(dados, contornoDoPais('MT'));
  assert.equal(julgar({ ...RABAT, lat: 36.0436, lng: 14.2431 }).situacao, 'dentro');
  assert.equal(julgar({ ...RABAT, lat: 34.008, lng: -6.854 }).situacao, 'fora');
});

test('lugar liberado: valem as provas perto da posição conferida, e não as do homônimo', () => {
  const julgar = criarCerca({ regioes: REGIOES, liberados: { rabat: 'conferido' } });
  const rural = { ...RABAT, lat: 35.99, lng: 14.33 };
  const aoLado = { lat: 35.9905, lng: 14.3302 };
  assert.equal(opcaoNaCerca(julgar, rural, aoLado), true);
  assert.equal(opcaoNaCerca(julgar, rural, { lat: 36.0436, lng: 14.2431 }), false);
  assert.equal(opcaoNaCerca(julgar, { ...rural, slug: 'outro' }, aoLado), false);
  assert.equal(opcaoNaCerca(julgar, RABAT, aoLado), false);
});

test('homônimos à mesma distância da base: nenhum é negado', () => {
  const { r } = cercarCidades(
    {
      r: [
        ['Base', 'Base'],
        ['Vila', 'Base'],
      ],
    },
    [limite('Base', 40, -3), limite('Vila', 40.3, -3), limite('Vila', 39.65, -3)],
  );
  const julgar = criarCerca({ regioes: { r } });
  for (const lat of [40.3, 39.65]) {
    assert.equal(
      julgar({ slug: 'v', city: 'Vila', baseCity: 'Base', regionId: 'r', lat, lng: -3 }).situacao,
      'dentro',
    );
  }
});

test('a cidade-base é a capital, e não o bairro nem a província de mesmo nome', () => {
  const { cl } = cercarCidades({ cl: [['Salamanca', 'Salamanca']] }, [
    limite('Salamanca', 40.43, -3.68, { tipo: 'macrohood', populacao: 147707 }),
    limite('Salamanca', 40.96, -5.66, { populacao: 0 }),
    limite('Salamanca', 40.8, -6, { tipo: 'county', meio: 0.8 }),
  ]);
  assert.deepEqual(cl.cidades.Salamanca.caixas, [[40.94, -5.68, 40.98, -5.64]]);
});

test('posição e opção das bases fora da cerca são negadas', () => {
  const julgar = criarCerca({ regioes: REGIOES }, contornoDoPais('MT'));
  assert.equal(opcaoNaCerca(julgar, RABAT, { lat: 36.0436, lng: 14.2431 }), false);
  const opcao = (origem, lat, lng) => ({ origem, nome: 'Rabat', lat, lng, nomeIgual: true });
  const [errada, vazia] = avaliarPosicoes(
    [
      { ...RABAT, name: 'Rabat', category: 'village', lat: 36.04361, lng: 14.24312 },
      {
        ...RABAT,
        slug: 'rabat-2',
        name: 'Rabat',
        category: 'village',
        opcoesDePosicao: [
          opcao('wikidata', 36.04361, 14.24312),
          opcao('overture:meta', 36.04372, 14.24331),
        ],
      },
    ],
    { pais: 'MT', contorno: contornoDoPais('MT'), julgar },
  );
  assert.equal(errada.situacao, 'reprovada');
  assert.match(errada.motivos[0], /fora da cerca da cidade "Rabat"/);
  assert.equal(vazia.lat, undefined);
  assert.equal(vazia.situacao, 'em_duvida');
});

test('região no link: a dada à mão ou o estado da cidade de nome repetido', () => {
  const dados = {
    pais: 'PT',
    nomeNoMapa: { gozo: 'Gozo' },
    regioes: {
      algarve: {
        cidades: { Luz: { repetido: true, divisao: 'Faro' }, Tavira: { divisao: 'Faro' } },
      },
    },
  };
  assert.equal(regiaoNoMapa(dados, { city: 'Luz', regionId: 'algarve' }), 'Faro');
  assert.equal(regiaoNoMapa(dados, { city: 'Tavira', regionId: 'algarve' }), null);
  assert.equal(regiaoNoMapa(dados, { city: 'Victoria', regionId: 'gozo' }), 'Gozo');
});

test('os guias prontos: só ficam sem link os lugares da lista de negados', () => {
  for (const pais of ['MT', 'BA', 'PL']) {
    const { negados } = lerJson(`${ROOT}/data/cercas/conferencia/${pais}.json`);
    const { places } = lerJson(`${ROOT}/apps/web/public/recommendations/${pais}.json`);
    assert.deepEqual(
      places
        .filter((p) => p.outsideFence)
        .map((p) => p.slug)
        .sort(),
      negados.map((n) => n.slug).sort(),
    );
  }
});
