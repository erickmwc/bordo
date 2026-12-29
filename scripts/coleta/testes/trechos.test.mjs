import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT, montarCopia } from '../comum.mjs';
import { LIMITE_POR_LUGAR, encurtar, escolherTrechos } from '../selecao.mjs';

const FORTE = { slug: 'forte', name: 'Forte Real', localName: 'Forte Real', baseCity: 'Cidade' };
const URL_PROPRIA = 'https://pt.wikipedia.org/wiki/Forte_Real';
const HISTORIA =
  'O Forte Real foi construído em 1587, depois do ataque de piratas à cidade, e restaurado no século XX.';
const VISITA =
  'Das muralhas há uma vista larga do vale e do mar; dentro ficam os canhões, a cisterna e uma capela de pedra.';
const pagina = (...linhas) => linhas.join('\n');

test('separa história e o que se vê, com o endereço, e deixa o resto de fora', () => {
  const texto = pagina(
    'Início Notícias Contato',
    HISTORIA,
    'Este site usa cookies para melhorar a visita. A história do forte construído em 1587 continua aqui.',
    'Aberto de segunda a sexta. Leve água e protetor, e combine o transporte de volta com antecedência.',
    VISITA,
    'Referências',
    'O livro sobre o forte foi publicado em 1999 e conta a guerra, a conquista e a origem da fortaleza.',
  );
  // Só conta como fim do artigo depois das primeiras linhas
  const trechos = escolherTrechos(FORTE, [
    { url: URL_PROPRIA, texto: pagina('Forte Real', 'Menu', texto) },
  ]);
  assert.deepEqual(trechos, [
    { tema: 'historia', url: URL_PROPRIA, texto: HISTORIA },
    { tema: 'oQueSeVe', url: URL_PROPRIA, texto: VISITA },
  ]);
});

test('limite: até 1.500 caracteres por lugar, e todo trecho existe na página', () => {
  const linhas = Array.from(
    { length: 30 },
    (_, i) =>
      `O Forte Real foi atacado em ${1600 + i} por piratas. ` +
      `A muralha de pedra número ${i} foi construída depois da guerra, com vista para o mar. `.repeat(
        6,
      ) +
      'Fim da visita.',
  );
  const texto = pagina(...linhas);
  const trechos = escolherTrechos(FORTE, [{ url: URL_PROPRIA, texto }]);
  const total = trechos.reduce((n, t) => n + t.texto.length, 0);
  assert.ok(trechos.length >= 2);
  assert.ok(total > 0 && total <= LIMITE_POR_LUGAR, `${total} caracteres`);
  for (const trecho of trechos) assert.ok(texto.includes(trecho.texto));
});

test('corte: em fim de frase; frase comprida demais é cortada entre palavras', () => {
  assert.equal(encurtar('Foi erguido em 1587. Tem vista do mar.', 25), 'Foi erguido em 1587.');
  assert.equal(encurtar('Foi construído pelos portugueses em 1587', 20), 'Foi construído');
  assert.equal(encurtar('Curto.', 100), 'Curto.');
});

test('página dividida: só o parágrafo que cita o lugar', () => {
  const outro =
    'A igreja matriz foi construída em 1495 e restaurada depois da guerra, com altar de madeira e azulejos.';
  const copias = [
    { url: 'https://turismo.exemplo/cidade', texto: pagina('Cidade', outro, HISTORIA) },
  ];
  const divididos = escolherTrechos(FORTE, copias, () => false);
  assert.deepEqual(
    divididos.map((t) => t.texto),
    [HISTORIA],
  );
  assert.deepEqual(escolherTrechos({ ...FORTE, name: 'Farol', localName: 'Farol' }, copias), []);
});

test('comando: usa as páginas baixadas e grava fora do git', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'trechos-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const rodar = () =>
    spawnSync('node', ['scripts/coleta/trechos.mjs', 'CV', '--pasta', pasta], {
      cwd: ROOT,
      encoding: 'utf8',
    });
  fs.writeFileSync(
    path.join(pasta, 'candidatos.json'),
    JSON.stringify({
      pais: 'CV',
      lugares: [
        { ...FORTE, paginas: [{ url: URL_PROPRIA }] },
        { slug: 'capela', name: 'Capela', paginas: [] },
      ],
    }),
  );
  const semPaginas = rodar();
  assert.notEqual(semPaginas.status, 0);
  assert.match(semPaginas.stderr, /coleta:baixar CV/);

  const doLugar = path.join(pasta, 'cache/forte');
  fs.mkdirSync(doLugar, { recursive: true });
  fs.writeFileSync(
    path.join(doLugar, '1.txt'),
    montarCopia({ url: URL_PROPRIA, texto: pagina('Forte Real', HISTORIA, VISITA) }),
  );
  const { status, stdout, stderr } = rodar();
  assert.equal(status, 0, stderr);
  assert.match(stdout, /com trechos: 1/);
  assert.match(stdout, /sem página baixada: 1/);
  const dados = JSON.parse(fs.readFileSync(path.join(pasta, 'cache/trechos.json'), 'utf8'));
  assert.deepEqual(dados.semPagina, ['capela']);
  assert.equal(dados.lugares[0].trechos[0].url, URL_PROPRIA);
  assert.equal(dados.lugares[0].caracteres, HISTORIA.length + VISITA.length);
});
