import { Copy, ExternalLink, Navigation, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate, orderKeyBetween, type ItineraryItem, type Place } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { createRecord, softDeleteRecord, updateRecord } from '@/db/mutations';
import { openExternalNavigation } from '@/map/navigation';

/**
 * Painel de detalhes do item do roteiro.
 * No desktop abre flutuando sobre o mapa (sem trocar de tela); no celular ocupa um drawer sobreposto.
 */
export function ItemDetailDrawer({
  item,
  place,
  tripDates,
  onClose,
}: {
  item: ItineraryItem | null;
  place: Place | null;
  tripDates: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ItineraryItem['type']>('visit');
  const [date, setDate] = useState<string>('__ideas__');
  const [startTime, setStartTime] = useState('');
  const [duration, setDuration] = useState('');
  const [cost, setCost] = useState('');
  const [currency, setCurrency] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<ItineraryItem['status']>('planned');

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setType(item.type);
    setDate(item.date ?? '__ideas__');
    setStartTime(item.startTime ?? '');
    setDuration(item.durationMinutes ? String(item.durationMinutes) : '');
    setCost(item.cost ?? '');
    setCurrency(item.currency ?? '');
    setNotes(item.notes ?? '');
    setStatus(item.status);
  }, [item]);

  if (!item) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCost = cost.trim().replace(',', '.');
    const validCost = /^\d+(\.\d+)?$/.test(cleanCost) ? cleanCost : null;
    await updateRecord(
      'itinerary_items',
      item.id,
      {
        title: title.trim() || item.title,
        type,
        date: date === '__ideas__' ? null : date,
        startTime: /^\d{2}:\d{2}$/.test(startTime) ? startTime : null,
        durationMinutes: duration ? Number(duration) : null,
        cost: validCost,
        currency: validCost && currency ? currency.toUpperCase() : null,
        notes,
        status,
      },
      { recordUndo: true, undoLabel: 'edit_item' },
    );
    onClose();
  };

  const handleDuplicate = async () => {
    await createRecord(
      'itinerary_items',
      {
        tripId: item.tripId,
        date: item.date,
        orderKey: orderKeyBetween(item.orderKey, null),
        type: item.type,
        placeId: item.placeId,
        title: `${item.title} (cópia)`,
        startTime: item.startTime,
        durationMinutes: item.durationMinutes,
        cost: item.cost,
        currency: item.currency,
        notes: item.notes,
        links: item.links,
        attachmentIds: item.attachmentIds,
        status: 'planned',
      },
      { recordUndo: true, undoLabel: 'duplicate_item' },
    );
    onClose();
  };

  const handleDelete = async () => {
    await softDeleteRecord('itinerary_items', item.id, {
      recordUndo: true,
      undoLabel: 'delete_item',
    });
    onClose();
  };

  return (
    <aside
      data-testid="item-detail-drawer"
      className="fixed inset-x-3 bottom-20 top-20 z-40 lg:absolute lg:inset-auto lg:right-4 lg:top-4 lg:bottom-4 lg:w-96 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-paper-lg)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="font-serif text-lg font-bold text-ink truncate">
          {t('itinerary.actions.details')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="thin-scrollbar flex-1 overflow-y-auto p-4 space-y-3.5"
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted">Título</label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            data-testid="detail-title-input"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('itinerary.addModal.freeType')}
            </label>
            <Select
              value={type}
              onChange={(e) => setType(e.target.value as ItineraryItem['type'])}
            >
              {(['visit', 'meal', 'activity', 'transport', 'note'] as const).map((tp) => (
                <option key={tp} value={tp}>
                  {t(`itinerary.itemTypes.${tp}`)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">Status</label>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as ItineraryItem['status'])}
            >
              <option value="planned">{t('itinerary.status.planned')}</option>
              <option value="done">{t('itinerary.status.done')}</option>
              <option value="skipped">{t('itinerary.status.skipped')}</option>
            </Select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted">
            {t('itinerary.actions.moveToDay')}
          </label>
          <Select
            value={date}
            onChange={(e) => setDate(e.target.value)}
            data-testid="detail-day-select"
          >
            <option value="__ideas__">{t('itinerary.ideaBank')}</option>
            {tripDates.map((d, idx) => (
              <option key={d} value={d}>
                Dia {idx + 1} — {formatShortDate(d)} ({d})
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('itinerary.addModal.startTime')}
            </label>
            <Input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('itinerary.addModal.duration')}
            </label>
            <Input
              type="number"
              min={0}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('itinerary.addModal.cost')}
            </label>
            <Input value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              {t('itinerary.addModal.currency')}
            </label>
            <Input
              value={currency}
              maxLength={3}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              placeholder="EUR"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted">
            {t('itinerary.addModal.notes')}
          </label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            data-testid="detail-notes-input"
          />
        </div>

        {place && (
          <div className="rounded-xl border border-line bg-surface-muted/60 p-3 space-y-2 text-xs">
            <p className="font-medium text-ink">{place.name}</p>
            {place.address && <p className="text-ink-muted">{place.address}</p>}
            <p className="tabular-nums font-mono text-[11px] text-ink-muted">
              {place.lat.toFixed(5)}, {place.lng.toFixed(5)}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="seagreen"
                onClick={() => openExternalNavigation(place.lat, place.lng, item.title)}
              >
                <Navigation className="h-3.5 w-3.5" />
                {t('itinerary.actions.go')}
              </Button>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Google Maps
              </a>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleDuplicate()}
            >
              <Copy className="h-3.5 w-3.5" />
              {t('common.duplicate')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={() => void handleDelete()}
              data-testid="detail-delete-btn"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('common.delete')}
            </Button>
          </div>

          <Button type="submit" size="sm" data-testid="detail-save-btn">
            {t('common.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}
