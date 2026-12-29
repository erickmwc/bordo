import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { contornoDoPais, distanciaDoContornoM } from '../area.mjs';
import { ROOT } from '../comum.mjs';
import {
  avaliarPosicoes,
  confirmarPosicao,
  contarApoiadas,
  motivoDeArredondamento,
} from '../posicoes.mjs';

/** Caixa de 1 grau, só para as contas: o "país" vai de 14 a 15 e de -24 a -23 */
const CONTORNO = [
  [
    [-24, 14],
    [-23, 14],
    [-23, 15],
    [-24, 15],
    [-24, 14],
  ],
];
const AREA = { south: 13.9, west: -24.1, north: 15.1, east: -22.9 };
const opcao = (origem, lat, lng, extra = {}) => ({ origem, lat, lng, nomeIgual: true, ...extra });
const avaliar = (lugares, extra = {}) =>
  avaliarPosicoes(lugares, { pais: 'CV', area: AREA, contorno: CONTORNO, ...extra });
const FORTE = { slug: 'forte', name: 'Forte', category: 'museum' };

test('confirma com duas fontes independentes próximas e diz quais são', () => {
  const [r] = avaliar([
    {
      ...FORTE,
      lat: 14.51234,
      lng: -23.51234,
      opcoesDePosicao: [
        opcao('wikidata', 14.51234, -23.51234),
        opcao('overture:meta', 14.51261, -23.51219),
      ],
    },
  ]);
  assert.equal(r.situacao, 'confirmada');
  assert.match(r.motivos[0], /wikidata.*overture:meta|overture:meta.*wikidata/);
});

test('sem posição: recebe a confirmada; sem acordo, continua vazia e em dúvida', () => {
  const [cheia, vazia, desconhecida] = avaliar([
    {
      ...FORTE,
      opcoesDePosicao: [
        opcao('wikidata', 14.51234, -23.51234),
        opcao('overture:meta', 14.51261, -23.51219),
      ],
    },
    { slug: 'capela', name: 'Capela', opcoesDePosicao: [opcao('wikidata', 14.61234, -23.61234)] },
    { slug: 'nada', name: 'Nada' },
  ]);
  assert.equal(cheia.preenchida, true);
  assert.equal(cheia.lat, 14.51261);
  assert.deepEqual([vazia.situacao, vazia.lat], ['em_duvida', undefined]);
  assert.match(vazia.motivos[0], /sem duas origens independentes/);
  assert.match(desconhecida.motivos[0], /nenhuma base aberta/);
});

test('cópia não é prova: Wikipédia com Wikidata, e Wikivoyage que só arredondou', () => {
  const testar = (...opcoes) => confirmarPosicao(FORTE, opcoes, 'CV');
  assert.equal(
    testar(opcao('wikidata', 14.51234, -23.51234), opcao('wikipedia:pt', 14.5125, -23.5125))
      .confirmada,
    false,
  );
  assert.match(
    testar(opcao('wikidata', 14.51234, -23.51234), opcao('wikivoyage:en', 14.5123, -23.5123))
      .motivo,
    /copiou/,
  );
  assert.equal(
    testar(opcao('wikidata', 14.51234, -23.51234), opcao('wikivoyage:en', 14.5131, -23.5129))
      .confirmada,
    true,
  );
});

test('reprova ponto fora do país, mesmo com duas fontes, e aceita a praia na beira', () => {
  const ponto = (slug, lat, lng) => ({
    slug,
    name: slug,
    lat,
    lng,
    opcoesDePosicao: [opcao('wikidata', lat, lng), opcao('overture:meta', lat + 0.0004, lng)],
  });
  const [fora, beira] = avaliar([
    ponto('longe', 14.51234, -22.71234),
    ponto('praia', 14.51234, -22.98765),
  ]);
  assert.equal(fora.situacao, 'reprovada');
  assert.match(fora.motivos[0], /fora do país: a \d+ km/);
  assert.equal(beira.situacao, 'confirmada');
});

