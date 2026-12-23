import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newId } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { db, getCurrentActorId } from '@/db/database';
import { protectLocalData } from '@/db/maintenance';
import { commitOperations, type Operation } from '@/db/mutations';
import { CityListEditor } from './CityListEditor';
import {
  buildCityOperations,
  isTripDraftValid,
  TRIP_CURRENCIES,
  validateTripDates,
  type DraftCity,
} from './tripDraft';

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
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [baseCurrency, setBaseCurrency] = useState('BRL');
  const [travelers, setTravelers] = useState(() => t('common.you'));

  const [cities, setCities] = useState<DraftCity[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (profile?.homeCurrency) {
      setBaseCurrency(profile.homeCurrency);
    }
  }, [profile?.homeCurrency]);

  const datesError = validateTripDates(startDate, endDate);
  const draft = { title, startDate, endDate, baseCurrency, cities };

  const handleCreate = async () => {
    if (!isTripDraftValid(draft)) return;
    setCreating(true);
    try {
      const actorId = await getCurrentActorId();
      const tripId = newId();
      const memberNames = travelers
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
      await commitOperations(
        [
          {
            kind: 'create',
            table: 'trips',
            data: {
              id: tripId,
              title: title.trim(),
              coverImage: null,
              startDate,
              endDate,
              baseCurrency,
              colorSeed: Math.floor(Math.random() * 10),
              ownerId: actorId,
              isDemo: false,
            },
          },
          ...buildCityOperations(tripId, [], cities),
          ...memberNames.map(
            (displayName, i): Operation => ({
              kind: 'create',
              table: 'trip_members',
              data: {
                tripId,
                userId: i === 0 ? actorId : null,
                invitedEmail: null,
                displayName,
                role: i === 0 ? 'owner' : 'editor',
                status: 'accepted',
              },
            }),
          ),
        ],
        { recordUndo: false },
      );
      void protectLocalData();

      // Resetar estado e abrir a nova viagem
      setTitle('');
      setStartDate('');
      setEndDate('');
      setCities([]);
      setStep(1);
      onOpenChange(false);
      onCreated(tripId);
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
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartDate(next);
                    if (next && (!endDate || endDate < next)) setEndDate(next);
                  }}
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

            {datesError === 'endBeforeStart' && (
              <p className="text-xs text-danger">{t(`trips.wizard.errors.${datesError}`)}</p>
            )}

            <div className="flex justify-end pt-2">
              <Button
                disabled={!title.trim() || datesError !== null}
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
            <CityListEditor
              cities={cities}
              startDate={startDate}
              endDate={endDate}
              onChange={setCities}
            />

            <div className="flex justify-between pt-2">
              <Button variant="secondary" onClick={() => setStep(1)}>
                {t('common.back')}
              </Button>
              <Button
                onClick={() => setStep(3)}
                disabled={!isTripDraftValid(draft)}
                data-testid="wizard-next-2">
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
                {TRIP_CURRENCIES.map((code) => (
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
