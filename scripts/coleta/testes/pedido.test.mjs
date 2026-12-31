import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passosDaEtapa, resumirLista, validarPedido } from '../rodar-pedido.mjs';

const nomes = (passos) => passos.map(([programa]) => programa);

test('recusa pedido com país, etapa ou região estranhos', () => {
  assert.throws(() => validarPedido({ pais: '../x', etapa: 'lista' }));
  assert.throws(() => validarPedido({ pais: 'SM', etapa: 'publicar' }));
  assert.throws(() => validarPedido({ pais: 'SM', etapa: 'lista', regiao: 'a; rm' }));
  assert.deepEqual(validarPedido({ pais: 'BR-AL', etapa: 'lista' }), {
    pais: 'BR-AL',
    etapa: 'lista',
    regiao: '',
  });
});

test('escolhe os programas de cada etapa', () => {
  const com = (...arquivos) => (nome) => arquivos.includes(nome);
  const pedido = (etapa) => ({ pais: 'SM', etapa, regiao: '' });
  assert.deepEqual(nomes(passosDaEtapa(pedido('lista'), com())), ['descobrir', 'marcar-posicoes']);
  assert.deepEqual(nomes(passosDaEtapa(pedido('lista'), com('regioes.json', 'candidatos.json'))), [
    'cercar',
    'descobrir',
  ]);
  assert.throws(() => passosDaEtapa(pedido('posicoes'), com()));
  assert.throws(() => passosDaEtapa(pedido('conferir'), com()));
  assert.deepEqual(nomes(passosDaEtapa(pedido('conferir'), com('fatos'))), ['baixar', 'conferir']);
});

test('resume a lista do mais importante para o menos', () => {
  const texto = resumirLista([
    { slug: 'b', name: 'B', tipo: 'museu', importancia: { nota: 10 } },
    { slug: 'a', name: 'A', tipo: 'castelo', importancia: { nota: 90 } },
  ]);
  assert.equal(texto.split('\n')[1], '90 | castelo | A |  | a');
});