test('reprova ponto fora da região: pela área dela ou, sem área, pelos vizinhos', () => {
  const errado = {
    slug: 'errado',
    name: 'Errado',
    regionId: 'norte',
    lat: 14.21234,
    lng: -23.51234,
  };
  const areasDasRegioes = { norte: { south: 14.6, west: -24, north: 15, east: -23 } };
  assert.match(avaliar([errado], { areasDasRegioes })[0].motivos[0], /fora da região "norte"/);

  const grupo = (regionId, lat) =>
    Array.from({ length: 6 }, (_, i) => ({
      slug: `${regionId}-${i}`,
      name: `${regionId} ${i}`,
      regionId,
      lat: lat + i * 0.00371,
      lng: -23.51234 + i * 0.00413,
    }));
  const todos = avaliar([errado, ...grupo('norte', 14.81234), ...grupo('sul', 14.20123)]);
  assert.equal(todos[0].situacao, 'reprovada');
  assert.match(todos[0].motivos[0], /está entre lugares de "sul"/);
  assert.equal(todos.filter((r) => r.situacao === 'reprovada').length, 1);
});

test('reprova o mesmo ponto em dois lugares e diz com qual', () => {
  const resultado = avaliar([
    { slug: 'vila', name: 'Vila', lat: 14.51234, lng: -23.51234 },
    { slug: 'festa', name: 'Festa', lat: 14.51234, lng: -23.51234 },
    { slug: 'museu', name: 'Museu', lat: 14.51334, lng: -23.51234 },
  ]);
  assert.deepEqual(
    resultado.map((r) => r.situacao),
    ['reprovada', 'reprovada', 'em_duvida'],
  );
  assert.match(resultado[0].motivos[0], /mesmo ponto de: festa/);
  assert.match(resultado[1].motivos[0], /mesmo ponto de: vila/);
});

test('reprova ponto arredondado; lugar grande aceita uma casa a menos', () => {
  const praia = { ...FORTE, grande: true };
  assert.match(motivoDeArredondamento(FORTE, { lat: 14.51, lng: -23.5 }), /2 casa/);
  assert.match(motivoDeArredondamento(FORTE, { lat: 14.512, lng: -23.513 }), /3 casa/);
  assert.equal(motivoDeArredondamento(praia, { lat: 14.512, lng: -23.513 }), null);
  // 14°55' N, 23°31' O: tem muitas casas, mas são minutos inteiros
  assert.match(motivoDeArredondamento(FORTE, { lat: 14.916667, lng: -23.516667 }), /minutos/);
  assert.equal(motivoDeArredondamento(FORTE, { lat: 14.91752, lng: -23.51234 }), null);
});

test('reprovada: sugere a posição melhor que já está nas bases', () => {
  const [r] = avaliar([
    {
      ...FORTE,
      lat: 14.51,
      lng: -23.51,
      opcoesDePosicao: [opcao('overture:meta', 14.51234, -23.51234)],
    },
  ]);
  assert.equal(r.situacao, 'reprovada');
  assert.deepEqual(r.sugestao, { origem: 'overture:meta', lat: 14.51234, lng: -23.51234 });
});

const OSM = 'https://www.openstreetmap.org/node/1';
const WIKI = 'https://en.wikipedia.org/wiki/Forte';
/** Forte em 14.51234, -23.51234; 0.0001 grau são 11 m */
const avaliarForte = (posicaoFonte, opcoes, extra = {}) =>
  avaliar([
    { ...FORTE, lat: 14.51234, lng: -23.51234, posicaoFonte, opcoesDePosicao: opcoes, ...extra },
  ])[0];
const parecida = (origem, nome, lat, extra = {}) =>
  opcao(origem, lat, -23.51234, { nome, nomeIgual: false, ...extra });

