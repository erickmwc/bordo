import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  contarPorCidade,
  entraSemTexto,
  falaNoPassado,
  frases,
  montarListaAutomatica,
  motivoDeFora,
  resumir,
} from '../lista-automatica.mjs';

const lugar = (slug, titulo, extra = {}) => ({
  slug,
  name: titulo,
  localName: titulo,
  regionId: 'r',
  tipo: 'museu',
  category: 'museum',
  lat: -34,
  lng: -58,
  importancia: { nota: 50, basesIndependentes: 2, idiomasNaWikipedia: 2 },
  fontes: [{ origem: 'wikipedia:es', id: titulo }],
  ...extra,
});

const paginas = {
  es: {
    'Museo A': {
      extract: 'El Museo A es un museo de arte de la ciudad, abierto al público desde 1900.',
      langlinks: [{ lang: 'pt', title: 'Museu A' }],
    },
    'Cine B': { extract: 'El Cine B fue un cine de la ciudad, con funciones diarias hasta 1990.' },
    'Plaza C': {
      extract: 'La Plaza C es una plaza del centro, frente a la Av. San Martín de la ciudad.',
    },
  },
  pt: {
    'Museu A': { extract: 'O Museu A é um museu de arte da cidade, aberto ao público desde 1900.' },
  },
};

const pedir = async (idioma, { titles }) => ({
  query: {
    pages: titles.split('|').map((title) => ({
      title,
      ...(paginas[idioma]?.[title] ?? { missing: true }),
    })),
  },
});

test('usa o português quando há artigo e tira o que fala no passado', async () => {
  const { lugares, fora } = await montarListaAutomatica(
    [lugar('a', 'Museo A'), lugar('b', 'Cine B'), lugar('c', 'Plaza C')],
    pedir,
  );
  assert.deepEqual(
    lugares.map((l) => [l.slug, l.nome, l.idioma]),
    [
      ['a', 'Museu A', 'pt'],
      ['c', 'Plaza C', 'es'],
    ],
  );
  assert.match(fora[0].motivo, /passado/);
});

test('corta o que não é passeio', () => {
  assert.equal(motivoDeFora(lugar('a', 'Museo A')), null);
  assert.match(motivoDeFora(lugar('u', 'Universidad X')), /escola/);
  assert.equal(motivoDeFora(lugar('v', 'X', { tipo: 'cidade ou vila' })), 'cidade ou vila');
  assert.match(motivoDeFora(lugar('s', 'X', { fontes: [] })), /sem artigo/);
});

test('o resumo fica em frases inteiras e não quebra em abreviatura', () => {
  assert.equal(frases('Queda en la Av. San Martín. Es grande.').length, 2);
  assert.equal(
    resumir('El Teatro (en inglés [ˈθiːətər]) es grande. ' + 'Otra frase larga. '.repeat(40))
      .length < 460,
    true,
  );
});

test('passado só conta antes de dizer o que o lugar é hoje', () => {
  assert.equal(falaNoPassado('es', 'El Museo X es un museo. Fue la casa de Y.'), false);
  assert.equal(falaNoPassado('es', 'El Museo X es un museo que fue la casa de Y.'), false);
  assert.equal(falaNoPassado('es', 'El Teatro X fue un teatro de la ciudad.'), true);
  assert.equal(falaNoPassado('pt', 'O Museu X é um museu que foi a casa de Y.'), false);
  assert.equal(falaNoPassado('en', 'The X is a former palace.'), false);
});

test('sem artigo, entra sem texto só com guia de viagem ou duas bases', async () => {
  const semArtigo = (sinais, extra = {}) =>
    lugar('x', 'Casa X', {
      fontes: [
        { origem: 'overture:meta', id: '1', url: null },
        {
          origem: 'wikivoyage:en',
          id: 'Bogotá',
          url: 'https://en.wikivoyage.org/wiki/Bogot%C3%A1',
        },
      ],
      importancia: { nota: 20, ...sinais },
      ...extra,
    });
  assert.equal(entraSemTexto(semArtigo({ guiasDoWikivoyage: 1, basesIndependentes: 1 })), true);
  assert.equal(entraSemTexto(semArtigo({ basesIndependentes: 2 })), true);
  assert.equal(entraSemTexto(semArtigo({ basesIndependentes: 1 })), false);
  assert.equal(entraSemTexto(semArtigo({ basesIndependentes: 2 }, { name: 'Colegio X' })), false);
  assert.equal(entraSemTexto(lugar('a', 'Museo A')), false);

  const { lugares } = await montarListaAutomatica(
    [semArtigo({ guiasDoWikivoyage: 1, basesIndependentes: 1 }), lugar('a', 'Museo A')],
    pedir,
  );
  assert.deepEqual(
    lugares.map((l) => [l.slug, Boolean(l.texto), l.fonte]),
    [
      ['a', true, 'https://pt.wikipedia.org/wiki/Museu_A'],
      ['x', false, 'https://en.wikivoyage.org/wiki/Bogot%C3%A1'],
    ],
  );
});

test('cada lugar conta só na cidade mais próxima', () => {
  const cercas = {
    regioes: {
      r: {
        cidades: {
          Bogotá: { caixas: [[4.65, -74.08, 4.65, -74.08]] },
          'Chía (Bogotá)': { caixas: [[4.86, -74.06, 4.86, -74.06]] },
        },
      },
    },
  };
  const em = (lat, lng, texto = null) => ({ lat, lng, texto, tipo: 'museu' });
  const contagem = contarPorCidade(
    [em(4.6, -74.07, 'x'), em(4.66, -74.05), em(4.85, -74.05), em(6, -75)],
    cercas,
  );
  assert.deepEqual(
    contagem.map((c) => [c.nome, c.total, c.comTexto]),
    [
      ['Bogotá', 2, 1],
      ['Chía', 1, 0],
    ],
  );
});
