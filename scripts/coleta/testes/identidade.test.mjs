import assert from 'node:assert/strict';
import { test } from 'node:test';
import { areaDoGuia, dentroDaArea } from '../area.mjs';
import { lugaresDaRegiao } from '../identidade.mjs';
import {
  confirmarPosicao,
  criarBuscaPorNome,
  criarPesos,
  limiteDoLugar,
  melhorSemelhanca,
  organizarOpcoes,
  provasGuardadas,
  semelhanca,
} from '../posicoes.mjs';

const opcao = (origem, lat, lng, extra = {}) => ({
  origem,
  nome: 'X',
  lat,
  lng,
  semelhanca: 1,
  pais: 'ME',
  ...extra,
});
const opcoes = (...lista) => organizarOpcoes(lista).opcoes;
const PREDIO = { name: 'Museu', localName: 'Muzej', category: 'museum' };

test('nomes: acento, cirílico, grafia e cidade não separam o mesmo lugar', () => {
  assert.equal(semelhanca('Đurđevića Tara', 'Djurdjevica Tara'), 1);
  assert.equal(semelhanca('Црно језеро', 'Crno jezero'), 1);
  assert.equal(semelhanca('Crno jezero', 'Zabljak,Crno jezero.', { cidade: 'Žabljak' }), 1);
  assert.ok(semelhanca('Crno jezero', 'Restoran Crno jezero') < 1);
  assert.equal(semelhanca('Crno jezero', 'Muzej grada'), 0);
});

test('nomes: "Stari grad" de outra cidade não é o de Kotor', () => {
  const lugar = {
    name: 'Centro antigo de Kotor',
    localName: 'Stari grad Kotor',
    baseCity: 'Kotor',
  };
  assert.equal(melhorSemelhanca(lugar, { nomes: ['Stari grad'], localidade: 'Kotor' }), 1);
  assert.ok(melhorSemelhanca(lugar, { nomes: ['Stari grad'], localidade: 'Budva' }) < 1);
});

test('opções: todas ficam, com a distância entre elas', () => {
  const lista = opcoes(
    opcao('overture:meta', 43.146, 19.09),
    opcao('overture:meta', 42.205, 18.947),
  );
  assert.equal(lista.length, 2);
  assert.equal(lista[0].distanciasM[0], 0);
  assert.ok(lista[0].distanciasM[1] > 100_000);
});

test('posição: confirma com duas origens independentes até 300 m', () => {
  const perto = opcoes(
    opcao('overture:meta', 42.4247, 18.7712),
    opcao('wikipedia:en', 42.4255, 18.772),
  );
  const resultado = confirmarPosicao(PREDIO, perto, 'ME');
  assert.equal(resultado.confirmada, true);
  assert.equal(resultado.lat, 42.4247);
});

test('posição: não confirma longe, com a mesma origem, em outro país ou nome só parecido', () => {
  const a = opcao('overture:meta', 42.4247, 18.7712);
  const negar = (b, lugar = PREDIO) =>
    assert.equal(confirmarPosicao(lugar, opcoes(a, b), 'ME').confirmada, false);
  negar(opcao('wikipedia:en', 42.4297, 18.7712)); // 556 m
  negar(opcao('overture:meta', 42.4247, 18.7713));
  negar(opcao('overture:foursquare', 42.4247, 18.7713, { pais: 'BA' }));
  negar(opcao('wikipedia:en', 42.4247, 18.7713, { semelhanca: 0.8 }));
  // A posição escrita à mão está longe das duas
  negar(opcao('wikipedia:en', 42.4247, 18.7713), { ...PREDIO, lat: 43, lng: 19 });
  negar(opcao('wikipedia:en', 42.4247, 18.7712)); // o mesmíssimo ponto: cópia
  // Idiomas da Wikipédia não são independentes entre si
  const wikis = opcoes(
    opcao('wikipedia:en', 42.4247, 18.7712),
    opcao('wikipedia:sr', 42.4248, 18.7712),
  );
  assert.equal(confirmarPosicao(PREDIO, wikis, 'ME').confirmada, false);
});

