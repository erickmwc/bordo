import { useLiveQuery } from 'dexie-react-hooks';
import { CheckSquare, Plus, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  evaluateTripHealth,
  newId,
  orderKeyBetween,
  orderKeysBetween,
  sortByOrderKey,
  type ChecklistItem,
  type ChecklistTemplateSource,
} from '@bordo/core';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { db } from '@/db/database';
import { commitOperations, createRecord, updateRecord, type Operation } from '@/db/mutations';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';

/** Os textos de cada modelo ficam no i18n; aqui, só se os itens são obrigatórios. */
const TEMPLATES: Record<Exclude<ChecklistTemplateSource, 'custom'>, { required: boolean }> = {
  schengen: { required: true },
  luggage: { required: false },
  before_leaving: { required: false },
};

export function ChecklistsPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();

  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .toArray(),
    [tripId],
  );
  const items = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklists = useLiveQuery(
    () =>
      db.checklists
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );

  const [newListTitle, setNewListTitle] = useState('');
  const [draftTextByList, setDraftTextByList] = useState<Record<string, string>>({});
  const [draftAssigneeByList, setDraftAssigneeByList] = useState<Record<string, string>>({});
  const [draftRequiredByList, setDraftRequiredByList] = useState<Record<string, boolean>>({});

  const sortedLists = useMemo(() => sortByOrderKey(checklists ?? []), [checklists]);

  const itemsByList = useMemo(() => {
    const map = new Map<string, ChecklistItem[]>();
    for (const item of checklistItems ?? []) {
      const arr = map.get(item.checklistId) ?? [];
      arr.push(item);
      map.set(item.checklistId, arr);
    }
    for (const [k, arr] of map.entries()) {
      map.set(k, sortByOrderKey(arr));
    }
    return map;
  }, [checklistItems]);

  const health = useMemo(() => {
    if (!trip) return null;
    return evaluateTripHealth({
      trip,
      destinations: destinations ?? [],
      reservations: reservations ?? [],
      itineraryItems: items ?? [],
      checklistItems: checklistItems ?? [],
    });
  }, [trip, destinations, reservations, items, checklistItems]);

  const handleCreateFromTemplate = async (key: Exclude<ChecklistTemplateSource, 'custom'>) => {
    const texts = t(`checklists.templateContent.${key}.items`, { returnObjects: true }) as string[];
    const lastListKey = sortedLists[sortedLists.length - 1]?.orderKey ?? null;
    const checklistId = newId();
    const keys = orderKeysBetween(null, null, texts.length);
    await commitOperations(
      [
        {
          kind: 'create',
          table: 'checklists',
          data: {
            id: checklistId,
            tripId,
            title: t(`checklists.templateContent.${key}.title`),
            templateSource: key,
            orderKey: orderKeyBetween(lastListKey, null),
          },
        },
        ...texts.map(
          (text, i): Operation => ({
            kind: 'create',
            table: 'checklist_items',
            data: {
              tripId,
              checklistId,
              text,
              assignee: null,
              dueDate: null,
              done: false,
              isRequiredDocument: TEMPLATES[key].required,
              orderKey: keys[i]!,
            },
          }),
        ),
      ],
      { recordUndo: true, undoLabel: 'create_checklist' },
    );
  };

  const handleCreateCustomList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListTitle.trim()) return;
    const lastListKey = sortedLists[sortedLists.length - 1]?.orderKey ?? null;
    await createRecord('checklists', {
      tripId,
      title: newListTitle.trim(),
      templateSource: 'custom',
      orderKey: orderKeyBetween(lastListKey, null),
    });
    setNewListTitle('');
  };

  const handleAddItem = async (checklistId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = (draftTextByList[checklistId] ?? '').trim();
    if (!text) return;
    const listItems = itemsByList.get(checklistId) ?? [];
    const lastKey = listItems[listItems.length - 1]?.orderKey ?? null;
    await createRecord('checklist_items', {
      tripId,
      checklistId,
      text,
      assignee: (draftAssigneeByList[checklistId] ?? '').trim() || null,
      dueDate: null,
      done: false,
      isRequiredDocument: Boolean(draftRequiredByList[checklistId]),
      orderKey: orderKeyBetween(lastKey, null),
    });
    setDraftTextByList((p) => ({ ...p, [checklistId]: '' }));
    setDraftAssigneeByList((p) => ({ ...p, [checklistId]: '' }));
    setDraftRequiredByList((p) => ({ ...p, [checklistId]: false }));
  };

  if (!trip) return null;

  return (
    <TripShellLayout tripId={trip.id} tripTitle={trip.title} alertCount={health?.alerts.length ?? 0}>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 space-y-6">
        <div>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
            {t('checklists.title')}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{t('checklists.subtitle')}</p>
        </div>

        {/* Modelos prontos + criar nova lista */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-terracotta" />
              {t('checklists.templatesTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(['schengen', 'luggage', 'before_leaving'] as const).map((tplKey) => (
                <Button
                  key={tplKey}
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCreateFromTemplate(tplKey)}
                  data-testid={`template-${tplKey}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t(`checklists.templates.${tplKey}`)}
                </Button>
              ))}
            </div>

            <form onSubmit={(e) => void handleCreateCustomList(e)} className="flex gap-2">
              <Input
                value={newListTitle}
                onChange={(e) => setNewListTitle(e.target.value)}
                placeholder={t('checklists.customPlaceholder')}
              />
              <Button type="submit" disabled={!newListTitle.trim()}>
                {t('checklists.newList')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Listas */}
        <div className="grid gap-5 lg:grid-cols-2">
          {sortedLists.map((list) => {
            const listItems = itemsByList.get(list.id) ?? [];
            const doneCount = listItems.filter((i) => i.done).length;
            const pct = listItems.length > 0 ? Math.round((doneCount / listItems.length) * 100) : 0;

            return (
              <Card key={list.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <CheckSquare className="h-4 w-4 text-seagreen" />
                      {list.title}
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      <Badge variant={pct === 100 && listItems.length > 0 ? 'seagreen' : 'default'}>
                        {t('checklists.progress', { done: doneCount, total: listItems.length })}
                      </Badge>
                      <button
                        type="button"
                        onClick={() =>
                          void deleteWithFeedback(
                            [
                              { kind: 'delete', table: 'checklists', id: list.id },
                              ...listItems.map((it) => ({
                                kind: 'delete' as const,
                                table: 'checklist_items' as const,
                                id: it.id,
                              })),
                            ],
                            {
                              undoLabel: 'delete_checklist',
                              toast: t('checklists.listDeleted'),
                              confirm: {
                                title: t('checklists.deleteConfirm.title', { title: list.title }),
                                description: t('checklists.deleteConfirm.description', {
                                  count: listItems.length,
                                }),
                                confirmLabel: t('common.delete'),
                              },
                            },
                          )
                        }
                        aria-label={t('common.delete')}
                        className="text-ink-muted hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-seagreen transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <ul className="space-y-2">
                    {listItems.map((it) => (
                      <li
                        key={it.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-elevated px-3 py-2"
                      >
                        <label className="flex items-start gap-2.5 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={it.done}
                            onChange={() =>
                              void updateRecord('checklist_items', it.id, { done: !it.done })
                            }
                            className="mt-0.5 h-4 w-4 accent-seagreen cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p
                              className={`text-sm ${
                                it.done ? 'line-through text-ink-muted' : 'text-ink'
                              }`}
                            >
                              {it.text}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                              {it.assignee && <span>{t('checklists.assignee', { name: it.assignee })}</span>}
                              {it.dueDate && <span className="tabular-nums">{t('checklists.due', { date: it.dueDate.split('-').reverse().join('/') })}</span>}
                              {it.isRequiredDocument && !it.done && (
                                <span className="inline-flex items-center gap-0.5 text-amber font-medium">
                                  <ShieldAlert className="h-3 w-3" />
                                  {t('checklists.required')}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteWithFeedback(
                              { kind: 'delete', table: 'checklist_items', id: it.id },
                              { undoLabel: 'delete_item', toast: t('checklists.itemDeleted') },
                            )
                          }
                          aria-label={t('common.delete')}
                          className="text-ink-muted hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  <form
                    onSubmit={(e) => void handleAddItem(list.id, e)}
                    className="space-y-2 pt-2 border-t border-line"
                  >
                    <div className="flex gap-2">
                      <Input
                        value={draftTextByList[list.id] ?? ''}
                        onChange={(e) =>
                          setDraftTextByList((p) => ({ ...p, [list.id]: e.target.value }))
                        }
                        placeholder={t('checklists.addItemPlaceholder')}
                        className="min-h-10 text-xs"
                      />
                      <Button size="sm" type="submit">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <Input
                        value={draftAssigneeByList[list.id] ?? ''}
                        onChange={(e) =>
                          setDraftAssigneeByList((p) => ({ ...p, [list.id]: e.target.value }))
                        }
                        placeholder={t('checklists.assigneePlaceholder')}
                        className="min-h-8 w-40 text-xs"
                      />
                      <label className="flex items-center gap-1.5 text-ink-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draftRequiredByList[list.id])}
                          onChange={(e) =>
                            setDraftRequiredByList((p) => ({
                              ...p,
                              [list.id]: e.target.checked,
                            }))
                          }
                          className="accent-terracotta"
                        />
                        <span>{t('checklists.requiredDoc')}</span>
                      </label>
                    </div>
                  </form>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </TripShellLayout>
  );
}
