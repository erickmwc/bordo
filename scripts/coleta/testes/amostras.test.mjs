import assert from 'node:assert/strict';
import test from 'node:test';
import { amostrasDoLugar } from '../amostras.mjs';

const lugar = { slug: 'farol', name: 'Farol Velho', localName: 'Farol Velho', baseCity: 'Praia' };
const primeira =
  'Farol Velho is a place near the town, on the coast of the island. It was built in 1881 and rebuilt in 1900 after a storm.';
const texto = `${primeira}\nFarol Velho has a white tower, a stone wall and a garden with a view over the harbour.`;

test('da Wikipédia vem o começo do artigo, desde a primeira frase e sem repetir', () => {
  const copias = [{ url: 'https://en.wikipedia.org/wiki/Farol', texto }];
  const achados = amostrasDoLugar(lugar, copias, () => true);
  assert.equal(achados[0].tema, 'comeco');
  assert.equal(achados[0].texto, primeira);
  assert.equal(new Set(achados.map((t) => t.texto)).size, achados.length);
});

test('de outro site continuam no máximo duas passagens curtas', () => {
  const copias = [{ url: 'https://exemplo.org/farol', texto }];
  const achados = amostrasDoLugar(lugar, copias, () => true);
  assert.ok(achados.length <= 2);
  assert.ok(achados.every((t) => t.tema !== 'comeco' && t.texto.length <= 320));
});
