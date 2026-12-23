import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Place } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { updateRecord } from '@/db/mutations';
import { readGoogleMapsLink, resolveGoogleMapsLink } from '@/geocoding/search';

/** Corrige um lugar que abre errado no Google Maps, a partir do link certo. */
export function PlaceLinkFix({ place }: { place: Place }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const mapsUrl = readGoogleMapsLink(text);

  const handleSave = async () => {
    if (!mapsUrl) return;
    const found = await resolveGoogleMapsLink(mapsUrl).catch(() => null);
    await updateRecord(
      'places',
      place.id,
      { mapsUrl, ...(found ? { lat: found.lat, lng: found.lng } : {}) },
      { recordUndo: true, undoLabel: 'fix_place_link' },
    );
    setText('');
    setMessage(t(found ? 'itinerary.placeLink.saved' : 'itinerary.placeLink.savedLinkOnly'));
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="place-link-toggle"
        className="min-h-8 text-xs text-ink-muted underline underline-offset-2 hover:text-ink cursor-pointer"
      >
        {t('itinerary.placeLink.toggle')}
      </button>
    );
  }

  return (
    <div className="space-y-2 border-t border-line pt-2">
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={t('itinerary.placeLink.label')}
        placeholder={t('itinerary.placeLink.label')}
        data-testid="place-link-input"
      />
      {text.trim() !== '' && !mapsUrl && (
        <p className="text-danger">{t('reservations.location.invalidMapsLink')}</p>
      )}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={!mapsUrl}
        onClick={() => void handleSave()}
        data-testid="place-link-save"
      >
        {t('itinerary.placeLink.save')}
      </Button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