test('OpenStreetMap copiado à mão e registro do OpenStreetMap são a mesma origem', () => {
  for (const fonte of [OSM, 'https://nominatim.openstreetmap.org/ui/details.html']) {
    const r = avaliarForte(fonte, [opcao('openstreetmap', 14.51244, -23.51234, { nome: 'Forte' })]);
    assert.equal(r.situacao, 'em_duvida');
    assert.match(r.motivos[0], /só a própria fonte da posição a apoia \(openstreetmap\)/);
  }
  const outra = avaliarForte(WIKI, [opcao('openstreetmap', 14.51244, -23.51234)]);
  assert.equal(outra.situacao, 'confirmada');
});

test('provável: outra origem apoia com um nome que diz a mesma coisa', () => {
  const igreja = { name: 'Igreja de Nossa Senhora do Rosário', category: 'church' };
  const r = avaliarForte(
    WIKI,
    [parecida('overture:meta', 'Nossa Senhora do Rosario', 14.51244)],
    igreja,
  );
  assert.equal(r.situacao, 'provavel');
  assert.match(r.motivos[0], /overture:meta "Nossa Senhora do Rosario" a 11 m/);
  assert.deepEqual(r.apoios, [
    { origem: 'overture:meta', nome: 'Nossa Senhora do Rosario', metros: 11 },
  ]);
  const longe = avaliarForte(
    WIKI,
    [parecida('overture:meta', 'Nossa Senhora do Rosario', 14.51634)],
    igreja,
  );
  assert.equal(longe.situacao, 'em_duvida');
});

test('ponto idêntico é cópia: não apoia, e conta como a fonte', () => {
  const r = avaliarForte(WIKI, [opcao('overture:meta', 14.51234, -23.51234, { nome: 'Forte' })]);
  assert.equal(r.situacao, 'em_duvida');
  assert.match(r.motivos[0], /só a própria fonte/);
});

test('sem fonte anotada: um apoio pode ser a própria fonte; dois diferentes, não', () => {
  const igreja = { name: 'Igreja de Nossa Senhora do Rosário', category: 'church' };
  const meta = parecida('overture:meta', 'Nossa Senhora do Rosario', 14.51244);
  const osm = parecida('openstreetmap', 'Nossa Senhora do Rosário', 14.51254);
  const um = avaliarForte(undefined, [meta], igreja);
  assert.equal(um.situacao, 'em_duvida');
  assert.match(um.motivos[0], /sem fonte anotada/);
  assert.equal(avaliarForte(undefined, [meta, osm], igreja).situacao, 'provavel');
  // O ponto é o da Overture: a fonte é ela, e o OpenStreetMap é outra origem
  const igual = { ...meta, lat: 14.51234 };
  assert.equal(avaliarForte(undefined, [igual], igreja).situacao, 'em_duvida');
  assert.equal(avaliarForte(undefined, [igual, osm], igreja).situacao, 'provavel');
});

test('outra origem de nome igual aponta para longe: em dúvida, com a distância', () => {
  const igreja = { name: 'Igreja de Nossa Senhora do Rosário', category: 'church' };
  const r = avaliarForte(
    WIKI,
    [
      parecida('overture:meta', 'Nossa Senhora do Rosario', 14.51244),
      opcao('openstreetmap', 14.53234, -23.51234, { nome: 'Igreja de Nossa Senhora do Rosário' }),
    ],
    igreja,
  );
  assert.equal(r.situacao, 'em_duvida');
  assert.match(r.motivos[0], /openstreetmap põe .* longe, a 2,2 km/);
});

test('reprovação vale mais que apoio', () => {
  const [r] = avaliar([
    {
      ...FORTE,
      lat: 14.51,
      lng: -23.51,
      posicaoFonte: WIKI,
      opcoesDePosicao: [opcao('overture:meta', 14.5101, -23.5101)],
    },
  ]);
  assert.equal(r.situacao, 'reprovada');
});

