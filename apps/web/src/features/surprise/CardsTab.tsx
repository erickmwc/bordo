import { Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmAction } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { request, type Cards, type CardText } from './api';
import { LoadState } from './LoadState';
import { refreshSurprise } from './surpriseStore';
import { useAction } from './useAction';
import { useLoad } from './useLoad';
import { InkStamp, Section, tiltOf } from './visuals';

export function useCardText() {
  const { t } = useTranslation();
  return (card: CardText) => card.text ?? t(`surprise.cards.presets.${card.preset}`);
}

/** Cartas coringa: ganhas com depósito em dia, usadas durante a viagem. */
export function CardsTab() {
  const { t } = useTranslation();
  const textOf = useCardText();
  const { data, error, reload, setData } = useLoad<Cards>('/cartas');
  const { busy, run } = useAction();
  const [draft, setDraft] = useState('');

  // Ver a carta nova apaga o aviso dela
  useEffect(() => {
    const fresh = data?.mine.filter((c) => c.fresh) ?? [];
    if (fresh.length === 0) return;
    void Promise.all(fresh.map((c) => request('POST', '/visto', { key: `card:${c.id}` })))
      .then(refreshSurprise)
      .catch(() => {});
  }, [data]);

  if (!data) return <LoadState error={error} onRetry={reload} />;
  const play = async (id: string, text: string) => {
    const accepted = await confirmAction({
      title: t('surprise.cards.useTitle'),
      description: t('surprise.cards.useText', { card: text, name: data.partner.name }),
      confirmLabel: t('surprise.cards.use'),
    });
    if (accepted)
      await run(async () => setData(await request<Cards>('POST', `/cartas/${id}/usar`, {})));
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Section
        title={t('surprise.cards.title')}
        hint={t(data.canUse ? 'surprise.cards.hintTrip' : 'surprise.cards.hint')}
      >
        {data.mine.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-ink-muted">
            {t('surprise.cards.empty')}
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {data.mine.map((card) => (
              <li
                key={card.id}
                data-testid="joker-card"
                className={cn(
                  'relative flex aspect-[5/7] flex-col justify-between rounded-xl border-4 border-surface bg-terracotta p-3 text-terracotta-fg shadow-[var(--shadow-paper-md)] ring-1 ring-line',
                  card.used && 'grayscale',
                  card.fresh && 'surprise-rises',
                )}
                style={{ transform: `rotate(${tiltOf(card.id, 2)}deg)` }}
              >
                <span className="text-sm font-semibold">{t('surprise.cards.joker')}</span>
                <span className="font-serif text-lg font-semibold leading-snug">
                  {textOf(card)}
                </span>
                {card.used ? (
                  <InkStamp
                    className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-white !text-[#1c2a30]"
                    tilt={-12}
                  >
                    {t('surprise.cards.used')}
                  </InkStamp>
                ) : data.canUse ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void play(card.id, textOf(card))}
                  >
                    {t('surprise.cards.use')}
                  </Button>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm text-ink-muted">
          {t('surprise.cards.partner', { name: data.partner.name, count: data.partner.total })}
        </p>
      </Section>

      <Section title={t('surprise.cards.deck')} hint={t('surprise.cards.deckHint')}>
        <ul className="divide-y divide-line">
          {data.deck.map((card) => (
            <li
              key={card.id}
              className="flex min-h-12 items-center justify-between gap-3 text-sm text-ink"
            >
              {textOf(card)}
              {!card.preset && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  aria-label={t('surprise.cards.remove', { card: textOf(card) })}
                  onClick={() =>
                    void run(async () =>
                      setData(await request<Cards>('DELETE', `/baralho/${card.id}`)),
                    )
                  }
                >
                  <X className="h-4 w-4 text-ink-muted" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            void run(async () => {
              setData(await request<Cards>('POST', '/baralho', { text: draft }));
              setDraft('');
            });
          }}
        >
          <Input
            value={draft}
            maxLength={60}
            aria-label={t('surprise.cards.add')}
            placeholder={t('surprise.cards.addPlaceholder')}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            size="icon"
            disabled={busy || !draft.trim()}
            aria-label={t('surprise.cards.add')}
          >
            <Plus className="h-5 w-5" />
          </Button>
        </form>
      </Section>
    </div>
  );
}
