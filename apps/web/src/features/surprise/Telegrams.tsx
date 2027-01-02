import { ExternalLink, Scissors } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatShortDate } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { request, type PassengerTelegram, type TelegramContent, type TelegramKind } from './api';
import { SecretPhoto } from './SecretPhoto';
import { refreshSurprise } from './surpriseStore';
import { useAction } from './useAction';
import { clock, InkStamp, Section, tiltOf } from './visuals';

export function TelegramBody({ kind, content }: { kind: TelegramKind; content: TelegramContent }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      {kind === 'weather' && content.min !== null && content.max !== null && (
        <p className="font-serif text-3xl font-semibold tabular-nums text-ink">
          {content.min}°{' '}
          <span className="text-base font-normal text-ink-muted">{t('surprise.telegrams.to')}</span>{' '}
          {content.max}°
        </p>
      )}
      {kind === 'time' && content.time && (
        <p className="text-ink">{t('surprise.telegrams.leaveAt', { time: clock(content.time) })}</p>
      )}
      {content.text && <p className="whitespace-pre-line text-ink">{content.text}</p>}
      {content.photoId && (
        <SecretPhoto
          id={content.photoId}
          alt={t('surprise.telegrams.photoAlt')}
          className="max-h-80 w-full rounded-xl object-cover"
        />
      )}
      {content.link && (
        <Button asChild variant="secondary" size="sm">
          <a href={content.link} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="h-3.5 w-3.5" />
            {t('surprise.telegrams.openLink')}
          </a>
        </Button>
      )}
    </div>
  );
}

/** Tira picotada: arraste até o fim para rasgar. Pelo teclado ou com um toque, o botão ao lado abre. */
function TearStrip({ onTorn }: { onTorn: () => void }) {
  const { t } = useTranslation();
  const strip = useRef<HTMLDivElement>(null);
  const [pulled, setPulled] = useState(0);
  const start = useRef<number | null>(null);

  const move = (clientX: number) => {
    if (start.current === null || !strip.current) return;
    const next = Math.max(
      0,
      Math.min(1, (clientX - start.current) / (strip.current.clientWidth * 0.75)),
    );
    setPulled(next);
    if (next === 1) {
      start.current = null;
      onTorn();
    }
  };
  const release = () => {
    if (start.current !== null) setPulled(0);
    start.current = null;
  };
  return (
    <div
      ref={strip}
      data-testid="tear-strip"
      onPointerDown={(e) => {
        start.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => move(e.clientX)}
      onPointerUp={release}
      onPointerCancel={release}
      className="relative h-12 cursor-grab touch-pan-y select-none overflow-hidden rounded-lg border-2 border-dashed border-terracotta/60 bg-terracotta/10 active:cursor-grabbing"
    >
      <div
        className="absolute inset-y-0 left-0 bg-terracotta/25"
        style={{ width: `${pulled * 100}%` }}
      />
      <div className="absolute inset-0 flex items-center justify-center text-sm font-medium text-terracotta-ink">
        {t('surprise.telegrams.tear')}
      </div>
      <Scissors
        className="absolute top-1/2 h-5 w-5 -translate-y-1/2 text-terracotta-ink"
        style={{ left: `calc(0.75rem + ${pulled * 85}%)` }}
        aria-hidden="true"
      />
    </div>
  );
}

function opensLabel(
  t: ReturnType<typeof useTranslation>['t'],
  telegram: PassengerTelegram,
): string {
  const time = clock(telegram.opensAt);
  if (telegram.daysToOpen === 0) return t('surprise.telegrams.opensToday', { time });
  if (telegram.daysToOpen === 1) return t('surprise.telegrams.opensTomorrow', { time });
  return t('surprise.telegrams.opensIn', {
    ...{ count: telegram.daysToOpen, date: formatShortDate(telegram.opensOn), time },
  });
}

export function Telegrams({
  telegrams,
  mirror,
}: {
  telegrams: PassengerTelegram[];
  mirror: boolean;
}) {
  const { t } = useTranslation();
  const { busy, run } = useAction();
  const open = (id: string) =>
    void run(async () => {
      await request('POST', `/telegramas/${id}/abrir`, {});
      await refreshSurprise();
    });
  return (
    <Section
      title={t('surprise.telegrams.title')}
      hint={t('surprise.telegrams.hint')}
      testId="surprise-telegrams"
    >
      <ul className="space-y-3">
        {telegrams.map((telegram) => (
          <li
            key={telegram.id}
            data-testid={`telegram-${telegram.opened ? 'opened' : telegram.ready ? 'ready' : 'sealed'}`}
            className={cn(
              'rounded-xl border border-amber/40 bg-amber-soft p-4',
              telegram.opened && 'surprise-rises',
            )}
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {t(`surprise.telegrams.kinds.${telegram.kind}`)}
              </span>
              {!telegram.opened && !telegram.ready && (
                <InkStamp tilt={tiltOf(telegram.id, 6)}>{t('surprise.telegrams.sealed')}</InkStamp>
              )}
            </div>
            {telegram.content ? (
              <TelegramBody kind={telegram.kind} content={telegram.content} />
            ) : telegram.ready ? (
              mirror ? (
                <p className="text-sm text-ink">{t('surprise.telegrams.arrived')}</p>
              ) : (
                <div className="space-y-2">
                  <TearStrip onTorn={() => open(telegram.id)} />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => open(telegram.id)}
                    data-testid="telegram-open-btn"
                    className="min-h-10 text-sm text-ink-muted underline underline-offset-4 hover:text-ink cursor-pointer"
                  >
                    {t('surprise.telegrams.openWithoutTearing')}
                  </button>
                </div>
              )
            ) : (
              <p className="text-sm text-ink">{opensLabel(t, telegram)}</p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
