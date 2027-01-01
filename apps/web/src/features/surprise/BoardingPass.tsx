import { CalendarPlus } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate, formatWeekdayShort } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { saveFileForUser } from '@/storage/saveFile';
import { cn } from '@/lib/utils';
import type { PassengerView } from './api';
import { buildCalendarFile } from './calendarFile';
import { clock, flightOf, InkStamp, PLANE_PATH, reducedMotion, tiltOf } from './visuals';

const ROUTE = 'M12,52 Q100,-8 188,52';

/** Sem data, o avião espera em círculo; com data, anda pela rota conforme a ida se aproxima. */
function RouteLine({ progress, waiting }: { progress: number; waiting: boolean }) {
  const { t } = useTranslation();
  const line = useRef<SVGPathElement>(null);
  const plane = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const path = line.current;
    const icon = plane.current;
    if (waiting || !path || !icon) return;
    const length = path.getTotalLength();
    const place = (p: number) => {
      const at = Math.min(0.985, Math.max(0.015, p)) * length;
      const a = path.getPointAtLength(at);
      const b = path.getPointAtLength(at + 1);
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      icon.setAttribute('transform', `translate(${a.x},${a.y}) rotate(${angle})`);
    };
    if (reducedMotion()) return place(progress);
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 1400);
      place(progress * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [progress, waiting]);

  return (
    <svg viewBox="0 0 200 64" className="w-full min-w-0 flex-1 overflow-visible" aria-hidden="true">
      <path
        ref={line}
        d={ROUTE}
        fill="none"
        stroke="var(--color-ink-muted)"
        strokeWidth="2.6"
        strokeDasharray="0.1 7"
        strokeLinecap="round"
      />
      <circle cx="12" cy="52" r="3" fill="var(--color-terracotta)" />
      <circle
        cx="188"
        cy="52"
        r="3"
        fill="var(--color-surface)"
        stroke="var(--color-terracotta)"
        strokeWidth="2"
      />
      {waiting ? (
        <g className="surprise-holding" style={{ transformOrigin: '100px 22px' }}>
          <path d={PLANE_PATH} transform="translate(100,22) scale(1.4)" fill="var(--color-ink)" />
          <text
            x="100"
            y="52"
            textAnchor="middle"
            fontSize="9"
            letterSpacing="1.5"
            fill="var(--color-ink-muted)"
          >
            {t('surprise.pass.holding')}
          </text>
        </g>
      ) : (
        <g ref={plane}>
          <path d={PLANE_PATH} transform="scale(1.4)" fill="var(--color-ink)" />
        </g>
      )}
    </svg>
  );
}

function Airport({
  code,
  city,
  align,
}: {
  code: ReactNode;
  city: ReactNode;
  align: 'left' | 'right';
}) {
  return (
    <div className={cn('w-24 shrink-0 sm:w-28', align === 'right' && 'text-right')}>
      <div className="font-serif text-4xl font-bold leading-none text-ink sm:text-5xl">{code}</div>
      <div className="mt-1.5 truncate text-xs text-ink-muted">{city}</div>
    </div>
  );
}

