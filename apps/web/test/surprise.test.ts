import { beforeEach, describe, expect, it } from 'vitest';
import { exportFullBackupZip, readBackupZip } from '@/db/backup';
import { db } from '@/db/database';
import { createRecord, softDeleteRecord } from '@/db/mutations';
import { centsToInput, parseCents } from '@/features/surprise/amounts';
import { buildCalendarFile } from '@/features/surprise/calendarFile';
import {
  clearSurprise,
  hashPin,
  readSeal,
  saveSeal,
  saveSession,
} from '@/features/surprise/localState';
import { PACKING_CONDITIONS, packingGroups } from '@/features/surprise/packingList';
import { buildTripPackage, importPart } from '@/features/surprise/tripPackage';
import i18n from '@/i18n';
// @ts-expect-error módulo do servidor, em JavaScript puro
import { PACKING_CONDITIONS as SERVER_LIST } from '../../../servidor/surpresas/regras.mjs';
import {
  cashExpenseData,
  destinationData,
  itemData,
  lotData,
  TRIP_ID,
  tripData,
} from './factories';

const wipe = () => Promise.all(db.tables.map((table) => table.clear()));
beforeEach(wipe);

/** Duas cidades, três dias com passeio, uma ideia sem dia e uma reserva */
async function createSecretTrip() {
  await createRecord('trips', tripData({ title: 'Lisboa e Porto', endDate: '2027-04-20' }));
  await createRecord(
    'destinations',
    destinationData({
      name: 'Lisboa',
      countryCode: 'PT',
      arrivalDate: '2027-04-17',
      departureDate: '2027-04-19',
    }),
  );
  await createRecord(
    'destinations',
    destinationData({
      name: 'Porto',
      countryCode: 'PT',
      arrivalDate: '2027-04-19',
      departureDate: '2027-04-20',
      orderKey: 'a1',
    }),
  );
  const first = await createRecord(
    'itinerary_items',
    itemData({ title: 'Torre de Belém', date: '2027-04-17', cost: '15.00', currency: 'EUR' }),
  );
  await createRecord('itinerary_items', itemData({ title: 'Livraria Lello', date: '2027-04-19' }));
  await createRecord('itinerary_items', itemData({ title: 'Ideia: Sintra', date: null }));
  return first.id;
}
const names = (part: { rows: object } | undefined) => JSON.stringify(part?.rows ?? {});

describe('roteiro mandado para a surpresa', () => {
  it('no modo completo vai tudo de uma vez, menos os preços', async () => {
    await createSecretTrip();
    const pack = (await buildTripPackage(TRIP_ID, 'all', 'BRL'))!;
    expect(pack.parts).toHaveLength(1);
    for (const title of ['Torre de Belém', 'Livraria Lello', 'Ideia: Sintra', 'Porto']) {
      expect(names(pack.parts[0])).toContain(title);
    }
    expect(names(pack.parts[0])).not.toContain('15.00');
  });

  it('no modo dia a dia cada parte só traz o que já pode ser visto', async () => {
    await createSecretTrip();
    const pack = (await buildTripPackage(TRIP_ID, 'daily', 'BRL'))!;
    expect(pack.parts.map((p) => p.date)).toEqual([
      null,
      '2027-04-17',
      '2027-04-18',
      '2027-04-19',
      '2027-04-20',
    ]);
    const [base, day1, , day3] = pack.parts;
    for (const secret of ['Porto"', 'Torre', 'Lello', 'Sintra']) {
      expect(names(base).replace('Lisboa e Porto"', '')).not.toContain(secret);
    }
    expect(names(day1)).toContain('Torre de Belém');
    expect(names(day1)).not.toContain('Lello');
    expect(names(day3)).toContain('Livraria Lello');
    expect(names(day3)).toContain('Porto');
    expect(pack.parts.some((p) => names(p).includes('Sintra'))).toBe(false);
    // Meia-noite em Lisboa (horário de verão), com o aviso 12 horas antes
    expect(new Date(day1!.releaseAt!).toISOString()).toBe('2027-04-16T23:00:00.000Z');
    expect(day1!.releaseAt! - day1!.hintAt!).toBe(12 * 3_600_000);
  });

  it('muda de assinatura só quando o conteúdo muda', async () => {
    await createSecretTrip();
    const before = (await buildTripPackage(TRIP_ID, 'all', 'BRL'))!.digest;
    expect((await buildTripPackage(TRIP_ID, 'all', 'BRL'))!.digest).toBe(before);
    await createRecord('itinerary_items', itemData({ title: 'Passeio de barco' }));
    expect((await buildTripPackage(TRIP_ID, 'all', 'BRL'))!.digest).not.toBe(before);
  });

  it('leva os gastos só no resumo da prestação de contas', async () => {
    await createSecretTrip();
    const lot = await createRecord('currency_lots', lotData());
    await createRecord('expenses', cashExpenseData(lot.id));
    const pack = (await buildTripPackage(TRIP_ID, 'all', 'BRL'))!;
    expect(pack.expenses).toHaveLength(1);
    expect(pack.expenses[0]!.amount).toBeGreaterThan(0);
    expect(Object.keys(pack.parts[0]!.rows)).not.toContain('expenses');
  });
});

