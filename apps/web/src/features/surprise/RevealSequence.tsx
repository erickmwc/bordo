import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { PassengerView, Reveal } from './api';
import { flightOf, InkStamp, PLANE_PATH, reducedMotion, tiltOf, wait, WaxSeal } from './visuals';

type Step = 'envelope' | 'scratch' | 'board' | 'guesses';
/** Quanto da tinta precisa sair para o destino aparecer */
const SCRATCHED_ENOUGH = 0.5;

/** A revelação: quebrar o lacre, raspar o destino, o painel do aeroporto girar e abrir os palpites. */
export function RevealSequence({
  view,
  reveal,
  onDone,
}: {
  view: PassengerView;
  reveal: Reveal;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('envelope');
  const [settled, setSettled] = useState(false);
  const showBoard = useCallback(() => setStep('board'), []);
  const boardSettled = useCallback(() => setSettled(true), []);

  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          data-testid="reveal"
          aria-describedby={undefined}
          onEscapeKeyDown={(e) => e.preventDefault()}
          className="surprise-stage fixed inset-0 z-[70] flex flex-col items-center overflow-y-auto overflow-x-hidden px-5 py-10 outline-none"
        >
          <div className="my-auto flex w-full max-w-xl flex-col items-center gap-8 text-center">
            <div>
              <p className="text-sm tabular-nums tracking-wider text-[#a9c4c6]">
                {flightOf(view.number)}
              </p>
              <DialogPrimitive.Title className="mt-2 font-serif text-3xl font-semibold sm:text-4xl">
                {step === 'guesses'
                  ? t('surprise.reveal.guessesTitle')
                  : t('surprise.reveal.title', { name: view.passenger })}
              </DialogPrimitive.Title>
            </div>

            {step === 'envelope' && <Envelope onOpen={() => setStep('scratch')} />}
            {(step === 'scratch' || step === 'board') && (
              <>
                <div className="relative w-full rounded-2xl bg-black/25 px-4 py-8 sm:px-8">
                  <SplitFlap
                    text={reveal.destination}
                    spinning={step === 'board'}
                    onSettled={boardSettled}
                  />
                  {step === 'scratch' && <ScratchLayer onScratched={showBoard} />}
                </div>
                {step === 'scratch' ? (
                  <div className="space-y-2">
                    <p className="text-[#d9e4e2]">{t('surprise.reveal.scratch')}</p>
                    <StageLink onClick={showBoard} testId="reveal-skip-scratch">
                      {t('surprise.reveal.withoutScratching')}
                    </StageLink>
                  </div>
                ) : (
                  settled && (
                    <div className="surprise-rises space-y-5">
                      <p className="text-lg">{t('surprise.reveal.ready', { name: view.host })}</p>
                      <div className="flex flex-wrap justify-center gap-3">
                        {reveal.guesses.length > 0 && (
                          <StageButton onClick={() => setStep('guesses')}>
                            {t('surprise.reveal.openGuesses', { count: reveal.guesses.length })}
                          </StageButton>
                        )}
                        <StageButton
                          onClick={onDone}
                          quiet={reveal.guesses.length > 0}
                          testId="reveal-done"
                        >
                          {t('surprise.reveal.seeTrip')}
                        </StageButton>
                      </div>
                    </div>
                  )
                )}
                {settled && <Confetti />}
              </>
            )}
            {step === 'guesses' && (
              <>
                <ul className="w-full space-y-3">
                  {reveal.guesses.map((guess, i) => (
                    <li
                      key={i}
                      className="surprise-rises flex items-center justify-between gap-4 rounded-xl bg-[#f6f1e7] px-5 py-4 text-left text-[#1c2a30]"
                      style={{ animationDelay: `${i * 0.5}s` }}
                    >
                      <span>“{guess.text}”</span>
                      <InkStamp
                        tilt={tiltOf(guess.text, 7)}
                        className={guess.right ? '!text-[#1c6f65]' : '!text-[#a8421f]'}
                      >
                        {t(guess.right ? 'surprise.guesses.right' : 'surprise.guesses.wrong')}
                      </InkStamp>
                    </li>
                  ))}
                </ul>
                <StageButton onClick={onDone} testId="reveal-done">
                  {t('surprise.reveal.seeTrip')}
                </StageButton>
              </>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function StageButton({
  quiet = false,
  testId,
  ...props
}: React.ComponentPropsWithoutRef<'button'> & { quiet?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      className={cn(
        'min-h-12 rounded-xl px-6 font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f6f1e7]',
        quiet
          ? 'border border-white/35 hover:bg-white/10'
          : 'bg-[#d9643a] text-[#fffdf8] hover:bg-[#c1542d]',
      )}
      {...props}
    />
  );
}

function StageLink({
  testId,
  ...props
}: React.ComponentPropsWithoutRef<'button'> & { testId?: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      className="min-h-11 px-3 text-sm text-[#a9c4c6] underline underline-offset-4 hover:text-white cursor-pointer"
      {...props}
    />
  );
}

function Envelope({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);
  const breakSeal = async () => {
    setBroken(true);
    navigator.vibrate?.([30, 40, 60]);
    await wait(1100);
    onOpen();
  };
  const half = (side: 'left' | 'right') => (
    <span
      className={cn('absolute inset-0', broken && `surprise-seal-breaks-${side}`)}
      style={{
        clipPath:
          side === 'left'
            ? 'polygon(0 0, 56% 0, 44% 34%, 58% 62%, 46% 100%, 0 100%)'
            : 'polygon(56% 0, 100% 0, 100% 100%, 46% 100%, 58% 62%, 44% 34%)',
      }}
    >
      <WaxSeal className="h-full w-full drop-shadow-lg" />
    </span>
  );
  return (
    <>
      <div className="surprise-envelope flex aspect-[1.55] w-full max-w-md items-center justify-center [perspective:900px]">
        <div className={cn('surprise-envelope-flap', broken && 'surprise-flap-opens')} />
        <button
          type="button"
          disabled={broken}
          onClick={() => void breakSeal()}
          aria-label={t('surprise.reveal.breakSeal')}
          data-testid="reveal-seal"
          className="relative h-28 w-28 cursor-pointer rounded-full transition-transform hover:scale-105 active:scale-95 sm:h-32 sm:w-32"
        >
          {half('left')}
          {half('right')}
        </button>
      </div>
      <p className={cn('text-[#d9e4e2]', broken && 'invisible')}>{t('surprise.reveal.tapSeal')}</p>
    </>
  );
}

const LETTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Painel de aeroporto antigo: as letras giram até parar no destino, da esquerda para a direita. */
function SplitFlap({
  text,
  spinning,
  onSettled,
}: {
  text: string;
  spinning: boolean;
  onSettled: () => void;
}) {
  const words = useMemo(() => text.toUpperCase().split(/\s+/).filter(Boolean), [text]);
  const total = words.join('').length;
  const [done, setDone] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!spinning) return;
    if (reducedMotion()) {
      setDone(total);
      onSettled();
      return;
    }
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      setTick(count);
      const stopped = Math.max(0, Math.floor((count - 14) / 3));
      setDone(stopped);
      if (stopped >= total) {
        clearInterval(timer);
        onSettled();
      }
    }, 70);
    return () => clearInterval(timer);
  }, [spinning, total, onSettled]);

  let index = -1;
  const longest = Math.max(...words.map((w) => w.length));
  return (
    <div
      role="img"
      // Antes da hora, nem o leitor de tela pode contar
      aria-label={done >= total ? text : undefined}
      aria-hidden={done < total}
      data-testid={done >= total ? 'reveal-destination' : undefined}
      className="flex flex-wrap justify-center gap-x-[0.5em] gap-y-2 font-serif font-bold"
      style={{
        fontSize: `clamp(1.05rem, ${Math.min(13, 74 / longest)}vw, ${Math.min(3.4, 27 / longest)}rem)`,
      }}
    >
      {words.map((word, w) => (
        <span key={w} className="flex gap-[0.08em]">
          {[...word].map((letter, l) => {
            index += 1;
            const stopped = index < done;
            const shown = stopped
              ? letter
              : spinning
                ? LETTERS[(tick * 7 + index * 11) % LETTERS.length]
                : '';
            return (
              <span
                key={l}
                className={cn('surprise-flap', spinning && !stopped && 'surprise-flap-turns')}
              >
                {shown}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

/** Tinta por cima do painel, que sai com o dedo. Sem o destino por baixo: ele só entra ao girar. */
function ScratchLayer({ onScratched }: { onScratched: () => void }) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const moves = useRef(0);
  const label = t('surprise.reveal.confidential');

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d', { willReadFrequently: true });
    if (!el || !ctx) return;
    const box = el.getBoundingClientRect();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.max(1, Math.round(box.width * ratio));
    el.height = Math.max(1, Math.round(box.height * ratio));
    const paint = ctx.createLinearGradient(0, 0, el.width, el.height);
    paint.addColorStop(0, '#c9b184');
    paint.addColorStop(0.5, '#e6d3a9');
    paint.addColorStop(1, '#bfa576');
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, el.width, el.height);
    ctx.fillStyle = 'rgba(74, 52, 20, .6)';
    ctx.font = `700 ${18 * ratio}px "Inter Variable", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, el.width / 2, el.height / 2 + 6 * ratio);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineWidth = 46 * ratio;
  }, [label]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - box.left) * e.currentTarget.width) / box.width,
      ((e.clientY - box.top) * e.currentTarget.height) / box.height,
    ];
  };
  const clearedShare = (ctx: CanvasRenderingContext2D): number => {
    const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    let clear = 0;
    let count = 0;
    for (let i = 3; i < data.length; i += 4 * 32) {
      count += 1;
      if (data[i]! < 40) clear += 1;
    }
    return clear / count;
  };
  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx || !last.current) return;
    const next = point(e);
    ctx.beginPath();
    ctx.moveTo(...last.current);
    ctx.lineTo(...next);
    ctx.stroke();
    last.current = next;
    moves.current += 1;
    if (moves.current % 8 === 0 && clearedShare(ctx) > SCRATCHED_ENOUGH) {
      last.current = null;
      navigator.vibrate?.(30);
      onScratched();
    }
  };
  const stop = () => {
    last.current = null;
  };
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      data-testid="reveal-scratch"
      className="absolute inset-0 h-full w-full cursor-grab touch-none rounded-2xl"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = point(e);
      }}
      onPointerMove={scratch}
      onPointerUp={stop}
      onPointerCancel={stop}
    />
  );
}

const CONFETTI_COLORS = ['#e6744c', '#3bb8a8', '#f0b429', '#f6f1e7', '#649bd4'];

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        left: Math.random() * 100,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
        plane: i % 5 === 0,
        style: {
          '--time': `${2.6 + Math.random() * 2}s`,
          '--delay': `${Math.random() * 0.9}s`,
          '--spin': `${Math.random() * 900 - 450}deg`,
        } as React.CSSProperties,
      })),
    [],
  );
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden motion-reduce:hidden"
      aria-hidden="true"
    >
      {pieces.map((piece, i) => (
        <svg
          key={i}
          viewBox="-12 -10 24 20"
          className="surprise-confetti absolute top-0 w-5"
          style={{ ...piece.style, left: `${piece.left}%`, color: piece.color }}
        >
          {piece.plane ? (
            <path d={PLANE_PATH} fill="currentColor" />
          ) : (
            <rect x="-6" y="-3" width="12" height="6" rx="1" fill="currentColor" />
          )}
        </svg>
      ))}
    </div>
  );
}
