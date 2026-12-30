import {
  BookOpen,
  Camera,
  Copy,
  ExternalLink,
  Maximize2,
  Navigation,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  buildGoogleMapsPlaceUrl,
  formatAmountForInput,
  formatShortDate,
  orderKeyBetween,
  parseAmountInput, type ItineraryItem, type Place } from '@bordo/core';
import { PlacePhoto, useResolvedPlacePhotoUrl } from '@/components/signature/PlacePhoto';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { createRecord, updateRecord } from '@/db/mutations';
import { getGuideMapHints } from '@/features/discover/catalog';
import { openExternalNavigation } from '@/map/navigation';
import { PlaceLinkFix } from './PlaceLinkFix';
import { clearPlacePhoto, findAndAttachPlacePhoto, saveLocalPlacePhoto } from './placePhotoHelper';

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
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedPhotoUrl = useResolvedPlacePhotoUrl(place?.photoUrl);

  const mapHints = useLiveQuery(() => (place ? getGuideMapHints(place) : {}), [place]);
  const gmapsUrl = place ? buildGoogleMapsPlaceUrl({ ...place, ...mapHints }) : null;

  const [title, setTitle] = useState('');
  const [type, setType] = useState<ItineraryItem['type']>('visit');
  const [date, setDate] = useState<string>('__ideas__');
  const [startTime, setStartTime] = useState('');
  const [duration, setDuration] = useState('');
  const [cost, setCost] = useState('');
  const [currency, setCurrency] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<ItineraryItem['status']>('planned');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setType(item.type);
    setDate(item.date ?? '__ideas__');
    setStartTime(item.startTime ?? '');
    setDuration(item.durationMinutes ? String(item.durationMinutes) : '');
    setCost(formatAmountForInput(item.cost));
    setCurrency(item.currency ?? '');
    setNotes(item.notes ?? '');
    setStatus(item.status);
    setPhotoMessage(null);
    setZoomOpen(false);
  }, [item]);

  if (!item) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validCost = cost.trim() ? parseAmountInput(cost) : null;
    if (cost.trim() && !validCost) return;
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
        title: t('itinerary.copyOf', { title: item.title }),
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
    await deleteWithFeedback(
      { kind: 'delete', table: 'itinerary_items', id: item.id },
      { undoLabel: 'delete_item', toast: t('itinerary.itemDeleted', { title: item.title }) },
    );
    onClose();
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !place) return;
    setPhotoBusy(true);
    setPhotoMessage(null);
    try {
      await saveLocalPlacePhoto(place.id, file);
      setPhotoMessage(t('itinerary.photo.savedOffline'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleFindWikiPhoto = async () => {
    if (!place) return;
    setPhotoBusy(true);
    setPhotoMessage(null);
    try {
      const found = await findAndAttachPlacePhoto(place);
      setPhotoMessage(found ? t('itinerary.photo.found') : t('itinerary.photo.notFound'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!place) return;
    setPhotoBusy(true);
    setPhotoMessage(null);
    try {
      await clearPlacePhoto(place);
      setPhotoMessage(null);
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <>
      <aside
        data-testid="item-detail-drawer"
        className="fixed inset-x-3 bottom-20 top-20 z-40 lg:absolute lg:inset-auto lg:right-4 lg:top-4 lg:bottom-4 lg:w-[400px] flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-paper-lg)]"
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
          {/* Capa fotográfica do lugar + ações de foto */}
          {place && (
            <div className="space-y-2" data-testid="detail-place-photo-section">
              <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-line bg-surface-muted">
                <PlacePhoto
                  place={place}
                  alt={item.title}
                  iconClassName="h-8 w-8"
                  fallbackLabel={place.city ?? place.name}
                />

                {resolvedPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    aria-label={t('itinerary.photo.expand')}
                    className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs hover:bg-black/75 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                )}

                {place.photoUrl && place.photoAuthor && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/35 to-transparent px-3 pb-2 pt-6 text-[10px] text-white/95">
                    {place.photoLicense
                      ? t('discover.attribution.photoCredit', {
                          author: place.photoAuthor,
                          license: place.photoLicense,
                        })
                      : place.photoAuthor}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={photoBusy}
                  onClick={() => photoInputRef.current?.click()}
                  data-testid="detail-upload-photo-btn"
                >
                  <Camera className="h-3.5 w-3.5 text-terracotta" />
                  {t('itinerary.photo.upload')}
                </Button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadPhoto(e)}
                  data-testid="detail-upload-photo-input"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={photoBusy}
                  onClick={() => void handleFindWikiPhoto()}
                  data-testid="detail-find-photo-btn"
                >
                  <Sparkles className="h-3.5 w-3.5 text-seagreen" />
                  {t('itinerary.photo.findWiki')}
                </Button>
                {place.photoUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={photoBusy}
                    onClick={() => void handleRemovePhoto()}
                  >
                    {t('itinerary.photo.remove')}
                  </Button>
                )}
              </div>

              {photoMessage && (
                <p className="text-xs font-medium text-seagreen">{photoMessage}</p>
              )}

              {place.wikipediaSummary && (
                <div className="rounded-xl border border-line bg-paper/75 p-3 space-y-1.5">
                  <p className="text-xs leading-relaxed text-ink-muted">{place.wikipediaSummary}</p>
                  {place.website && (
                    <a
                      href={place.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-terracotta hover:underline"
                    >
                      <BookOpen className="h-3 w-3" />
                      {t('itinerary.photo.readMore')}
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">{t('itinerary.addModal.titleField')}</label>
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
              <label className="mb-1 block text-xs font-medium text-ink-muted">{t('itinerary.statusLabel')}</label>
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
                  {t('itinerary.dayNumber', { number: idx + 1 })} — {formatShortDate(d)} ({d})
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
              <AmountInput value={cost} currency={currency} onValueChange={setCost} />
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
                {gmapsUrl && (
                  <a
                    href={gmapsUrl}
                    data-testid="detail-open-gmaps"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {t('common.openGoogleMaps')}
                  </a>
                )}
              </div>
              {!gmapsUrl && <p className="text-ink-muted">{t('common.mapsUnderReview')}</p>}
              <PlaceLinkFix key={place.id} place={place} />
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

      {/* Visualização ampliada da foto */}
      {zoomOpen && resolvedPhotoUrl && (
        <div
          onClick={() => setZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label={t('common.close')}
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={resolvedPhotoUrl}
            alt={item.title}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
