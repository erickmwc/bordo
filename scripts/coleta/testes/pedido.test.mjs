import assert from 'node:assert/strict';
import { test } from 'node:test';
import { juntarCaixas } from '../area.mjs';
import { criarCerca, regiaoDoPonto } from '../cercas.mjs';
import { juntarListas, repartirPorRegiao } from '../descobrir.mjs';
import { juizDaLista, passosDaEtapa, resumirLista, validarPedido } from '../rodar-pedido.mjs';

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
  const com =
    (...arquivos) =>
    (nome) =>
      arquivos.includes(nome);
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
  assert.equal(texto.split('\n')[1], '90 | castelo | A |  |  | a');
});

test('lista de uma região passa a região para a descoberta', () => {
  const passos = passosDaEtapa({ pais: 'AR', etapa: 'lista', regiao: 'norte' }, () => true);
  assert.deepEqual(passos, [
    ['cercar', 'AR'],
    ['descobrir', 'AR', '--regiao', 'norte'],
  ]);
});

test('junta as caixas que se cruzam e separa as distantes', () => {
  const areas = juntarCaixas(
    [
      [-34.7, -58.5, -34.5, -58.3],
      [-34.5, -58.6, -34.4, -58.5],
      [-24.8, -65.5, -24.7, -65.3],
    ],
    0.35,
  );
  assert.equal(areas.length, 2);
  assert.ok(areas[0].west <= -58.9 && areas[0].east >= -58.0);
});

test('corta a lista por região e diz quantos ficaram de fora', () => {
  const lugar = (slug, nota) => ({ slug, name: slug, regionId: 'r', importancia: { nota } });
  const texto = resumirLista([lugar('a', 1), lugar('b', 2), lugar('c', 3)], { porRegiao: 2 });
  assert.match(texto, /c\n.*b\n\(mais 1 em descobertos/s);
});

test('posições de uma região procuram só os lugares dela', () => {
  const passos = passosDaEtapa({ pais: 'IT', etapa: 'posicoes', regiao: 'toscana' }, () => true);
  const identidade = passos.find(([programa]) => programa === 'identidade');
  assert.deepEqual(identidade, ['identidade', 'IT', '--regiao', 'toscana']);
});

test('descoberta: restaurante sai; cidades e lugares fora da cerca vão para o fim', () => {
  const lugar = (slug, tipo, nota, lat = 1) => ({
    slug,
    name: slug,
    tipo,
    lat,
    importancia: { nota },
  });
  const lugares = [
    lugar('vila', 'cidade ou vila', 95),
    lugar('bar', 'comida e bebida', 90),
    lugar('longe', 'museu', 80, 9),
    lugar('museu', 'museu', 70),
  ];
  const julgar = ({ lat }) => ({ situacao: lat > 5 ? 'fora' : 'dentro' });
  const linhas = resumirLista(lugares, { descoberta: true, julgar }).trim().split('\n');
  assert.deepEqual(
    linhas.slice(1, 5).map((l) => l.split(' | ').at(-1)),
    ['museu', '', 'CIDADES E VILAS', 'vila'],
  );
  assert.match(linhas.slice(5).join('\n'), /FORA DA CERCA.*\n.*longe\n\(mais 1 .*restaurantes/);
  // Os já escolhidos aparecem todos
  assert.equal(resumirLista(lugares, { julgar }).trim().split('\n').length, 5);
});

const CERCAS = {
  regioes: {
    capital: { cidades: { Capital: { caixas: [[10, 10, 10.1, 10.1]] } } },
    costa: { cidades: { Porto: { caixas: [[10.3, 10, 10.4, 10.1]] } } },
  },
};

test('o que a busca da capital acha fora dela serve para a outra região', () => {
  assert.equal(regiaoDoPonto(CERCAS, { lat: 10.05, lng: 10.05 }), 'capital');
  assert.equal(regiaoDoPonto(CERCAS, { lat: 12, lng: 10.05 }), null);
  const lugar = (slug, lat) => ({ slug, name: slug, lat, lng: 10.05, importancia: { nota: 50 } });
  const daCapital = repartirPorRegiao(
    [lugar('museu', 10.05), lugar('farol', 10.35), lugar('ilha', 10.42), lugar('serra', 12)],
    'capital',
    CERCAS,
  );
  const regioes = (lista) => Object.fromEntries(lista.map((l) => [l.slug, l.regionId]));
  assert.deepEqual(regioes(daCapital), {
    museu: 'capital',
    farol: 'costa',
    ilha: 'costa',
    serra: 'capital',
  });
  // A busca da costa refaz o farol, e a ilha que só a da capital achou continua
  const daCosta = repartirPorRegiao([lugar('farol', 10.35)], 'costa', CERCAS);
  const juntas = juntarListas(juntarListas([], daCapital, 'capital'), daCosta, 'costa');
  assert.equal(juntas.length, 4);
  assert.equal(juntas.find((l) => l.slug === 'farol').achadoEm, undefined);
  // Repetir a busca da capital não duplica nada
  const outraVez = repartirPorRegiao(
    [lugar('museu', 10.05), lugar('ilha', 10.42)],
    'capital',
    CERCAS,
  );
  assert.deepEqual(
    juntarListas(juntas, outraVez, 'capital')
      .map((l) => l.slug)
      .sort(),
    ['farol', 'ilha', 'museu'],
  );
});

test('capital sozinha na região: o que está longe dela vai para a seção separada', () => {
  const julgar = juizDaLista(CERCAS, criarCerca(CERCAS));
  const lugar = (lat) => ({ slug: 'x', regionId: 'capital', lat, lng: 10.05 });
  assert.equal(julgar(lugar(10.05)).situacao, 'dentro');
  assert.equal(julgar(lugar(12)).situacao, 'fora');
});
