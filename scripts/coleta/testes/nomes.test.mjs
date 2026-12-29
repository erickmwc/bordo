import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grauDoNome } from '../nomes.mjs';

const grau = (lugar, nome, registro = {}) =>
  grauDoNome({ category: 'attraction', ...lugar }, { nome, ...registro }, { pais: 'CV' });

test('aceita o mesmo nome escrito de outro jeito', () => {
  const farol = { name: 'Farol de D. Maria Pia', category: 'viewpoint' };
  assert.equal(grau(farol, 'Farol Dona Maria Pia'), 'igual');
  assert.equal(grau(farol, 'Dona Maria Pia Lighthouse'), 'igual');
  const igreja = { name: 'Igreja de Nossa Senhora do Rosário', category: 'church' };
  assert.equal(grau(igreja, 'Nossa Senhora do Rosario'), 'equivalente');
  assert.equal(grau(igreja, 'Church of Our Lady of the Rosário'), 'igual');
  assert.equal(grau({ name: 'Pombas', category: 'village' }, 'Pombas, Cape Verde'), 'equivalente');
  assert.equal(grau({ name: 'Pombas', category: 'village' }, 'Vila das Pombas'), 'equivalente');
  assert.equal(
    grau({ name: 'Nice Kriola', category: 'restaurant' }, 'Restaurante Nice Kriola', {
      categoria: 'restaurant',
    }),
    'equivalente',
  );
});

test('recusa o comércio que só leva o nome do lugar', () => {
  const casos = [
    [{ name: 'Calheta de São Miguel', category: 'village' }, 'Residencial Calheta São Miguel'],
    [
      { name: 'Tarrafal de São Nicolau', regionId: 'sao-nicolau', category: 'village' },
      'Sao Nicolau Diving',
    ],
    [
      { name: 'Ribeira da Torre e Xoxô', outrosNomes: ['Xoxô', 'Xôxô'], category: 'park' },
      'casa xoxo',
    ],
    [{ name: 'Sal Rei', baseCity: 'Sal Rei', category: 'village' }, 'Churrasqueira Sal Rei'],
  ];
  for (const [lugar, nome] of casos) assert.equal(grau(lugar, nome), null, nome);
  // Sem nenhuma palavra de comércio, a categoria denuncia
  const salRei = { name: 'Sal Rei', category: 'village' };
  assert.equal(grau(salRei, 'Sal Rei', { categoria: 'hotel' }), null);
  assert.equal(grau(salRei, 'Sal Rei', { categoria: 'geographic_entities' }), 'igual');
});

test('a palavra de comércio que o próprio lugar tem não conta', () => {
  assert.equal(grau({ name: 'Casa da Memória', category: 'museum' }, 'Casa da Memoria'), 'igual');
  // A Overture marca errado, mas o nome diz que é o castelo
  assert.equal(
    grau({ name: 'Castelo Negova', category: 'monument' }, 'Castelo Negova', {
      categoria: 'restaurant',
    }),
    'igual',
  );
});

test('tipo diferente ou só o tipo em comum: outro lugar', () => {
  assert.equal(grau({ name: 'Palmeira', category: 'village' }, 'Porto de Palmeira'), null);
  assert.equal(grau({ name: 'Santa Maria', category: 'village' }, 'Praia de Santa Maria'), null);
  assert.equal(grau({ name: 'Igreja de São Filipe' }, 'Catedral de São Filipe'), null);
  assert.equal(grau({ name: 'Praia de Chaves', category: 'park' }, 'Praia de Salamansa'), null);
  assert.equal(
    grau({ name: 'Praia de Chaves', category: 'park' }, 'Chaves', { categoria: 'beach' }),
    'equivalente',
  );
});

test('OpenStreetMap: o tipo da coisa desmente o nome; rio não marca ponto', () => {
  const osm = (lugar, nome, categoria) => grau(lugar, nome, { origem: 'openstreetmap', categoria });
  const gruta = {
    localName: 'Jama pod Babjim zobom',
    outrosNomes: ['Babji zob'],
    category: 'park',
  };
  assert.equal(osm(gruta, 'Babji zob', 'peak'), null);
  assert.equal(osm(gruta, 'Jama pod Babjim zobom', 'cave_entrance'), 'igual');
  const lago = { localName: 'Jezero Črnava', outrosNomes: ['Preddvor'], category: 'park' };
  assert.equal(osm(lago, 'Preddvor', 'village'), null);
  assert.equal(osm(lago, 'Črnava', 'lake'), 'equivalente');
  const bar = { name: 'Morro Curral', category: 'restaurant' };
  assert.equal(osm(bar, 'Monte Curral', 'peak'), null);
  const vila = { name: 'Ribeira da Barca', category: 'village' };
  assert.equal(osm(vila, 'Ribeira da Barca', 'stream'), null);
  assert.equal(osm(vila, 'Ribeira da Barca', 'school'), null);
  assert.equal(osm(vila, 'Ribeira da Barca', 'village'), 'igual');
});

test('nome que a própria descoberta juntou não vale como prova', () => {
  const lugar = { name: 'Monte Trigo', outrosNomes: ['Ponte Alta'], category: 'village' };
  assert.equal(grau(lugar, 'Ponte Alta'), 'igual');
  assert.equal(grau({ ...lugar, importancia: { nota: 20 } }, 'Ponte Alta'), null);
});
