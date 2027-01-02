import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@bordo/core';
import { cn } from '@/lib/utils';
import type { StampData } from './api';

export const flightOf = (number: number) => `DL-${String(number).padStart(3, '0')}`;
export const clock = (time: string) => time.replace(':', 'h');
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, reducedMotion() ? 0 : ms));

/** Inclinação sempre igual para o mesmo texto: papel solto na mesa, sem pular a cada abertura. */
export function tiltOf(text: string, max: number): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((((h >>> 0) % 1000) / 1000) * 2 - 1) * max;
}

/** O avião do bilhete, apontado para a direita e centrado na origem. */
export const PLANE_PATH =
  'M10,0 C10,-1 9,-1.5 7,-1.5 L2,-1.5 L-3,-8 L-5.5,-8 L-2,-1.5 L-7,-1.5 L-9,-4 L-10.5,-4 L-9.2,0 L-10.5,4 L-9,4 L-7,1.5 L-2,1.5 L-5.5,8 L-3,8 L2,1.5 L7,1.5 C9,1.5 10,1 10,0 Z';

const INKS = {
  terracotta: 'text-terracotta-ink',
  seagreen: 'text-seagreen-ink',
  ink: 'text-ink-muted',
} as const;

/** Carimbo de tinta com uma palavra: "Data confirmada", "Lacrado", "Acertou". */
export function InkStamp({
  children,
  sub,
  ink = 'terracotta',
  tilt = -7,
  className,
}: {
  children: ReactNode;
  sub?: string;
  ink?: keyof typeof INKS;
  tilt?: number;
  className?: string;
}) {
  return (
    <span
      className={cn('surprise-stamp', INKS[ink], className)}
      style={{ '--tilt': `${tilt}deg` } as React.CSSProperties}
    >
      <span>{children}</span>
      {sub && <span className="text-[0.72em] tracking-wider">{sub}</span>}
    </span>
  );
}

/** Lacre de cera com as iniciais. */
export function WaxSeal({ text = 'DL', className }: { text?: string; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path
        d="M50 4c9-2 15 5 23 8s18 3 21 12-3 16-2 25 6 17 1 25-16 7-23 13-11 14-21 13-14-10-23-14S8 82 5 73s5-16 4-25S3 31 9 23s17-6 25-10S42 6 50 4Z"
        fill="#a8421f"
      />
      <circle cx="49" cy="50" r="30" fill="#8f3517" />
      <circle cx="49" cy="50" r="30" fill="none" stroke="#c9653f" strokeWidth="1.5" opacity=".7" />
      <text
        x="49"
        y="60"
        textAnchor="middle"
        fontFamily="var(--font-serif)"
        fontSize={text.length > 1 ? 26 : 32}
        fontWeight="700"
        fill="#e9a184"
      >
        {text}
      </text>
      <path
        d="M20 30c5-11 15-17 26-18"
        stroke="#e9a184"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        opacity=".45"
      />
    </svg>
  );
}

const SHAPES: Record<StampData['shape'], ReactNode> = {
  round: (
    <>
      <circle cx="100" cy="100" r="88" />
      <circle cx="100" cy="100" r="77" strokeWidth="2" />
    </>
  ),
  oval: (
    <>
      <ellipse cx="100" cy="100" rx="94" ry="66" />
      <ellipse cx="100" cy="100" rx="84" ry="56" strokeWidth="2" />
    </>
  ),
  rectangle: (
    <>
      <rect x="12" y="42" width="176" height="116" rx="10" />
      <rect x="21" y="51" width="158" height="98" rx="6" strokeWidth="2" />
    </>
  ),
  octagon: (
    <>
      <path d="M63 14h74l49 49v74l-49 49H63l-49-49V63Z" />
      <path d="M68 26h64l42 42v64l-42 42H68l-42-42V68Z" strokeWidth="2" />
    </>
  ),
};
const STAMP_COLORS: Record<StampData['color'], string> = {
  terracotta: 'var(--day-0)',
  seagreen: 'var(--day-1)',
  blue: 'var(--day-2)',
  plum: 'var(--day-4)',
  amber: 'var(--day-3)',
};

/** O carimbo que a viagem deixa no passaporte do casal. */
export function PassportStamp({ stamp, className }: { stamp: StampData; className?: string }) {
  const { t } = useTranslation();
  const name = stamp.destination.toUpperCase();
  const size = name.length > 20 ? 10 : name.length > 13 ? 12 : name.length > 9 ? 15 : 18;
  return (
    <svg
      viewBox="0 0 200 200"
      role="img"
      aria-label={t('surprise.passport.stampLabel', { place: stamp.destination })}
      className={cn('opacity-85', className)}
      style={{ color: STAMP_COLORS[stamp.color], transform: `rotate(${stamp.tilt}deg)` }}
    >
      <g fill="none" stroke="currentColor" strokeWidth="5">
        {SHAPES[stamp.shape]}
      </g>
      <g fill="currentColor" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700">
        <text x="100" y="98" fontSize="38" letterSpacing="3" fontFamily="var(--font-serif)">
          {stamp.code}
        </text>
        <text x="100" y="121" fontSize={size} letterSpacing="1">
          {name}
        </text>
        {stamp.date && (
          <text x="100" y="140" fontSize="12" letterSpacing="1.5">
            {formatShortDate(stamp.date)} {stamp.date.slice(0, 4)}
          </text>
        )}
      </g>
    </svg>
  );
}

/** Cartão de uma seção da viagem surpresa. */
export function Section({
  title,
  hint,
  action,
  children,
  className,
  testId,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      data-testid={testId}
      className={cn(
        'rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-paper-sm)] sm:p-6',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-xl font-semibold text-ink">{title}</h2>
          {hint && <p className="mt-1 text-sm text-ink-muted">{hint}</p>}
        </div>
        {action}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}