describe('roteiro recebido', () => {
  it('vira uma viagem normal, e receber de novo não desfaz o que a pessoa mudou', async () => {
    const itemId = await createSecretTrip();
    const pack = (await buildTripPackage(TRIP_ID, 'all', 'BRL'))!;
    await wipe();

    const { rows } = JSON.parse(JSON.stringify(pack.parts[0])) as { rows: object };
    await importPart(rows);
    expect((await db.trips.get(TRIP_ID))?.title).toBe('Lisboa e Porto');
    expect(await db.destinations.count()).toBe(2);
    expect(await db.itinerary_items.count()).toBe(3);

    await softDeleteRecord('itinerary_items', itemId);
    await importPart(rows);
    expect((await db.itinerary_items.get(itemId))?.deletedAt).toBeTruthy();
    expect(await db.itinerary_items.count()).toBe(3);
  });

  it('descarta linha estragada e link que não é de internet', async () => {
    await createSecretTrip();
    const pack = (await buildTripPackage(TRIP_ID, 'all', 'BRL'))!;
    await wipe();
    const rows = JSON.parse(JSON.stringify(pack.parts[0]!.rows)) as Record<
      string,
      Array<Record<string, unknown>>
    >;
    rows['itinerary_items']![0]!['links'] = [
      { label: 'mau', url: 'javascript:alert(1)' },
      { label: 'bom', url: 'https://exemplo.pt' },
    ];
    rows['itinerary_items']!.push({ id: 'x', tripId: TRIP_ID, title: 42 });
    rows['payment_methods'] = [{ id: 'intruso' }];
    await importPart(rows);
    const items = await db.itinerary_items.toArray();
    expect(items).toHaveLength(3);
    expect(items.flatMap((i) => i.links.map((l) => l.url))).toEqual(['https://exemplo.pt']);
    expect(await db.payment_methods.count()).toBe(0);
    await importPart('lixo');
  });
});

describe('o que fica no aparelho', () => {
  const seal = {
    tripId: TRIP_ID,
    roundId: 'r',
    mode: 'all',
    digest: null,
    sealed: true,
    pin: null,
  } as const;

  it('o backup leva o lacre da viagem, mas não a chave de entrada', async () => {
    await saveSeal(seal);
    await saveSession('chave-secreta');
    const blob = await exportFullBackupZip();
    const content = JSON.stringify(await readBackupZip(blob));
    expect(content).toContain('surprise_seal');
    expect(content).not.toContain('chave-secreta');
  });

  it('sair da surpresa tira o lacre', async () => {
    await saveSeal(seal);
    await clearSurprise();
    expect(await readSeal()).toBeNull();
  });

  it('a cópia do PIN não guarda o PIN', async () => {
    const copy = (await hashPin('4821'))!;
    expect(JSON.stringify(copy)).not.toContain('4821');
    expect((await hashPin('4821', copy.salt))!.hash).toBe(copy.hash);
    expect((await hashPin('4822', copy.salt))!.hash).not.toBe(copy.hash);
  });
});

describe('textos e contas', () => {
  it('a lista da mala conhece todas as condições do serviço e não repete itens', () => {
    expect([...PACKING_CONDITIONS].sort()).toEqual([...(SERVER_LIST as string[])].sort());
    const items = packingGroups(i18n.t, {
      conditions: PACKING_CONDITIONS,
      extras: ['Livro'],
    }).flatMap((g) => g.items);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
    expect(items.some((i) => i.label.includes('surprise.'))).toBe(false);
  });

  it('o evento da agenda vai da ida à volta sem dizer o lugar', async () => {
    const file = buildCalendarFile({
      uid: 'u',
      start: '2027-04-17',
      end: '2027-04-20',
      title: 'Viagem; surpresa',
      description: 'a, b',
    });
    const text = await file.text();
    expect(text).toContain('DTSTART;VALUE=DATE:20270417');
    expect(text).toContain('DTEND;VALUE=DATE:20270421');
    expect(text).toContain('SUMMARY:Viagem\\; surpresa');
  });

  it('valores digitados viram centavos', () => {
    expect(parseCents('1.250,50')).toBe(125050);
    expect(parseCents('abc')).toBeNull();
    expect(parseCents('', 0)).toBe(0);
    expect(parseCents(centsToInput(99999))).toBe(99999);
  });
});
