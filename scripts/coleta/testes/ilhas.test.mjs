import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FOLGA_DO_CONTORNO_M,
  caixasDeIlha,
  contornoDoPais,
  distanciaDoContornoM,
  longeDoContornoM,
} from '../area.mjs';

// Um continente quadrado, sem as ilhas, como o contorno simplificado
const CONTINENTE = [
  [
    [14.3, 40.6],
    [15.3, 40.6],
    [15.3, 41.4],
    [14.3, 41.4],
    [14.3, 40.6],
  ],
];
const CAPRI = { lat: 40.5509, lng: 14.2429 };
const CAIXA_DE_CAPRI = [40.535, 14.19, 40.565, 14.27];
const CAIXA_NO_CONTINENTE = [40.65, 14.35, 40.75, 14.45];

test('ilha fora do contorno conta como do país quando está na caixa de uma cidade dela', () => {
  assert.ok(distanciaDoContornoM(CAPRI, CONTINENTE) > FOLGA_DO_CONTORNO_M);
  const ilhas = caixasDeIlha([CAIXA_DE_CAPRI, CAIXA_NO_CONTINENTE], CONTINENTE);
  assert.deepEqual(ilhas, [CAIXA_DE_CAPRI]);
  assert.equal(longeDoContornoM(CAPRI, CONTINENTE, ilhas), 0);
});

test('fora da caixa da ilha, o mar continua fora do país', () => {
  const ilhas = caixasDeIlha([CAIXA_DE_CAPRI], CONTINENTE);
  const mar = { lat: 40.3, lng: 14.1 };
  assert.ok(longeDoContornoM(mar, CONTINENTE, ilhas) > FOLGA_DO_CONTORNO_M);
});

test('Capri, no contorno de verdade da Itália', (t) => {
  const contorno = contornoDoPais('IT');
  t.diagnostic(`Capri a ${distanciaDoContornoM(CAPRI, contorno)} m do contorno`);
  const ilhas = caixasDeIlha([CAIXA_DE_CAPRI], contorno);
  assert.ok(longeDoContornoM(CAPRI, contorno, ilhas) <= FOLGA_DO_CONTORNO_M);
});
