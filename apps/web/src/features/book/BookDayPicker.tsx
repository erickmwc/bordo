import { ChevronDown, ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatShortDate,
  photosOfBookDay,
  type BookDay,
  type BookSettings,
  type TripPhoto,
} from '@bordo/core';
import { db } from '@/db/database';
import { cn } from '@/lib/utils';

function toggled(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function PhotoChoice({
  photo,
  included,
  isCover,
  onToggle,
  onSetCover,
}: {
  photo: TripPhoto;
  included: boolean;
  isCover: boolean;
  onToggle: () => void;
  onSetCover: () => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    void db.file_blobs.get(photo.blobId).then((entry) => {
      if (!active || !entry) return;
      created = URL.createObjectURL(entry.data);
      setUrl(created);
    });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [photo.blobId]);

  const name = photo.caption || photo.fileName;
  return (
    <div className="space-y-1">
      <button
        type="button"
        aria-pressed={included}
        aria-label={t(included ? 'book.days.photoIn' : 'book.days.photoOut', { name })}
        onClick={onToggle}
        data-testid={`book-photo-${photo.id}`}
        className={cn(
          'flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl border-2 bg-surface-muted cursor-pointer',
          included ? 'border-seagreen' : 'border-line opacity-40 grayscale',
        )}
      >
        {url ? (
          <img
            src={url}
            alt=""
            loading="lazy"
            onError={() => setUrl(null)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex max-w-full flex-col items-center gap-1 p-2 text-ink-muted">
            <ImageIcon className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate text-[11px]">{photo.fileName}</span>
          </span>
        )}
      </button>
      <button
        type="button"
        disabled={!included || isCover}
        onClick={onSetCover}
        className={cn(
          'min-h-9 w-full rounded-lg text-xs font-medium',
          isCover
            ? 'bg-terracotta/15 text-terracotta'
            : 'text-ink-muted hover:bg-surface-muted cursor-pointer disabled:invisible',
        )}
      >
        {t(isCover ? 'book.days.cover' : 'book.days.setCover')}
      </button>
    </div>
  );
}

function DayRow({
  day,
  photosById,
  settings,
  coverPhotoId,
  onChange,
}: {
  day: BookDay;
  photosById: Map<string, TripPhoto>;
  settings: BookSettings;
  coverPhotoId: string | null;
  onChange: (changes: Partial<BookSettings>) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const included = !settings.excludedDates.includes(day.date);
  const photos = photosOfBookDay(day);
  const kept = photos.filter((p) => !settings.excludedPhotoIds.includes(p.id)).length;
  const hasNote = Boolean(day.title || day.note);
  const name = [
    day.dayNumber ? t('book.page.dayNumber', { number: day.dayNumber }) : null,
    formatShortDate(day.date),
    day.destination?.name,
  ]
    .filter(Boolean)
    .join(' · ');
  const summary = [
    day.steps.length > 0 && t('book.days.steps', { count: day.steps.length }),
    day.stops.length > 0 && t('book.days.stops', { count: day.stops.length }),
    photos.length > 0 &&
      (kept === photos.length
        ? t('book.days.photos', { count: kept })
        : t('book.days.photosPartial', { kept, total: photos.length })),
    hasNote && t('book.days.note'),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li data-testid={`book-day-${day.date}`}>
      <div className="flex items-center gap-1">
        <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
          <input
            type="checkbox"
            checked={included}
            aria-label={t('book.days.include', { day: name })}
            onChange={() => onChange({ excludedDates: toggled(settings.excludedDates, day.date) })}
            className="h-5 w-5 shrink-0 accent-terracotta"
          />
          <span className={cn('min-w-0', !included && 'opacity-50')}>
            <span className="block text-sm font-semibold text-ink">{name}</span>
            <span className="block text-xs text-ink-muted">{summary}</span>
          </span>
        </label>
        {included && (photos.length > 0 || hasNote) && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t('book.days.open', { day: name })}
            onClick={() => setOpen((v) => !v)}
            data-testid={`book-day-open-${day.date}`}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <ChevronDown className={cn('h-5 w-5 transition-transform', open && 'rotate-180')} />
          </button>
        )}
      </div>

      {included && open && (
        <div className="space-y-4 pb-4 pl-8">
          {hasNote && (
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={!settings.hiddenNoteDates.includes(day.date)}
                onChange={() =>
                  onChange({ hiddenNoteDates: toggled(settings.hiddenNoteDates, day.date) })
                }
                data-testid={`book-day-note-${day.date}`}
                className="mt-0.5 h-5 w-5 shrink-0 accent-terracotta"
              />
              <span className="min-w-0 text-sm text-ink">
                {t('book.days.includeNote')}
                <span className="mt-0.5 line-clamp-3 block text-xs text-ink-muted">
                  {[day.title, day.note].filter(Boolean).join(' — ')}
                </span>
              </span>
            </label>
          )}
          {photos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">{t('book.days.photosHint')}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map(({ id }) => (
                  <PhotoChoice
                    key={id}
                    photo={photosById.get(id)!}
                    included={!settings.excludedPhotoIds.includes(id)}
                    isCover={id === coverPhotoId}
                    onToggle={() =>
                      onChange({ excludedPhotoIds: toggled(settings.excludedPhotoIds, id) })
                    }
                    onSetCover={() => onChange({ coverPhotoId: id })}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function BookDayPicker({
  days,
  photosById,
  settings,
  coverPhotoId,
  onChange,
}: {
  days: BookDay[];
  photosById: Map<string, TripPhoto>;
  settings: BookSettings;
  coverPhotoId: string | null;
  onChange: (changes: Partial<BookSettings>) => void;
}) {
  return (
    <ul className="divide-y divide-line">
      {days.map((day) => (
        <DayRow
          key={day.date}
          day={day}
          photosById={photosById}
          settings={settings}
          coverPhotoId={coverPhotoId}
          onChange={onChange}
        />
      ))}
    </ul>
  );
}
