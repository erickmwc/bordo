import assert from 'node:assert/strict';
import { test } from 'node:test';
import { julgarItem, resolverDisputas } from '../codigos-wikidata.mjs';

const ponte = {
  slug: 'ponte-carlos',
  name: 'Ponte Carlos',
  localName: 'Karlův most',
  city: 'Praga',
  category: 'monument',
  lat: 50.0865,
  lng: 14.4114,
};
const item = (dados) => ({
  nomes: ['Karlův most', 'Charles Bridge'],
  pontos: [{ lat: 50.0866, lng: 14.4115 }],
  tipos: ['Q12280'],
  cidade: false,
  ...dados,
});

test('código: aceita item de mesmo nome no mesmo ponto', () => {
  const { motivo, nota, metros } = julgarItem(ponte, item());
  assert.equal(motivo, undefined);
  assert.ok(nota > 0.99 && metros < 50);
});

test('código: recusa homônimo longe, cidade, pessoa e item sem posição', () => {
  const recusa = (dados, opcoes) => julgarItem(ponte, item(dados), opcoes).motivo;
  assert.match(recusa({ pontos: [{ lat: 50.2, lng: 14.4 }] }), /a posição do item fica a/);
  assert.match(
    recusa({ pontos: [{ lat: 50.2, lng: 14.4 }] }, { doArtigo: true }),
    /a posição do item fica a/,
  );
  assert.match(recusa({ cidade: true, nomes: ['Praga', 'Praha'] }), /cidade/);
  assert.match(recusa({ cidade: true }), /cidade/);
  const bairro = { ...ponte, category: 'attraction' };
  assert.equal(julgarItem(bairro, item({ cidade: true })).motivo, undefined);
  assert.match(recusa({ tipos: ['Q5'] }), /não é um lugar/);
  assert.match(recusa({ pontos: [] }), /não tem posição/);
});

test('código: artigo indicado no lugar não basta quando o nome é outro', () => {
  const praca = item({ nomes: ['Malostranské náměstí'] });
  assert.match(julgarItem(ponte, praca, { doArtigo: true }).motivo, /nome/);
});

test('código: nome só parecido vale com artigo e não vale sem ele', () => {
  const parecido = item({ nomes: ['Karlův kamenný most'] });
  assert.equal(julgarItem(ponte, parecido, { doArtigo: true }).motivo, undefined);
  assert.match(julgarItem(ponte, parecido).motivo, /nome/);
});

test('código: dois lugares com o mesmo item, fica o de nome mais parecido', () => {
  const { codigos, repetidos } = resolverDisputas(
    new Map([
      ['a', { id: 'Q1', nota: 0.6, metros: 5 }],
      ['b', { id: 'Q1', nota: 1, metros: 90 }],
      ['c', { id: 'Q2', nota: 1, metros: 0 }],
    ]),
  );
  assert.deepEqual(
    [...codigos],
    [
      ['b', 'Q1'],
      ['c', 'Q2'],
    ],
  );
  assert.deepEqual([...repetidos], [['a', { id: 'Q1', motivo: 'mesmo item de "b"' }]]);
});
