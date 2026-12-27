import {
  BedDouble,
  Camera,
  Coffee,
  Landmark,
  MapPin,
  Sparkles,
  Trees,
  Utensils,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Place, PlaceCategory } from '@bordo/core';
import { photoSrc } from '@/config/services';
import { db } from '@/db/database';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<PlaceCategory, typeof Camera> = {
  attraction: Camera,
  museum: Landmark,
  monument: Landmark,
  park: Trees,
  viewpoint: Sparkles,
  church: Landmark,
  memorial: Landmark,
  restaurant: Utensils,
  cafe: Coffee,
  lodging: BedDouble,
  transport: MapPin,
  shopping: MapPin,
  other: MapPin,
};

/**
 * Resolve uma foto de lugar com suporte a:
 * - URLs externas (ex.: Wikimedia Commons vindas de Descobrir/Wikipedia)
 * - Blobs locais 100% offline armazenados em `db.file_blobs` no formato `blob:<blobId>`
 */
export function useResolvedPlacePhotoUrl(photoUrl: string | null | undefined): string | null {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() =>
    photoUrl && !photoUrl.startsWith('blob:') ? photoSrc(photoUrl) : null,
  );

  useEffect(() => {
    if (!photoUrl) {
      setResolvedUrl(null);
      return;
    }

    if (!photoUrl.startsWith('blob:')) {
      setResolvedUrl(photoSrc(photoUrl));
      return;
    }

    const blobId = photoUrl.slice('blob:'.length);
    let objectUrl: string | null = null;
    let active = true;

    void (async () => {
      const entry = await db.file_blobs.get(blobId);
      if (!active) return;
      if (entry) {
        objectUrl = URL.createObjectURL(entry.data);
        setResolvedUrl(objectUrl);
      } else {
        setResolvedUrl(null);
      }
    })();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoUrl]);

  return resolvedUrl;
}

export function PlacePhoto({
  place,
  alt,
  className,
  iconClassName,
  fallbackLabel,
}: {
  place: Pick<Place, 'name' | 'photoUrl' | 'category' | 'city'> | null | undefined;
  alt?: string;
  className?: string;
  iconClassName?: string;
  fallbackLabel?: string;
}) {
  const resolvedUrl = useResolvedPlacePhotoUrl(place?.photoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  const Icon = place?.category ? (CATEGORY_ICONS[place.category] ?? Camera) : Camera;

  if (resolvedUrl && !imgFailed) {
    return (
      <img
        src={resolvedUrl}
        alt={alt ?? place?.name ?? ''}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={cn('h-full w-full object-cover', className)}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-surface-muted via-paper to-terracotta/10 px-2 text-center text-ink-muted',
        className,
      )}
    >
      <Icon className={cn('h-5 w-5 text-terracotta/75', iconClassName)} />
      {fallbackLabel && (
        <span className="font-serif text-[11px] italic text-ink-muted line-clamp-1">
          {fallbackLabel}
        </span>
      )}
    </div>
  );
}
