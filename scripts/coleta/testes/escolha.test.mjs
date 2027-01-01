import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acharParecidos, faixaDoLugar } from '../comparar.mjs';
import { semDecisao } from '../escolha.mjs';

const lugar = (slug, nota, tipo = 'outro', regionId = 'capital') => ({
  slug,
  tipo,
  regionId,
  name: slug,
  importancia: { nota, patrimonio: true },
});
const slugs = (dados) => semDecisao({ candidatos: [], faltaram: [], ...dados }).map((l) => l.slug);

test('achado conhecido precisa ser escolhido ou ter motivo', () => {
  const descobertos = [
    lugar('ponte', 49),
    lugar('castelo', 94),
    lugar('praca', 70),
    lugar('igreja', 60),
  ];
  assert.deepEqual(
    slugs({
      descobertos,
      candidatos: [{ slug: 'castelo' }],
      faltaram: [
        { slug: 'praca', motivo: 'só passagem' },
        { slug: 'igreja', motivo: ' ' },
      ],
    }),
    ['igreja', 'ponte'],
  );
});

test('passeio pouco citado entra na conferência; comida, cidade e o resto não', () => {
  const descobertos = [
    lugar('estatua', 20, 'estátua'),
    { ...lugar('banco', 40), importancia: { nota: 40 } },
    lugar('cafe', 90, 'comida e bebida'),
    lugar('vila', 90, 'cidade ou vila'),
    lugar('longe', 90, 'museu', 'costa'),
  ];
  assert.deepEqual(slugs({ descobertos, regiao: 'capital' }), ['estatua']);
  const julgar = () => ({ situacao: 'fora' });
  assert.deepEqual(slugs({ descobertos, julgar }), []);
});

const guia = { origem: 'wikivoyage:en' };
const item = { origem: 'wikidata' };

test('ficha própria no guia vale mais que menção, e escola vai para o fim', () => {
  const com = (dados, sinais) =>
    faixaDoLugar({ name: 'x', fontes: [item], ...dados, importancia: sinais }).faixa;
  const citada = { guiasDoWikivoyage: 2, patrimonio: true };
  assert.equal(com({ tipo: 'praça' }, citada), 2);
  assert.equal(com({ tipo: 'praça', fontes: [item, guia] }, citada), 1);
  assert.equal(com({ tipo: 'museu' }, { guiasDoWikivoyage: 1, siteProprio: true }), 1);
  assert.equal(com({ tipo: 'museu' }, { siteProprio: true }), 2);
  assert.equal(com({ name: 'Základná škola', tipo: 'outro' }, { patrimonio: true }), 3);
  assert.equal(com({ tipo: 'outro' }, { siteProprio: true }), 3);
});

test('avisa o mesmo lugar com nome em outra língua, sem juntar homônimos', () => {
  const l = (slug, name, tipo, lat, nota, origem, site) => ({
    slug,
    name,
    tipo,
    lat,
    lng: 17,
    importancia: { nota },
    fontes: [origem],
    paginas: site ? [{ url: site, tipo: 'oficial' }] : [],
  });
  const achados = acharParecidos([
    l('devin', 'Devín', 'fortificação', 48.17, 95, item),
    l('hrad-devin', 'Hrad Devín', 'atração', 48.16, 49, guia),
    l('danubiana', 'Danubiana', 'museu', 48.03, 78, item, 'http://www.danubiana.sk'),
    l('art-museum', 'Modern Art Museum', 'museu', 48.05, 45, guia, 'https://danubiana.sk/'),
    l('sao-joao', 'Igreja de São João', 'templo ou igreja', 48.1, 40, item),
    l('sao-joao-2', 'Igreja de São João', 'templo ou igreja', 48.15, 30, item),
  ]);
  assert.deepEqual(
    [...achados].map(([slug, { de }]) => [slug, de.slug]),
    [
      ['hrad-devin', 'devin'],
      ['art-museum', 'danubiana'],
    ],
  );
});
