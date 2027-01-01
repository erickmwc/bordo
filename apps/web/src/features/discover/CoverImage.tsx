import { useEffect, useState } from 'react';
import { photoSrc } from '@/config/services';
import { cn } from '@/lib/utils';

/** Cor fixa para cada nome: sem foto, os cartões ainda se distinguem uns dos outros. */
function tintOf(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) % 10;
  return `var(--day-${hash})`;
}

export function CoverImage({
  url,
  name,
  alt = '',
  eager = false,
  className,
}: {
  url: string | null | undefined;
  /** O que a capa representa; vira a capa quando não há foto ou ela não abre */
  name: string;
  /** Vazio quando o nome já está escrito ao lado */
  alt?: string;
  eager?: boolean;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => setFailedUrl(null), [url]);

  if (url && failedUrl !== url) {
    return (
      <img
        src={photoSrc(url)}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setFailedUrl(url)}
        className={cn('h-full w-full object-cover', className)}
      />
    );
  }

  const tint = tintOf(name);
  return (
    <div
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      className={cn('flex h-full w-full items-center justify-center overflow-hidden', className)}
      style={{
        background: `linear-gradient(150deg, color-mix(in oklab, ${tint} 34%, var(--color-surface)), color-mix(in oklab, ${tint} 62%, var(--color-surface)))`,
      }}
    >
      <span
        aria-hidden="true"
        className="select-none font-serif text-6xl font-semibold text-white/55"
      >
        {name.trim().charAt(0)}
      </span>
    </div>
  );
}
