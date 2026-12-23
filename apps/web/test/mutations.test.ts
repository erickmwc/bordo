import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { commitOperations, createRecord, undoManager, updateRecord } from '@/db/mutations';
import {
  buildDeleteExpenseOperations,
  rescaleToTotal,
  splitEvenly,
} from '@/features/expenses/expenseOperations';
import { cashExpenseData, itemData, lotData, tripData } from './factories';

const undoable = { recordUndo: true, undoLabel: 'teste' };

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  undoManager.clear();
});

describe('commitOperations', () => {
  it('desfaz e refaz de uma vez uma ação que mexe em várias tabelas', async () => {
    const trip = await createRecord('trips', tripData());
    const item = await createRecord('itinerary_items', itemData());
    await commitOperations(
      [
        { kind: 'update', table: 'trips', id: trip.id, changes: { title: 'Novo nome' } },
        { kind: 'delete', table: 'itinerary_items', id: item.id },
      ],
      undoable,
    );
    expect(undoManager.peekUndoId()).not.toBeNull();

    await undoManager.undo();
    expect((await db.trips.get(trip.id))?.title).toBe('Bálcãs');
    expect((await db.itinerary_items.get(item.id))?.deletedAt).toBeNull();

    await undoManager.redo();
    expect((await db.trips.get(trip.id))?.title).toBe('Novo nome');
    expect((await db.itinerary_items.get(item.id))?.deletedAt).not.toBeNull();
  });

  it('não grava nada quando uma das operações falha', async () => {
    await expect(
      commitOperations(
        [
          { kind: 'create', table: 'trips', data: tripData() },
          // Uma função não pode ser gravada no IndexedDB: a segunda gravação estoura
          { kind: 'create', table: 'trips', data: tripData({ title: (() => 1) as never }) },
        ],
        undoable,
      ),
    ).rejects.toThrow();
    expect(await db.trips.count()).toBe(0);
  });

  it('desfazer preserva o que mudou em outros campos depois', async () => {
    const item = await createRecord('itinerary_items', itemData());
    await updateRecord('itinerary_items', item.id, { title: 'Castelo' }, undoable);
    await updateRecord('itinerary_items', item.id, { notes: 'Levar água' });
    await undoManager.undo();
    expect(await db.itinerary_items.get(item.id)).toMatchObject({
      title: 'Fortaleza',
      notes: 'Levar água',
    });
  });

  it('sem conta conectada, não acumula fila de envio', async () => {
    await createRecord('trips', tripData());
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('gasto em dinheiro vivo', () => {
  it('apagar devolve o dinheiro à carteira, e desfazer o retira de novo', async () => {
    const lot = await createRecord('currency_lots', lotData());
    const expense = await createRecord('expenses', cashExpenseData(lot.id));
    await commitOperations(buildDeleteExpenseOperations(expense, [lot]), undoable);
    expect((await db.currency_lots.get(lot.id))?.amountRemaining).toBe('500');

    await undoManager.undo();
    expect((await db.currency_lots.get(lot.id))?.amountRemaining).toBe('400');
    expect((await db.expenses.get(expense.id))?.deletedAt).toBeNull();
  });
});

describe('divisão do gasto', () => {
  it('partes iguais sempre somam o total', () => {
    expect(splitEvenly('100', 3)).toEqual(['33.33', '33.33', '33.34']);
    expect(splitEvenly('0.01', 2)).toEqual(['0', '0.01']);
  });

  it('valores antigos em outra moeda são ajustados para o total do gasto', () => {
    expect(rescaleToTotal(['300', '300'], '100')).toEqual(['50', '50']);
    expect(rescaleToTotal(['60', '40'], '100')).toEqual(['60', '40']);
  });
});