test('posição: lago, parque, cânion e vila aceitam até 1.000 m', () => {
  const lago = { name: 'Lago Negro', localName: 'Crno jezero', category: 'attraction' };
  assert.equal(limiteDoLugar(lago), 1000);
  assert.equal(limiteDoLugar({ name: 'Perast', category: 'village' }), 1000);
  assert.equal(limiteDoLugar(PREDIO), 300);
  const lista = opcoes(
    opcao('overture:meta', 43.1483, 19.0909),
    opcao('wikipedia:en', 43.1433, 19.0875),
  );
  assert.equal(confirmarPosicao(lago, lista, 'ME').confirmada, true);
  assert.equal(confirmarPosicao(PREDIO, lista, 'ME').confirmada, false);
});

test('posição: dois lugares diferentes com duas origens cada ficam em dúvida', () => {
  const lista = opcoes(
    opcao('overture:meta', 42.42, 18.77),
    opcao('wikipedia:en', 42.421, 18.77),
    opcao('overture:meta', 43.15, 19.09),
    opcao('overture:foursquare', 43.151, 19.09),
  );
  const resultado = confirmarPosicao(PREDIO, lista, 'ME');
  assert.equal(resultado.confirmada, false);
  assert.match(resultado.motivo, /mais de um lugar/);
});

test('área: sai do contorno do país e serve para os outros guias', () => {
  const kotor = { lat: 42.4247, lng: 18.7712 };
  assert.ok(dentroDaArea(kotor, areaDoGuia('ME')));
  assert.ok(!dentroDaArea(kotor, areaDoGuia('PT')));
  for (const pais of ['BA', 'CZ', 'MK', 'ES']) assert.ok(areaDoGuia(pais), pais);
  assert.throws(() => areaDoGuia('BR-AL'), /Acrescente em candidatos\.json/);
  assert.throws(() => areaDoGuia('ME', { south: 43, west: 18, north: 42, east: 20 }), /inválida/);
});

test('busca por palavra: acha os mesmos registros que a comparação com todos', () => {
  const registros = [
    { nomes: ['Crna jezera'] },
    { nomes: ['Muzej grada', 'City Museum'] },
    { nomes: ['Restoran Crno jezero'] },
    { nomes: ['Žabljak, Crno jezero'], localidade: 'Žabljak' },
    { nomes: ['Црно језеро'] },
    { nomes: ['Rio'] },
    { nomes: ['Riosul'] },
    { nomes: [] },
  ];
  const peso = criarPesos(registros.map((r) => r.nomes));
  const procurar = criarBuscaPorNome(registros);
  for (const lugar of [
    { name: 'Lago Negro', localName: 'Crno jezero', baseCity: 'Žabljak' },
    { name: 'Museu da cidade', localName: 'Muzej', outrosNomes: ['Museum'] },
    { name: 'Rio' },
    { name: 'Nada parecido' },
  ]) {
    const comTodos = registros.filter((r) => melhorSemelhanca(lugar, r, peso) > 0);
    const comIndice = procurar(lugar).filter((r) => melhorSemelhanca(lugar, r, peso) > 0);
    assert.deepEqual(new Set(comIndice), new Set(comTodos));
  }
});

test('provas da descoberta: a Wikidata continua valendo depois da nova procura', () => {
  const daOverture = opcao('overture:meta', 42.4247, 18.7712, { id: 'a' });
  const daWikidata = opcao('wikidata', 42.4255, 18.772, { id: 'Q1' });
  const novas = [daOverture];
  const guardadas = provasGuardadas({
    novas,
    descobertas: [
      { ...daOverture, nome: 'Outro nome' },
      { ...daWikidata, distanciasM: [0] },
    ],
    anteriores: [daWikidata, opcao('overture:meta', 1, 1, { id: 'velha' })],
  });
  assert.deepEqual(guardadas, [daWikidata]);
  assert.equal(confirmarPosicao(PREDIO, opcoes(...novas), 'ME').confirmada, false);
  assert.equal(confirmarPosicao(PREDIO, opcoes(...novas, ...guardadas), 'ME').confirmada, true);
});

test('região: escolhe só os lugares dela e recusa a que não existe', () => {
  const lugares = [
    { slug: 'a', regionId: 'roma' },
    { slug: 'b', regionId: 'toscana' },
  ];
  assert.deepEqual(lugaresDaRegiao(lugares, 'toscana'), [lugares[1]]);
  assert.equal(lugaresDaRegiao(lugares, undefined), lugares);
  assert.throws(() => lugaresDaRegiao(lugares, 'veneto'), /Região desconhecida/);
});
