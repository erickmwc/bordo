import { describe, expect, it } from 'vitest';
import {
  buildFieldPatch,
  mergeRecordFieldByField,
  orderKeyBetween,
  orderKeysBetween,
  sortByOrderKey,
  type ItineraryItem,
} from '../src/index.js';

function makeItem(overrides: Partial<ItineraryItem> = {}): ItineraryItem {
  return {
    id: 'item-1',
    createdAt: '2027-04-01T10:00:00.000Z',
    updatedAt: '2027-04-01T10:00:00.000Z',
    updatedBy: 'user-a',
    deletedAt: null,
    fieldUpdatedAt: {
      title: '2027-04-01T10:00:00.000Z',
      notes: '2027-04-01T10:00:00.000Z',
      date: '2027-04-01T10:00:00.000Z',
    },
    tripId: 'trip-1',
    date: '2027-04-18',
    orderKey: 'a0',
    type: 'visit',
    placeId: null,
    title: 'Fortaleza de Kalemegdan',
    startTime: null,
    durationMinutes: 90,
    cost: null,
    currency: null,
    notes: 'Nota inicial',
    links: [],
    attachmentIds: [],
    status: 'planned',
    ...overrides,
  };
}

describe('sync LWW campo-a-campo e índice fracionário', () => {
  it('preserva edições concorrentes em campos diferentes', () => {
    const base = makeItem();
    const { next: localEdited } = buildFieldPatch(
      base,
      { title: 'Fortaleza ao Pôr do Sol' },
      'user-a',
      '2027-04-01T10:05:00.000Z',
    );
    const { next: remoteEdited } = buildFieldPatch(
      base,
      { notes: 'Levar casaco corta-vento' },
      'user-b',
      '2027-04-01T10:06:00.000Z',
    );

    const { merged } = mergeRecordFieldByField(localEdited, remoteEdited);
    expect(merged.title).toBe('Fortaleza ao Pôr do Sol');
    expect(merged.notes).toBe('Levar casaco corta-vento');
  });

  it('resolve conflito no mesmo campo mantendo o timestamp mais recente', () => {
    const base = makeItem();
    const { next: localEdited } = buildFieldPatch(
      base,
      { title: 'Título local mais antigo' },
      'user-a',
      '2027-04-01T10:05:00.000Z',
    );
    const { next: remoteEdited } = buildFieldPatch(
      base,
      { title: 'Título remoto mais novo' },
      'user-b',
      '2027-04-01T10:07:00.000Z',
    );

    const { merged, winningFieldsFromRemote } = mergeRecordFieldByField(
      localEdited,
      remoteEdited,
    );
    expect(merged.title).toBe('Título remoto mais novo');
    expect(winningFieldsFromRemote).toContain('title');
  });

  it('ordena com índice fracionário inserindo entre itens sem renumerar os demais', () => {
    const [k1, k2, k3] = orderKeysBetween(null, null, 3);
    const mid = orderKeyBetween(k1, k2);
    const sorted = sortByOrderKey([
      { id: '3', orderKey: k3! },
      { id: 'mid', orderKey: mid },
      { id: '2', orderKey: k2! },
      { id: '1', orderKey: k1! },
    ]);
    expect(sorted.map((s) => s.id)).toEqual(['1', 'mid', '2', '3']);
  });
});
