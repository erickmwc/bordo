import assert from 'node:assert/strict';
import test from 'node:test';
import { escolher, nomeDoArquivo } from '../escolher-fotos.mjs';

const foto = (nome, extra = {}) => ({
  photoUrl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/${nome}/960px-${nome}`,
  source: `https://commons.wikimedia.org/wiki/File:${nome}`,
  origem: 'busca',
  citaOLugar: true,
  distanciaKm: 0.2,
  ...extra,
});

test('sem prova de que é o lugar, fica sem foto', () => {
  const lugares = { a: { candidatas: [foto('Outra.jpg', { citaOLugar: false })] } };
  assert.deepEqual(escolher(lugares), { a: null });
});

test('pula preto e branco e foto antiga', () => {
  const lugares = {
    a: { candidatas: [foto('Forte_1910.jpg'), foto('Forte.jpg', { pretoEBranco: true }), foto('Forte_2.jpg')] },
  };
  assert.deepEqual(escolher(lugares), { a: 3 });
});

test('achada só pelo nome e sem GPS é homônimo: fica sem foto', () => {
  const lugares = { a: { candidatas: [foto('Lagoa.jpg', { origem: 'nome', distanciaKm: null })] } };
  assert.deepEqual(escolher(lugares), { a: null });
});

test('a mesma foto não vai para dois lugares, e a imagem do artigo escolhe primeiro', () => {
  const lugares = {
    b: { candidatas: [foto('Praia.jpg')] },
    a: { candidatas: [foto('Praia.jpg', { origem: 'artigo' })] },
  };
  assert.deepEqual(escolher(lugares), { a: 1, b: null });
});

test('não repete a foto que outro lugar do guia já tem', () => {
  const lugares = { a: { candidatas: [foto('Praia.jpg')] } };
  assert.deepEqual(escolher(lugares, 'local', [foto('Praia.jpg').photoUrl]), { a: null });
});

test('o nome do arquivo sai igual da página e da miniatura', () => {
  assert.equal(nomeDoArquivo('https://commons.wikimedia.org/wiki/File:Sal_Rei.jpg'), 'Sal Rei.jpg');
  assert.equal(nomeDoArquivo(foto('Sal_Rei.jpg').photoUrl), 'Sal Rei.jpg');
});
