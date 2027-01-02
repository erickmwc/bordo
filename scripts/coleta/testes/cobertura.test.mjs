import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  conferirCobertura,
  criarAviso,
  exigeDecisao,
  lerAnotacoes,
  lugaresDaRegiao,
  maisCitados,
} from '../cobertura.mjs';
import { passosDaEtapa } from '../rodar-pedido.mjs';

const lugar = (slug, nota, extra = {}) => ({
  slug,
  name: slug,
  tipo: 'museu',
  category: 'museum',
  regionId: 'caribe',
  lat: 10.5,
  lng: -74.1,
  importancia: { nota, guiasDoWikivoyage: 2 },
  ...extra,
});
const slugs = (lista) => lista.map((l) => l.slug);
const telegrafista = lugar('casa-del-telegrafista', 67, { name: 'Casa del Telegrafista' });

test('os mais citados deixam de fora rio, restaurante, subúrbio e a cidade-base', () => {
  const lista = [
    telegrafista,
    lugar('rio', 71, { tipo: 'outro' }),
    lugar('bar', 80, { tipo: 'comida e bebida' }),
    lugar('suburbio', 65, { tipo: 'cidade ou vila' }),
    lugar('santa-marta', 89, { tipo: 'cidade ou vila', name: 'Santa Marta' }),
    lugar('mompox', 100, { tipo: 'cidade ou vila', name: 'Mompox' }),
  ];
  assert.deepEqual(slugs(maisCitados(lista, { cidadesDaRegiao: ['Santa Marta'] })), [
    'mompox',
    'casa-del-telegrafista',
  ]);
});

test('região pouco citada também mostra os primeiros dela', () => {
  const lista = [lugar('hoyo', 45), lugar('sem-graca', 20)];
  assert.deepEqual(slugs(maisCitados(lista)), ['hoyo']);
  const cheia = Array.from({ length: 30 }, (_, i) => lugar(`m${i}`, 60));
  assert.equal(maisCitados([...cheia, lugar('hoyo', 45)]).length, 30);
});

test('só obriga a explicar quem está em guias de viagem ou é muito conhecido', () => {
  const comGuias = (nota, guiasDoWikivoyage) =>
    exigeDecisao(lugar('x', 0, { importancia: { nota, guiasDoWikivoyage } }));
  assert.equal(comGuias(60, 2), true);
  assert.equal(comGuias(60, 1), false);
  assert.equal(comGuias(80, 0), true);
});

test('lugar conhecido sem explicação fica por decidir', () => {
  const fim = conferirCobertura([telegrafista], [lugar('outro', 50, { lat: 11.2 })], []);
  assert.deepEqual(slugs(fim.porDecidir), ['casa-del-telegrafista']);
});

test('reconhece o mesmo lugar com outro slug, e candidato sem posição não casa com todos', () => {
  const comOutroSlug = { ...telegrafista, slug: 'casa-telegrafista-aracataca' };
  assert.equal(conferirCobertura([telegrafista], [comOutroSlug], []).escolhidos.length, 1);

  const semPosicao = { slug: 'bar', name: 'Senhor Vinho' };
  assert.equal(conferirCobertura([telegrafista], [semPosicao], []).porDecidir.length, 1);
  const mesmoNome = { slug: 'x', name: 'Casa del Telegrafista', lat: null, lng: null };
  assert.equal(conferirCobertura([telegrafista], [mesmoNome], []).escolhidos.length, 1);
});

test('motivo escrito basta, e um motivo pode valer para vários', () => {
  const anotacoes = lerAnotacoes(null, {
    faltaram: [{ slugs: ['casa-del-telegrafista', 'b'], motivo: 'fechada para obras' }],
  });
  const fim = conferirCobertura([telegrafista, lugar('b', 60, { lat: 12 })], [], anotacoes);
  assert.equal(fim.comMotivo.length, 2);
  const vazio = lerAnotacoes({ recusados: [{ slug: 'casa-del-telegrafista', motivo: ' ' }] });
  assert.equal(conferirCobertura([telegrafista], [], vazio).porDecidir.length, 1);
});

test('sem fonte só vale depois de três sites diferentes', () => {
  const paginas = [
    { url: 'https://es.wikipedia.org/wiki/A' },
    { url: 'https://es.wikivoyage.org/wiki/A' },
  ];
  const conferir = (tentou) =>
    conferirCobertura(
      [{ ...telegrafista, paginas }],
      [],
      lerAnotacoes({
        faltaram: [{ slug: 'casa-del-telegrafista', motivo: 'nenhuma citação aprovada', tentou }],
      }),
    );
  const [pendente] = conferir(['https://es.wikipedia.org/wiki/A']).semFonte;
  assert.deepEqual(pendente.restam, ['https://es.wikivoyage.org/wiki/A']);
  // Três línguas da Wikipédia são um site só
  const linguas = ['es', 'en', 'pt'].map((l) => `https://${l}.wikipedia.org/wiki/A`);
  assert.equal(conferir(linguas).semFonte.length, 1);
  const tres = ['https://es.wikipedia.org/a', 'https://www.aracataca.gov.co/', 'https://x.org/b'];
  assert.equal(conferir(tres).comMotivo.length, 1);
});

test('usa os guardados quando a região já saiu da lista nova', () => {
  const guardados = [telegrafista];
  const dePassagem = lugar('b', 60, { achadoEm: 'bogota' });
  assert.deepEqual(slugs(lugaresDaRegiao('caribe', [dePassagem], guardados)), [
    'casa-del-telegrafista',
    'b',
  ]);
  assert.deepEqual(slugs(lugaresDaRegiao('caribe', [lugar('c', 60)], guardados)), ['c']);
});

test('avisa de cidade que falta, mas não da cidade afastada que já está na região', () => {
  const fora = criarAviso({
    regioes: {
      ba: {
        cidades: {
          'Buenos Aires': { caixas: [[-34.7, -58.5, -34.5, -58.3]] },
          'La Plata': { caixas: [[-34.95, -57.99, -34.88, -57.91]], isolada: true },
        },
      },
    },
  });
  assert.equal(fora({ slug: 'a', lat: -34.91, lng: -57.95 }, 'ba'), false);
  assert.equal(fora({ slug: 'b', lat: -33.68, lng: -59.66 }, 'ba'), true);
  assert.equal(criarAviso(null)({ slug: 'b', lat: 1, lng: 1 }, 'ba'), false);
});

test('o pedido confere a cobertura só quando há lista do programa', () => {
  const nomes = (etapa, ...arquivos) =>
    passosDaEtapa({ pais: 'CO', etapa, regiao: 'caribe' }, (n) => arquivos.includes(n)).map(
      ([programa]) => programa,
    );
  assert.equal(nomes('posicoes', 'candidatos.json', 'descobertos.json')[0], 'cobertura');
  assert.ok(!nomes('posicoes', 'candidatos.json').includes('cobertura'));
  assert.equal(nomes('conferir', 'fatos', 'candidatos.json', 'cobertura.json').at(-1), 'cobertura');
});
