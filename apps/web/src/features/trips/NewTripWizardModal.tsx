import { useLiveQuery } from 'dexie-react-hooks';
import { MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { computeBboxWithMargin, orderKeysBetween } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { db, getCurrentActorId } from '@/db/database';
import { createRecord } from '@/db/mutations';
import { searchPlaces, type GeocodingResult } from '@/geocoding/search';

interface DraftCity {
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
  arrivalDate: string;
  departureDate: string;
}

const CURRENCIES = ['BRL', 'EUR', 'USD', 'GBP', 'CHF', 'HUF', 'PLN', 'CZK', 'RSD', 'BAM'];

export function NewTripWizardModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (tripId: string) => void;
}) {
  const { t } = useTranslation();
  const profile = useLiveQuery(() => db.users.get('local-primary-profile'));

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('2027-04-17');
  const [endDate, setEndDate] = useState('2027-04-24');
  const [baseCurrency, setBaseCurrency] = useState('BRL');
  const [travelers, setTravelers] = useState('Você');

  const [cities, setCities] = useState<DraftCity[]>([]);
  const [cityQuery, setCityQuery] = useState('');
  const [citySuggestions, setCitySuggestions] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (profile?.homeCurrency) {
      setBaseCurrency(profile.homeCurrency);
    }
  }, [profile?.homeCurrency]);

  useEffect(() => {
    if (cityQuery.trim().length < 2) {
      setCitySuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      setSearching(true);
      void searchPlaces(cityQuery, { limit: 5 })
        .then(setCitySuggestions)
        .finally(() => setSearching(false));
    }, 400);
    return () => clearTimeout(timer);
  }, [cityQuery]);

  const addCity = (city: DraftCity) => {
    setCities((prev) => [...prev, city]);
    setCityQuery('');
    setCitySuggestions([]);
  };

  const handleAddManualCity = () => {
    const trimmed = cityQuery.trim();
    if (!trimmed) return;
    addCity({
      name: trimmed,
      countryCode: 'XX',
      lat: 48.2082,
      lng: 16.3738,
      arrivalDate: cities.length === 0 ? startDate : cities[cities.length - 1]!.departureDate,
      departureDate: endDate,
    });
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      const actorId = await getCurrentActorId();
      const trip = await createRecord('trips', {
        title: title.trim(),
        coverImage: null,
        startDate,
        endDate: endDate >= startDate ? endDate : startDate,
        baseCurrency,
        colorSeed: Math.floor(Math.random() * 10),
        ownerId: actorId,
        isDemo: false,
      });

      const orderKeys = cities.length > 0 ? orderKeysBetween(null, null, cities.length) : [];
      for (let i = 0; i < cities.length; i++) {
        const c = cities[i]!;
        await createRecord('destinations', {
          tripId: trip.id,
          name: c.name,
          countryCode: c.countryCode.slice(0, 2).toUpperCase() || 'XX',
          lat: c.lat,
          lng: c.lng,
          bbox: computeBboxWithMargin([{ lat: c.lat, lng: c.lng }], 3),
          arrivalDate: c.arrivalDate || startDate,
          departureDate: c.departureDate || endDate,
          orderKey: orderKeys[i]!,
        });
      }

      const memberNames = travelers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (let i = 0; i < memberNames.length; i++) {
        await createRecord('trip_members', {
          tripId: trip.id,
          userId: i === 0 ? actorId : null,
          invitedEmail: null,
          displayName: memberNames[i]!,
          role: i === 0 ? 'owner' : 'editor',
          status: 'accepted',
        });
      }

      // Resetar estado e abrir a nova viagem
      setTitle('');
      setCities([]);
      setStep(1);
      onOpenChange(false);
      onCreated(trip.id);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('trips.wizard.title')}
        description={`${step}/3 — ${t(`trips.wizard.step${step}`)}`}
      >
        {/* Indicador de passos */}
        <div className="mb-5 flex gap-1.5">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                s <= step ? 'bg-terracotta' : 'bg-surface-muted'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('trips.wizard.tripTitleLabel')}
              </label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('trips.wizard.tripTitlePlaceholder')}
                autoFocus
                data-testid="wizard-title-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('trips.wizard.startDate')}
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  data-testid="wizard-start-date"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('trips.wizard.endDate')}
                </label>
                <Input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  data-testid="wizard-end-date"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                disabled={!title.trim()}
                onClick={() => setStep(2)}
                data-testid="wizard-next-1"
              >
                {t('common.next')}
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('trips.wizard.addCityLabel')}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-ink-muted" />
                  <Input
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder={t('trips.wizard.addCityPlaceholder')}
                    className="pl-9"
                    data-testid="wizard-city-search"
                  />
                </div>
                <Button type="button" variant="secondary" onClick={handleAddManualCity}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              {searching && (
                <p className="mt-2 text-xs text-ink-muted">{t('itinerary.addModal.searching')}</p>
              )}

              {citySuggestions.length > 0 && (
                <ul className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-line bg-surface-elevated divide-y divide-line">
                  {citySuggestions.map((s, idx) => (
                    <li key={`${s.name}-${idx}`}>
                      <button
                        type="button"
                        onClick={() =>
                          addCity({
                            name: s.city || s.name,
                            countryCode: s.countryCode || 'XX',
                            lat: s.lat,
                            lng: s.lng,
                            arrivalDate:
                              cities.length === 0
                                ? startDate
                                : cities[cities.length - 1]!.departureDate,
                            departureDate: endDate,
                          })
                        }
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-surface-muted cursor-pointer"
                      >
                        <MapPin className="h-4 w-4 shrink-0 text-terracotta" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{s.name}</p>
                          {s.address && (
                            <p className="truncate text-xs text-ink-muted">{s.address}</p>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {cities.length > 0 && (
              <div className="space-y-2">
                {cities.map((c, idx) => (
                  <div
                    key={`${c.name}-${idx}`}
                    className="rounded-xl border border-line bg-surface-muted/50 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-ink">{c.name}</span>
                      <button
                        type="button"
                        onClick={() => setCities((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-ink-muted hover:text-danger cursor-pointer"
                        aria-label={t('common.delete')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="date"
                        value={c.arrivalDate}
                        onChange={(e) =>
                          setCities((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, arrivalDate: e.target.value } : item,
                            ),
                          )
                        }
                      />
                      <Input
                        type="date"
                        value={c.departureDate}
                        onChange={(e) =>
                          setCities((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, departureDate: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-between pt-2">
              <Button variant="secondary" onClick={() => setStep(1)}>
                {t('common.back')}
              </Button>
              <Button onClick={() => setStep(3)} data-testid="wizard-next-2">
                {t('common.next')}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('trips.wizard.travelersLabel')}
              </label>
              <Input
                value={travelers}
                onChange={(e) => setTravelers(e.target.value)}
                placeholder={t('trips.wizard.travelersPlaceholder')}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('trips.wizard.baseCurrency')}
              </label>
              <Select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex justify-between pt-2">
              <Button variant="secondary" onClick={() => setStep(2)}>
                {t('common.back')}
              </Button>
              <Button
                onClick={() => void handleCreate()}
                disabled={creating}
                data-testid="wizard-create-btn"
              >
                {t('trips.wizard.create')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
