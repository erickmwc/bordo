import { Link2, MapPin, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate, orderKeyBetween, parseAmountInput, type ItineraryItem } from '@bordo/core';
import { Badge } from '@/components/ui/badge';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { createRecord } from '@/db/mutations';
import {
  resolveAndSaveGoogleMapsPlace,
  searchPlaces,
  ShortLinkError,
  type GeocodingResult,
} from '@/geocoding/search';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { findAndAttachPlacePhoto } from './placePhotoHelper';

export function AddItemModal({
  open,
  onOpenChange,
  tripId,
  tripDates,
  defaultDate,
  baseCurrency,
  lastOrderKeyForDate,
  biasCoords,
  initialCoords,
  defaultTab = 'search',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  tripDates: string[];
  defaultDate: string | null;
  baseCurrency: string;
  lastOrderKeyForDate: (date: string | null) => string | null;
  biasCoords?: { lat: number; lng: number };
  initialCoords?: { lat: number; lng: number } | null;
  defaultTab?: 'search' | 'link' | 'free';
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'search' | 'link' | 'free'>(defaultTab);
  const [targetDate, setTargetDate] = useState<string>(defaultDate ?? '__ideas__');

  // Aba Busca
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Aba Link Google Maps
  const [gmapsUrl, setGmapsUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [parsingLink, setParsingLink] = useState(false);

  // Aba Livre / Coordenadas clicadas no mapa
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ItineraryItem['type']>('visit');
  const [startTime, setStartTime] = useState('');
  const [duration, setDuration] = useState('60');
  const [cost, setCost] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTargetDate(defaultDate ?? '__ideas__');
      setTab(initialCoords ? 'free' : defaultTab);
      setCurrency(baseCurrency);
      setLinkError(null);
      if (initialCoords) {
        setTitle(`Ponto (${initialCoords.lat.toFixed(4)}, ${initialCoords.lng.toFixed(4)})`);
      }
    }
  }, [open, defaultDate, defaultTab, baseCurrency, initialCoords]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      setSearching(true);
      void searchPlaces(query, {
        biasLat: biasCoords?.lat,
        biasLng: biasCoords?.lng,
        limit: 8,
      })
        .then(setResults)
        .finally(() => setSearching(false));
    }, 400);
    return () => clearTimeout(timer);
  }, [query, biasCoords?.lat, biasCoords?.lng]);

  const resolvedDate = targetDate === '__ideas__' ? null : targetDate;

  const handleAddFromSearch = async (res: GeocodingResult) => {
    setSaving(true);
    try {
      let placeId = res.id ?? null;
      if (!placeId) {
        const created = await createRecord('places', {
          name: res.name,
          lat: res.lat,
          lng: res.lng,
          address: res.address,
          city: res.city,
          countryCode: res.countryCode,
          category: res.category,
          source: res.source,
          osmId: res.osmId,
          wikidataId: null,
          openingHours: null,
          website: null,
          wikipediaSummary: null,
          photoUrl: null,
          photoAuthor: null,
          photoLicense: null,
          popularity: 0,
          searchKeys: [res.name.toLowerCase()],
        });
        placeId = created.id;
        void findAndAttachPlacePhoto(created);
      }

      const lastKey = lastOrderKeyForDate(resolvedDate);
      const itemType: ItineraryItem['type'] =
        res.category === 'restaurant' || res.category === 'cafe'
          ? 'meal'
          : res.category === 'transport'
            ? 'transport'
            : 'visit';

      await createRecord(
        'itinerary_items',
        {
          tripId,
          date: resolvedDate,
          orderKey: orderKeyBetween(lastKey, null),
          type: itemType,
          placeId,
          title: res.name,
          startTime: null,
          durationMinutes: 60,
          cost: null,
          currency: null,
          notes: '',
          links: [],
          attachmentIds: [],
          status: 'planned',
        },
        { recordUndo: true, undoLabel: 'add_item' },
      );

      setQuery('');
      setResults([]);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const handleParseGoogleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    setParsingLink(true);
    try {
      const place = await resolveAndSaveGoogleMapsPlace(gmapsUrl);
      if (!place) {
        setLinkError(t('itinerary.addModal.linkError'));
        return;
      }

      const lastKey = lastOrderKeyForDate(resolvedDate);
      await createRecord(
        'itinerary_items',
        {
          tripId,
          date: resolvedDate,
          orderKey: orderKeyBetween(lastKey, null),
          type: 'visit',
          placeId: place.id,
          title: place.name,
          startTime: null,
          durationMinutes: 60,
          cost: null,
          currency: null,
          notes: '',
          links: [{ label: 'Google Maps', url: gmapsUrl.trim() }],
          attachmentIds: [],
          status: 'planned',
        },
        { recordUndo: true, undoLabel: 'add_from_gmaps' },
      );
      setGmapsUrl('');
      onOpenChange(false);
    } catch (err) {
      setLinkError(
        t(
          err instanceof ShortLinkError
            ? 'itinerary.addModal.shortLinkError'
            : 'itinerary.addModal.linkError',
        ),
      );
    } finally {
      setParsingLink(false);
    }
  };

  const handleAddFreeItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const validCost = cost.trim() ? parseAmountInput(cost) : null;
    if (!title.trim() || (cost.trim() && !validCost)) return;
    setSaving(true);
    try {
      let placeId: string | null = null;
      if (initialCoords) {
        const createdPlace = await createRecord('places', {
          name: title.trim(),
          lat: initialCoords.lat,
          lng: initialCoords.lng,
          address: null,
          city: null,
          countryCode: null,
          category: 'attraction',
          source: 'manual',
          osmId: null,
          wikidataId: null,
          openingHours: null,
          website: null,
          wikipediaSummary: null,
          photoUrl: null,
          photoAuthor: null,
          photoLicense: null,
          popularity: 0,
          searchKeys: [title.trim().toLowerCase()],
        });
        placeId = createdPlace.id;
      }

      const lastKey = lastOrderKeyForDate(resolvedDate);

      await createRecord(
        'itinerary_items',
        {
          tripId,
          date: resolvedDate,
          orderKey: orderKeyBetween(lastKey, null),
          type,
          placeId,
          title: title.trim(),
          startTime: /^\d{2}:\d{2}$/.test(startTime) ? startTime : null,
          durationMinutes: duration ? Number(duration) : null,
          cost: validCost,
          currency: validCost ? currency.toUpperCase() : null,
          notes: notes.trim(),
          links: [],
          attachmentIds: [],
          status: 'planned',
        },
        { recordUndo: true, undoLabel: 'add_free_item' },
      );

      setTitle('');
      setStartTime('');
      setCost('');
      setNotes('');
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('itinerary.addModal.title')}>
        {/* Seletor de destino (Dia ou Banco de Ideias) */}
        <div className="mb-4">
          <label className="mb-1 block text-xs font-medium text-ink-muted">
            {t('itinerary.addModal.dayLabel')}
          </label>
          <Select
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            data-testid="add-item-day-select"
          >
            <option value="__ideas__">{t('itinerary.ideaBank')}</option>
            {tripDates.map((d, idx) => (
              <option key={d} value={d}>
                {t('itinerary.dayNumber', { number: idx + 1 })} — {formatShortDate(d)} ({d})
              </option>
            ))}
          </Select>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as 'search' | 'link' | 'free')}>
          <TabsList className="w-full grid grid-cols-3">
            <TabsTrigger value="search" data-testid="add-tab-search">
              <Search className="h-3.5 w-3.5" />
              <span className="truncate">{t('itinerary.addModal.tabSearch')}</span>
            </TabsTrigger>
            <TabsTrigger value="link" data-testid="add-tab-link">
              <Link2 className="h-3.5 w-3.5" />
              <span className="truncate">Google Maps</span>
            </TabsTrigger>
            <TabsTrigger value="free" data-testid="add-tab-free">
              <Plus className="h-3.5 w-3.5" />
              <span className="truncate">{t('itinerary.addModal.tabFree')}</span>
            </TabsTrigger>
          </TabsList>

          {/* Aba 1: Busca com Photon / Nominatim + cache permanente */}
          <TabsContent value="search" className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-ink-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('itinerary.addModal.searchPlaceholder')}
                className="pl-9"
                autoFocus
                data-testid="place-search-input"
              />
            </div>

            {searching && (
              <p className="text-xs text-ink-muted">{t('itinerary.addModal.searching')}</p>
            )}

            <div className="max-h-64 overflow-y-auto divide-y divide-line rounded-xl border border-line bg-surface-elevated">
              {results.map((r, idx) => (
                <button
                  key={`${r.name}-${idx}`}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAddFromSearch(r)}
                  className="flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left hover:bg-surface-muted cursor-pointer"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{r.name}</p>
                      {r.address && (
                        <p className="truncate text-xs text-ink-muted">{r.address}</p>
                      )}
                    </div>
                  </div>
                  {r.fromCache && (
                    <Badge variant="seagreen" className="shrink-0 text-[10px]">
                      {t('itinerary.addModal.cachedBadge')}
                    </Badge>
                  )}
                </button>
              ))}
              {!searching && query.trim().length >= 2 && results.length === 0 && (
                <p className="p-4 text-center text-xs text-ink-muted">
                  {t('itinerary.addModal.noResults')}
                </p>
              )}
            </div>
          </TabsContent>

          {/* Aba 2: Colar link do Google Maps */}
          <TabsContent value="link" className="mt-4">
            <form onSubmit={(e) => void handleParseGoogleLink(e)} className="space-y-3">
              <Input
                type="url"
                required
                value={gmapsUrl}
                onChange={(e) => setGmapsUrl(e.target.value)}
                placeholder={t('itinerary.addModal.linkPlaceholder')}
                data-testid="gmaps-link-input"
              />
              {linkError && (
                <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">
                  {linkError}
                </p>
              )}
              <Button type="submit" disabled={parsingLink} data-testid="gmaps-link-submit">
                <Link2 className="h-4 w-4" />
                {t('itinerary.addModal.parseLink')}
              </Button>
            </form>
          </TabsContent>

          {/* Aba 3: Item livre */}
          <TabsContent value="free" className="mt-4">
            <form onSubmit={(e) => void handleAddFreeItem(e)} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('itinerary.addModal.freeTitle')}
                </label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('itinerary.addModal.titlePlaceholder')}
                  data-testid="free-item-title-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('itinerary.addModal.startTime')}
                  </label>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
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
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('itinerary.addModal.notes')}
                </label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={saving} data-testid="free-item-submit">
                  {t('common.add')}
                </Button>
              </div>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
