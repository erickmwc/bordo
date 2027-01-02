import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conferirCidades, dentroDoContorno, repartirEmBases } from '../cidades.mjs';

const cercas = {
  regioes: {
    eixo: {
      cidades: { Pereira: { caixas: [[4.7, -75.8, 4.9, -75.6]] } },
    },
  },
};
const lugar = (campos) => ({
  slug: 'm',
  name: 'Museo de Arte',
  regionId: 'eixo',
  city: 'Pereira',
  baseCity: 'Pereira',
  lat: 4.8,
  lng: -75.7,
  ...campos,
});
const conferir = (l, opcoes = [], foraDaCerca = () => false) =>
  conferirCidades([l], { cercas, foraDaCerca, opcoes: new Map([[l.slug, opcoes]]) });

test('a cidade errada e a posição de outro canto do país não passam', () => {
  assert.deepEqual(conferir(lugar()), []);
  assert.match(conferir(lugar(), [], () => true)[0].motivo, /fora de "Pereira"/);
  assert.match(conferir(lugar({ lat: 1.2 }))[0].motivo, /km de "Pereira"/);
});

test('posição longe da cidade não passa quando outra base põe o mesmo nome dentro dela', () => {
  const longe = lugar({ lat: 5.3 });
  const dentro = { nome: 'Museo de Arte', lat: 4.81, lng: -75.7 };
  assert.match(
    conferir(longe, [{ ...dentro, origem: 'openstreetmap' }])[0].motivo,
    /openstreetmap/,
  );
  // Agência de passeio com o nome do lugar
  assert.deepEqual(conferir(longe, [{ ...dentro, origem: 'overture:meta' }]), []);
  assert.deepEqual(conferir(longe), []);
});

test('cidade longe vira base; vizinha continua como passeio da principal', () => {
  const em = (city, lat, n) =>
    Array.from({ length: n }, (_, i) => ({ slug: `${city}${i}`, city, lat, lng: 0 }));
  const { bases, lugares } = repartirEmBases(
    [...em('Cali', 0, 5), ...em('Vizinha', 0.2, 4), ...em('Pasto', 2, 3), ...em('Vila', 2.1, 1)],
    { cidadeBase: 'Cali', cidades: ['Cali', 'Vizinha', 'Pasto'] },
  );
  assert.deepEqual(bases, ['Cali', 'Pasto']);
  const base = (city) => lugares.find((l) => l.city === city);
  assert.equal(base('Vizinha').baseCity, 'Cali');
  assert.equal(base('Vizinha').distanceFromBaseKm, 22);
  assert.equal(base('Vila').baseCity, 'Pasto');
  assert.equal(base('Pasto').isOutsideBaseCity, false);
});

test('o buraco do contorno não conta como dentro', () => {
  const anel = (a, b) => [
    [a, a],
    [b, a],
    [b, b],
    [a, b],
    [a, a],
  ];
  const contorno = { type: 'Polygon', coordinates: [anel(0, 10), anel(4, 6)] };
  assert.equal(dentroDoContorno(contorno, { lat: 2, lng: 2 }), true);
  assert.equal(dentroDoContorno(contorno, { lat: 5, lng: 5 }), false);
});
