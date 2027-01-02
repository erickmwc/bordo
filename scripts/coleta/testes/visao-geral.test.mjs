import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { conferirVisaoGeral } from '../visao-geral.mjs';

const PASTA = new URL('../../../apps/web/public/recommendations/', import.meta.url);

for (const arquivo of readdirSync(PASTA).filter((f) => /^[A-Z]{2}(-[A-Z]{2})?\.json$/.test(f))) {
  test(`o guia ${arquivo} tem tudo que as telas do app leem`, () => {
    const { overview } = JSON.parse(readFileSync(new URL(arquivo, PASTA), 'utf8'));
    assert.deepEqual(conferirVisaoGeral(overview), []);
  });
}

test('aponta lista com outro nome e mês em outro formato', () => {
  const problemas = conferirVisaoGeral({
    currency: {},
    practicalInfo: { languages: [], plugTypes: [] },
    regions: [],
    foodAndShopping: [],
    monthlyCalendar: [{ month: 1, weatherSummary: 'Frio', highlights: 'Museus' }],
  });
  assert.equal(problemas.length, 2);
  assert.match(problemas[0], /localFoodAndCulture/);
  assert.match(problemas[1], /mês 1: .*highlights.*avgTempC/);
});
