import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chaveDaFrase, montarAutomaticos } from '../juntar-automatica.mjs';

const base = { regionId: 'r', categoria: 'museum', lat: -34.6, lng: -58.4, idioma: 'es' };
const curados = [
  {
    slug: 'x',
    name: 'Teatro Colón',
    regionId: 'r',
    city: 'A',
    baseCity: 'A',
    lat: -34.6,
    lng: -58.38,
  },
];
const cercas = { regioes: { r: { cidades: { A: { caixas: [[-35, -59, -34, -58]] } } } } };

test('tira o que a curadoria já tem e o que ficou sem tradução', () => {
  const frase = 'El Museo B es un museo.';
  const { prontos, contagem } = montarAutomaticos({
    lugares: [
      { ...base, slug: 'colon', nome: 'Teatro Colón', frases: ['x'] },
      { ...base, slug: 'b', nome: 'Museo B', frases: [frase] },
      { ...base, slug: 'c', nome: 'Museo C', frases: ['sem tradução'] },
    ],
    traducoes: { [chaveDaFrase(frase, 'es')]: 'O Museu B é um museu.' },
    curados,
    cercas,
  });
  assert.deepEqual(contagem, { jaNaCuradoria: 1, semTraducao: 1, semCidadeBase: 0 });
  assert.equal(prontos[0].summary, 'O Museu B é um museu.');
  assert.equal(prontos[0].city, 'A');
  assert.equal(prontos[0].isOutsideBaseCity, false);
});
