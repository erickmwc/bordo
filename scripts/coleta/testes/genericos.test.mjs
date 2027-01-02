import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { problemaDoLugar } from '../genericos.mjs';
import { tirar } from '../tirar.mjs';

const basico = { basico: true };
const museu = { slug: 'm', name: 'Museu do Ouro', category: 'museum', summary: 'Peças de ouro.' };

test('texto vazio não entra em guia nenhum', () => {
  const vazio = { ...museu, summary: 'Museu: atrativo em Santander descrito na fonte consultada.' };
  assert.match(problemaDoLugar(vazio, { basico: false }), /texto vazio/);
  assert.match(problemaDoLugar({ ...museu, summary: ' ' }, basico), /sem texto/);
  assert.equal(problemaDoLugar(museu, basico), null);
});

test('no guia básico, ilha e cidade só entram com o motivo', () => {
  for (const lugar of [
    { ...museu, name: 'Ilha de San Andrés' },
    { ...museu, summary: 'Cidade na savana de Bogotá.' },
  ]) {
    assert.match(problemaDoLugar(lugar, basico), /porqueEntra/);
    assert.equal(problemaDoLugar(lugar, { basico: false }), null);
    assert.equal(problemaDoLugar({ ...lugar, porqueEntra: 'Ruínas de 1540' }, basico), null);
    assert.equal(problemaDoLugar({ ...lugar, gem: { why: 'Ruínas' } }, basico), null);
  }
});

test('bairro precisa de rua, fama e conteúdo; povoado, de rua e mais um', () => {
  const lugar = (area) => ({ ...museu, slug: 'b', category: 'village', lat: 0, lng: 0, area });
  const problema = (area, lugares = []) => problemaDoLugar(lugar(area), { basico: true, lugares });
  const rua = 'Casas pintadas';
  const fama = '32 idiomas na Wikipédia';
  const historia = 'Cortiços de imigrantes';
  const perto = [1, 2, 3].map((n) => ({ ...museu, slug: `m${n}`, lat: 0.001 * n, lng: 0 }));

  assert.match(problema(undefined), /ficha "area"/);
  assert.equal(problema({ tipo: 'bairro', rua, fama, historia }), null);
  assert.match(problema({ tipo: 'bairro', fama, historia }), /andar na rua/);
  assert.match(problema({ tipo: 'bairro', rua, historia }), /fama/);
  assert.match(problema({ tipo: 'bairro', rua, fama }), /3 atrações a pé/);
  assert.equal(problema({ tipo: 'bairro', rua, fama }, perto), null);
  // Restaurante, outro povoado e lugar longe não contam como atração a pé
  assert.match(
    problema({ tipo: 'bairro', rua, fama }, [
      { ...perto[0], category: 'restaurant' },
      { ...perto[1], category: 'village' },
      { ...perto[2], lat: 1 },
      perto[0],
    ]),
    /3 atrações a pé/,
  );
  assert.equal(problema({ tipo: 'povoado', rua, historia }), null);
  assert.match(problema({ tipo: 'povoado', rua }), /fama, história/);
  assert.match(problemaDoLugar({ ...museu, summary: 'É o bairro central.' }, basico), /area/);
});

test('tirar limpa o guia e a coleta e anota o motivo', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'tirar-'));
  const guia = path.join(raiz, 'guia');
  const coleta = path.join(raiz, 'coleta');
  const grava = (arquivo, dados) => {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, `${JSON.stringify(dados, null, 2)}\n`);
  };
  const ler = (arquivo) => JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  grava(path.join(guia, 'regions/a.json'), {
    places: [
      { slug: 'minca', name: 'Minca' },
      { slug: 'tayrona', name: 'Tayrona', logistics: { pairWellWithSlugs: ['minca', 'x'] } },
    ],
  });
  grava(path.join(guia, 'photos.json'), { places: { minca: {}, tayrona: {} } });
  grava(path.join(coleta, 'candidatos.json'), { lugares: [{ slug: 'minca' }, { slug: 'tayrona' }] });
  const lista = [{ slugs: ['minca', 'nao-existe'], motivo: 'povoado' }];

  const fim = tirar({ pais: 'CO', guia, coleta, lista });

  assert.deepEqual(fim, { tirados: 1, semGuia: ['nao-existe'] });
  const { places } = ler(path.join(guia, 'regions/a.json'));
  assert.deepEqual(places.map((l) => l.slug), ['tayrona']);
  assert.deepEqual(places[0].logistics.pairWellWithSlugs, ['x']);
  assert.deepEqual(Object.keys(ler(path.join(guia, 'photos.json')).places), ['tayrona']);
  assert.equal(ler(path.join(coleta, 'candidatos.json')).lugares.length, 1);
  assert.deepEqual(ler(path.join(coleta, 'recusados.json')).recusados, [
    { slug: 'minca', name: 'Minca', motivo: 'povoado' },
  ]);
  fs.rmSync(raiz, { recursive: true });
});
