import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readRequest } from '../../../servidor/tarefas/candidatas.mjs';
import { aplicarEscolhas, montarPedido } from '../fotos.mjs';

const foto = (n) => ({
  photoUrl: `https://thumb.wikimedia.org/${n}.jpg`,
  photoAuthor: 'Ana',
  photoLicense: 'CC BY 4.0',
  source: `https://commons.wikimedia.org/wiki/File:${n}.jpg`,
});
const achado = (...fotos) => ({ wikipediaUrl: null, sitelinks: 0, candidatas: fotos.map(foto) });

test('pedido: o servidor aceita o que este comando monta', () => {
  const agora = new Date('2026-12-28T18:05:00Z');
  const pedido = montarPedido({
    pais: 'BR-AL',
    porLugar: 3,
    dias: 5,
    agora,
    lugares: [
      {
        slug: 'lago',
        name: 'Lago',
        localName: 'Jezero',
        category: 'park',
        city: 'X',
        lat: 1,
        lng: 2,
      },
      { slug: 'museu', name: 'Museu', category: 'museum', baseCity: 'Y', lat: 1, lng: 2 },
    ],
  });
  const lido = readRequest(pedido, agora.getTime());
  assert.equal(lido.id, 'BR-AL-202612281805');
  assert.deepEqual(
    lido.places.map((p) => p.radiusKm),
    [5, 1],
  );
  assert.deepEqual(lido.places[0].names, ['Jezero', 'Lago']);
});

test('escolhas: grava a foto, aceita "nenhuma" e mantém o que já havia', () => {
  const registro = { places: { velho: foto('v'), restaurante: foto('r') }, media: { a: 1 } };
  const lugares = {
    vila: { ...achado('a', 'b'), wikipediaUrl: 'https://en.wikipedia.org/wiki/V', sitelinks: 4 },
    museu: achado('c'),
    restaurante: achado(),
    velho: achado('x'),
  };
  const { places, media } = aplicarEscolhas({
    registro,
    lugares,
    escolhas: { vila: 2, museu: null },
  });
  assert.equal(places.vila.photoUrl, foto('b').photoUrl);
  assert.equal(places.vila.sitelinks, 4);
  assert.equal(places.museu, null);
  assert.deepEqual(places.restaurante, foto('r'));
  assert.deepEqual(places.velho, foto('v'));
  assert.deepEqual(media, { a: 1 });
});

test('escolhas: recusa falta de decisão, número errado e foto repetida', () => {
  const lugares = { um: achado('a'), dois: achado('a', 'b') };
  const tentar = (escolhas) => () =>
    aplicarEscolhas({ registro: { places: {} }, lugares, escolhas });
  assert.throws(tentar({ um: 1 }), /Falta a escolha de "dois"/);
  assert.throws(tentar({ um: 1, dois: 3 }), /não tem a candidata 3/);
  assert.throws(tentar({ um: 1, dois: 1 }), /Mesma foto/);
  assert.throws(tentar({ um: 1, dois: 2, tres: 1 }), /fora do pedido/);
});
