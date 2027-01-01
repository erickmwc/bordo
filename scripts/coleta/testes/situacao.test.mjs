import assert from 'node:assert/strict';
import { test } from 'node:test';
import { juntarRegioes, lerFila, pendencias, proximoTrabalho } from '../situacao.mjs';

const regiao = (id, passo, mais = {}) => ({ id, nome: id, passo, escolhidos: 0, ...mais });
const guia = (cc, regioes, mais = {}) => ({
  cc,
  nome: cc,
  nivel: 'basico',
  regioes,
  ramos: [],
  ocupado: null,
  ...mais,
});
const fila = (texto) => lerFila(texto);

test('vale o passo mais adiantado de cada região', () => {
  const regioes = juntarRegioes(
    [regiao('a', 6)],
    [[regiao('a', 2, { escolhidos: 9 }), regiao('b', 1)], [regiao('b', 3)]],
  );
  assert.deepEqual(
    regioes.map((r) => [r.id, r.passo, r.escolhidos]),
    [
      ['a', 6, 9],
      ['b', 3, 0],
    ],
  );
});

test('região que só existe num ramo velho some, e a do app fica', () => {
  const regioes = juntarRegioes(
    [regiao('no-app', 6)],
    [[regiao('bogota', 2), regiao('boyaca', 1)], [regiao('bogota-e-boyaca', 1)]],
  );
  assert.deepEqual(
    regioes.map((r) => r.id),
    ['no-app', 'bogota', 'boyaca'],
  );
});

test('termina a região mais adiantada antes de abrir outra', () => {
  const guias = [guia('IT', [regiao('veneto', 0), regiao('roma', 4), regiao('toscana', 2)])];
  const t = proximoTrabalho(fila('IT'), guias);
  assert.equal(t.acao, 'regiao');
  assert.equal(t.regiao.id, 'roma');
});

test('pula o país em que outra conversa está mexendo', () => {
  const guias = [
    guia('CO', [regiao('caribe', 1)], { ocupado: 'coleta/co-boyaca' }),
    guia('IT', [regiao('veneto', 0)]),
  ];
  const t = proximoTrabalho(fila('CO,IT'), guias);
  assert.equal(t.cc, 'IT');
  assert.deepEqual(
    t.pulados.map((p) => p.cc),
    ['CO'],
  );
});

test('sem publicação automática, a região montada espera e a fila continua', () => {
  const guias = [guia('IT', [regiao('roma', 5), regiao('veneto', 0)])];
  const t = proximoTrabalho(fila('IT'), guias);
  assert.equal(t.acao, 'regiao');
  assert.equal(t.regiao.id, 'veneto');
  assert.equal(t.montadas[0].regioes[0].id, 'roma');
  assert.equal(proximoTrabalho(fila('IT'), guias, { publicar: true }).acao, 'publicar');
});

test('país sem regiões começa pela divisão, e país pronto não gera trabalho', () => {
  assert.equal(proximoTrabalho(fila('JP'), []).acao, 'dividir');
  const pronto = [guia('MT', [regiao('ilha', 6)])];
  assert.equal(proximoTrabalho(fila('MT'), pronto).acao, 'nada');
  assert.equal(proximoTrabalho(fila('MT:completo'), pronto).acao, 'completar');
  const completo = [guia('MT', [regiao('ilha', 6, { completa: true })])];
  assert.equal(proximoTrabalho(fila('MT:completo'), completo).acao, 'nada');
});

test('recusa fila escrita errado', () => {
  assert.throws(() => lerFila('italia'));
  assert.throws(() => lerFila('IT:tudo'));
});

test('diz o que falta, e restaurante só conta no básico', () => {
  const base = {
    regioes: [regiao('a', 6, { restaurantes: 0 }), regiao('b', 0)],
    lugares: 10,
    fotos: 9,
    pratos: 3,
    obras: 2,
    obrasSemCapa: 1,
    joias: 0,
  };
  assert.deepEqual(pendencias({ nivel: 'completo', ...base }), [
    '1 região sem lugares',
    '1 lugar sem foto',
    '1 obra sem capa',
  ]);
  assert.ok(pendencias({ nivel: 'basico', ...base }).includes('1 região sem restaurantes'));
  assert.deepEqual(pendencias({ nivel: 'basico', ...base, lugares: 0 }), []);
});
