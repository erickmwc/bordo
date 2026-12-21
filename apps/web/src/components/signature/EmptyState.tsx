import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type IllustrationKind = 'notebook' | 'compass' | 'luggage' | 'tickets';

function EditorialIllustration({ kind }: { kind: IllustrationKind }) {
  return (
    <svg
      viewBox="0 0 160 120"
      className="h-28 w-36 text-ink"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="16"
        y="16"
        width="128"
        height="88"
        rx="16"
        fill="var(--color-surface-muted)"
        stroke="var(--color-line-strong)"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      {kind === 'notebook' && (
        <>
          <rect
            x="48"
            y="28"
            width="64"
            height="64"
            rx="8"
            fill="var(--color-surface)"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path d="M62 46H98M62 58H92M62 70H84" stroke="var(--color-line-strong)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="106" cy="36" r="10" fill="var(--color-terracotta)" />
          <path d="M106 31V41M101 36H111" stroke="#FFFDF8" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {kind === 'compass' && (
        <>
          <circle cx="80" cy="60" r="28" fill="var(--color-surface)" stroke="currentColor" strokeWidth="2" />
          <path d="M80 40L88 60L80 80L72 60L80 40Z" fill="var(--color-terracotta)" />
          <circle cx="80" cy="60" r="4" fill="var(--color-surface)" />
          <circle cx="114" cy="36" r="6" fill="var(--color-seagreen)" />
        </>
      )}
      {kind === 'tickets' && (
        <>
          <rect x="34" y="40" width="92" height="40" rx="8" fill="var(--color-surface)" stroke="currentColor" strokeWidth="2" />
          <line x1="94" y1="40" x2="94" y2="80" stroke="var(--color-line-strong)" strokeWidth="2" strokeDasharray="3 3" />
          <path d="M46 54H82M46 66H70" stroke="var(--color-terracotta)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="110" cy="60" r="6" fill="var(--color-seagreen)" />
        </>
      )}
      {kind === 'luggage' && (
        <>
          <rect x="52" y="42" width="56" height="44" rx="8" fill="var(--color-surface)" stroke="currentColor" strokeWidth="2" />
          <path d="M68 42V34C68 31.8 69.8 30 72 30H88C90.2 30 92 31.8 92 34V42" stroke="currentColor" strokeWidth="2" />
          <circle cx="72" cy="64" r="6" fill="var(--color-amber)" />
          <rect x="86" y="58" width="12" height="12" rx="3" fill="var(--color-seagreen)" />
        </>
      )}
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  illustration = 'notebook',
  action,
  className,
}: {
  title: string;
  description: string;
  illustration?: IllustrationKind;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-surface/70 px-6 py-10 text-center',
        className,
      )}
    >
      <EditorialIllustration kind={illustration} />
      <h3 className="mt-3 font-serif text-xl font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-ink-muted">{description}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