test('o apelido por perto não confirma quando o nome principal está em outro ponto', () => {
  const gruta = {
    name: 'Gruta sob Babji zob',
    localName: 'Jama pod Babjim zobom',
    outrosNomes: ['Babji zob'],
    category: 'park',
  };
  const r = avaliarForte(
    undefined,
    [
      opcao('overture:meta', 14.51244, -23.51234, { nome: 'Babji zob' }),
      opcao('wikipedia:en', 14.51264, -23.51234, { nome: 'Babji zob' }),
      opcao('openstreetmap', 14.52334, -23.51234, {
        nome: 'Jama pod Babjim zobom',
        categoria: 'cave_entrance',
      }),
    ],
    gruta,
  );
  assert.equal(r.situacao, 'em_duvida');
  assert.match(r.motivos[0], /"Jama pod Babjim zobom" longe, a 1,2 km/);
});

test('posição nova prefere a outra origem ao OpenStreetMap; se for dele, anota o endereço', () => {
  const dele = opcao('openstreetmap', 14.51244, -23.51234, { id: 'way/7' });
  const outra = confirmarPosicao(FORTE, [dele, opcao('wikidata', 14.51234, -23.51234)], 'CV');
  assert.deepEqual([outra.lat, outra.posicaoFonte], [14.51234, undefined]);
  const arredondada = confirmarPosicao(FORTE, [dele, opcao('wikidata', 14.512, -23.512)], 'CV');
  assert.equal(arredondada.lat, 14.51244);
  assert.equal(arredondada.posicaoFonte, 'https://www.openstreetmap.org/way/7');
});

test('trava: conta só os escolhidos e não arredonda para passar', () => {
  const lugares = [{}, {}, {}, { pendente: true }, { foraDoGuia: true }];
  const situacoes = ['confirmada', 'provavel', 'em_duvida', 'confirmada', 'confirmada'];
  assert.deepEqual(contarApoiadas(lugares, situacoes), {
    escolhidos: 3,
    apoiadas: 2,
    porcentagem: 66.6,
    passa: false,
  });
  const dez = Array.from({ length: 10 }, () => ({}));
  const sete = dez.map((_, i) => (i < 7 ? 'provavel' : 'reprovada'));
  assert.equal(contarApoiadas(dez, sete).passa, true);
});

test('contorno: ilhas, mar e país sem contorno', () => {
  const caboVerde = contornoDoPais('CV');
  assert.ok(caboVerde.length >= 9);
  assert.equal(distanciaDoContornoM({ lat: 15.08, lng: -23.63 }, caboVerde), 0);
  assert.ok(distanciaDoContornoM({ lat: 15.5, lng: -24 }, caboVerde) > 20_000);
  assert.equal(distanciaDoContornoM({ lat: 0, lng: 0 }, contornoDoPais('BR-AL')), null);
});

test('comando: grava a situação na pasta de ensaio sem trocar a posição de ninguém', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'posicoes-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const arquivo = path.join(pasta, 'candidatos.json');
  const rodar = () =>
    spawnSync('node', ['scripts/coleta/marcar-posicoes.mjs', 'CV', '--pasta', pasta], {
      cwd: ROOT,
      encoding: 'utf8',
    });
  const gravar = (lugares) => fs.writeFileSync(arquivo, JSON.stringify({ pais: 'CV', lugares }));

  gravar([{ slug: 'forte', name: 'Forte' }]);
  const semOpcoes = rodar();
  assert.notEqual(semOpcoes.status, 0);
  assert.match(semOpcoes.stderr, /coleta:identidade CV/);

  gravar([
    {
      slug: 'forte',
      name: 'Forte',
      lat: 14.92,
      lng: -23.62,
      opcoesDePosicao: [opcao('wikidata', 14.92123, -23.62123)],
    },
  ]);
  const { status, stdout } = rodar();
  assert.equal(status, 0);
  assert.match(stdout, /REPROVADA +forte \| ponto arredondado/);
  assert.match(stdout, /0 de 1 \(0%\)\. NÃO PASSA no mínimo de 70%/);
  const [lugar] = JSON.parse(fs.readFileSync(arquivo, 'utf8')).lugares;
  assert.deepEqual([lugar.lat, lugar.lng, lugar.posicaoConfirmada], [14.92, -23.62, false]);
  assert.equal(lugar.posicaoSugerida.lat, 14.92123);
  assert.equal(lugar.posicaoMotivos.length, 1);
});
