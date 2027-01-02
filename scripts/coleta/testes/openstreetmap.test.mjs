import assert from 'node:assert/strict';
import { test } from 'node:test';
import { opcoesDoOpenStreetMap, resumirLinha } from '../openstreetmap.mjs';

const linha = (extra = {}) => ({
  bbox: { xmin: -23.5, ymin: 14.9, xmax: -23.5, ymax: 14.9 },
  names: { primary: 'Farol Dona Maria Pia' },
  sources: [{ property: '', dataset: 'OpenStreetMap', record_id: 'w377885076@4' }],
  class: 'lighthouse',
  ...extra,
});

test('só entra o que tem nome e veio do OpenStreetMap', () => {
  const r = resumirLinha(linha());
  assert.deepEqual([r.id, r.lat, r.lng, r.categoria], ['way/377885076', 14.9, -23.5, 'lighthouse']);
  assert.equal(r.caixa, undefined);
  assert.equal(resumirLinha(linha({ names: null })), null);
  assert.equal(resumirLinha(linha({ sources: [{ dataset: 'Microsoft ML Buildings' }] })), null);
  const grande = resumirLinha(linha({ bbox: { xmin: -23.6, ymin: 14.8, xmax: -23.4, ymax: 15 } }));
  assert.deepEqual(grande.caixa, [14.8, -23.6, 15, -23.4]);
});

test('acha as opções de cada lugar, as mais próximas primeiro, sem parada de ônibus', () => {
  const registro = (id, nome, lat, categoria) => ({
    id,
    nomes: [nome],
    lat,
    lng: -23.5,
    categoria,
  });
  const lugares = [
    { slug: 'sal-rei', name: 'Sal Rei', category: 'village', lat: 14.9, lng: -23.5 },
    { slug: 'nada', name: 'Lugar Nenhum', category: 'village' },
  ];
  const achadas = opcoesDoOpenStreetMap(
    lugares,
    [
      registro('node/1', 'Sal Rei', 14.99, 'village'),
      registro('node/2', 'Sal Rei', 14.901, 'town'),
      registro('node/3', 'Sal Rei', 14.9, 'bus_stop'),
      registro('node/4', 'Hotel Sal Rei', 14.9, 'hotel'),
    ],
    { pais: 'CV' },
  );
  assert.deepEqual(
    achadas.get('sal-rei').map((o) => o.id),
    ['node/2', 'node/1'],
  );
  assert.equal(achadas.get('sal-rei')[0].nomeIgual, true);
  assert.deepEqual(achadas.get('nada'), []);
});

test('com raio, o homônimo longe não entra; lugar sem posição continua vendo todos', () => {
  const registro = (id, lat) => ({ id, nomes: ['Sal Rei'], lat, lng: -23.5, categoria: 'town' });
  const registros = [registro('node/1', 14.901), registro('node/2', 16)];
  const buscar = (lugar) =>
    opcoesDoOpenStreetMap([lugar], registros, { pais: 'CV', raioKm: 15 })
      .get(lugar.slug)
      .map((o) => o.id);
  const lugar = { slug: 'sal-rei', name: 'Sal Rei', localName: 'Sal Rei', category: 'village' };
  assert.deepEqual(buscar({ ...lugar, lat: 14.9, lng: -23.5 }), ['node/1']);
  assert.equal(buscar({ ...lugar, lat: null, lng: null }).length, 2);
});