function Detail({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}

function Barcode({ seed }: { seed: string }) {
  let x = 0;
  const bars = Array.from({ length: 42 }, (_, i) => {
    const width = 1 + Math.round(Math.abs(tiltOf(`${seed}${i}`, 2)));
    const bar = <rect key={i} x={x} width={width} height="34" fill="currentColor" />;
    x += width + 1.6;
    return bar;
  });
  return (
    <svg
      viewBox={`0 0 ${x} 34`}
      preserveAspectRatio="none"
      className="h-9 w-40 text-ink"
      aria-hidden="true"
    >
      {bars}
    </svg>
  );
}

const longDate = (date: string) => `${formatWeekdayShort(date)}, ${formatShortDate(date)}`;

export function BoardingPass({ view, mirror = false }: { view: PassengerView; mirror?: boolean }) {
  const { t } = useTranslation();
  const { dates, reveal, datesStamp } = view;
  const flight = flightOf(view.number);

  const addToCalendar = () => {
    if (!dates) return;
    const file = buildCalendarFile({
      uid: `destino-lacrado-${datesStamp?.key ?? flight}`,
      ...dates,
      title: t('surprise.calendar.title', { flight }),
      description: t('surprise.calendar.description', { name: view.host }),
    });
    void saveFileForUser(`destino-lacrado-${flight}.ics`, file);
  };

  return (
    <div className="space-y-4">
      <article
        data-testid="boarding-pass"
        className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-paper-md)]"
      >
        <header className="flex items-center justify-between bg-terracotta px-5 py-2.5 text-sm font-semibold text-terracotta-fg">
          <span>{t('surprise.pass.title')}</span>
          <span className="tabular-nums tracking-wider">{flight}</span>
        </header>

        <div className="relative px-5 pb-6 pt-6">
          <div className="flex items-start gap-2 sm:gap-4">
            <Airport code={view.home.code} city={view.home.city} align="left" />
            <RouteLine progress={reveal ? 1 : view.progress} waiting={!dates && !reveal} />
            <Airport
              align="right"
              code={
                reveal ? (
                  reveal.code
                ) : (
                  <span
                    className="surprise-redacted w-[1.9em]"
                    role="img"
                    aria-label={t('surprise.pass.hidden')}
                  />
                )
              }
              city={reveal ? reveal.destination : t('surprise.pass.confidential')}
            />
          </div>

          {/* Sem a hora de sair, sobra embaixo o lugar do carimbo */}
          <dl
            className={cn(
              'mt-6 grid grid-cols-2 gap-x-4 gap-y-4',
              dates && !view.boarding && 'pb-14',
            )}
          >
            <Detail label={t('surprise.pass.passenger')}>{view.passenger}</Detail>
            <Detail label={t('surprise.pass.seat')}>
              {t('surprise.pass.nextTo', { name: view.host })}
            </Detail>
            <Detail label={t('surprise.pass.departure')}>
              {dates ? longDate(dates.start) : t('surprise.pass.toBeSet')}
            </Detail>
            <Detail label={t('surprise.pass.return')}>{dates ? longDate(dates.end) : '—'}</Detail>
            {view.boarding && (
              <Detail label={t('surprise.pass.leaveHome')} wide>
                <span
                  className="font-serif text-2xl text-terracotta-ink"
                  data-testid="pass-boarding"
                >
                  {clock(view.boarding)}
                </span>
              </Detail>
            )}
          </dl>

          {(reveal ?? dates) && (
            <InkStamp
              key={datesStamp?.key}
              tilt={-8}
              ink={reveal ? 'seagreen' : 'terracotta'}
              className={cn(
                'absolute bottom-5 right-5 bg-surface/70',
                datesStamp?.fresh && !mirror && 'surprise-stamp-falls',
              )}
              sub={reveal || !dates ? undefined : formatShortDate(dates.start)}
            >
              {t(
                `surprise.pass.stamp.${reveal ? 'revealed' : datesStamp?.changed ? 'changed' : 'set'}`,
              )}
            </InkStamp>
          )}
        </div>

        <div className="surprise-ticket-notch relative border-t border-dashed border-line-strong">
          <div className="flex items-center justify-between gap-4 px-6 py-4">
            <Barcode seed={flight + view.passenger} />
            <p className="text-right text-xs text-ink-muted">
              {t('surprise.pass.edition', { number: view.number })}
            </p>
          </div>
        </div>
      </article>

      {!reveal && <Countdown days={view.daysToGo} />}
      {dates && !mirror && view.phase !== 'return' && (
        <Button variant="secondary" className="w-full" onClick={addToCalendar}>
          <CalendarPlus className="h-4 w-4" />
          {t('surprise.calendar.add')}
        </Button>
      )}
    </div>
  );
}

function Countdown({ days }: { days: number | null }) {
  const { t } = useTranslation();
  if (days === null) {
    return <p className="text-center text-sm text-ink-muted">{t('surprise.countdown.waiting')}</p>;
  }
  if (days <= 0) {
    return (
      <p className="text-center font-serif text-2xl font-semibold text-ink">
        {t('surprise.countdown.today')}
      </p>
    );
  }
  return (
    <p className="text-center text-sm text-ink-muted" data-testid="surprise-countdown">
      <span className="mr-2 font-serif text-5xl font-bold tabular-nums text-ink">{days}</span>
      {t('surprise.countdown.days', { count: days })}
    </p>
  );
}
