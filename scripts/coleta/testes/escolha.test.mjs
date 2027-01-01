import assert from 'node:assert/strict';
import { test } from 'node:test';
import { semDecisao } from '../escolha.mjs';

const lugar = (slug, nota, tipo = 'outro', regionId = 'capital') => ({
  slug,
  tipo,
  regionId,
  importancia: { nota },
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
    lugar('banco', 20),
    lugar('cafe', 90, 'comida e bebida'),
    lugar('vila', 90, 'cidade ou vila'),
    lugar('longe', 90, 'museu', 'costa'),
  ];
  assert.deepEqual(slugs({ descobertos, regiao: 'capital' }), ['estatua']);
  const julgar = () => ({ situacao: 'fora' });
  assert.deepEqual(slugs({ descobertos, julgar }), []);
});
