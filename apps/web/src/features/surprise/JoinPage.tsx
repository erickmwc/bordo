import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { PageContainer } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { request } from './api';
import { readSession } from './localState';
import { PinInput } from './PinInput';
import './surprise.css';
import { enterWith } from './surpriseStore';
import { errorText, useAction } from './useAction';
import { WaxSeal } from './visuals';

interface Invite {
  name: string;
  partnerName: string;
  hasPin: boolean;
}

/** Abre o convite: cria o PIN na primeira vez, ou pede o que já existe ao entrar em outro aparelho. */
export function JoinPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const token = location.hash.slice(1);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [alreadyIn, setAlreadyIn] = useState(false);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const { busy, error, run } = useAction();

  useEffect(() => {
    void readSession().then((session) => setAlreadyIn(session !== null));
    request<Invite>('POST', '/convites/ver', { invite: token }).then(setInvite, (err) =>
      setProblem(errorText(t, err)),
    );
  }, [token, t]);

  const ready = pin.length === 4 && (invite?.hasPin || again.length === 4);
  const enter = async () => {
    if (!invite?.hasPin && pin !== again) return setProblem(t('surprise.pin.different'));
    setProblem(null);
    const entered = await run(
      async () => {
        const { token: session } = await request<{ token: string }>('POST', '/convites/aceitar', {
          invite: token,
          pin,
        });
        await enterWith(session);
      },
      { inline: true },
    );
    if (entered) navigate('/surpresa', { replace: true });
  };

  return (
    <PageContainer>
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface px-6 py-10 text-center shadow-[var(--shadow-paper-md)]">
        <WaxSeal className="mx-auto h-20 w-20" />
        {!invite && !problem && <Skeleton className="mt-6 h-32" />}
        {!invite && problem && (
          <>
            <p className="mt-6 text-ink" role="alert">
              {problem}
            </p>
            <Button asChild variant="secondary" className="mt-6">
              <Link to="/surpresa">{t('surprise.title')}</Link>
            </Button>
          </>
        )}
        {invite && (
          <form
            className="mt-6 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) void enter();
            }}
          >
            <div>
              <h1 className="font-serif text-2xl font-semibold text-ink">
                {t('surprise.join.title', { name: invite.name })}
              </h1>
              <p className="mt-2 text-sm text-ink-muted">
                {t(invite.hasPin ? 'surprise.join.again' : 'surprise.join.first', {
                  name: invite.partnerName,
                })}
              </p>
            </div>
            <div className={invite.hasPin ? 'mx-auto max-w-44' : 'grid grid-cols-2 gap-3'}>
              <PinInput
                value={pin}
                label={t(invite.hasPin ? 'surprise.pin.label' : 'surprise.pin.choose')}
                onChange={setPin}
                testId="join-pin"
              />
              {!invite.hasPin && (
                <PinInput
                  value={again}
                  label={t('surprise.pin.again')}
                  onChange={setAgain}
                  testId="join-pin-again"
                />
              )}
            </div>
            {!invite.hasPin && (
              <p className="text-xs text-ink-muted">{t('surprise.join.pinHint')}</p>
            )}
            {(problem ?? error) && (
              <p className="text-sm text-danger" role="alert">
                {problem ?? error}
              </p>
            )}
            {alreadyIn && <p className="text-sm text-ink">{t('surprise.join.replaces')}</p>}
            <Button
              type="submit"
              className="w-full"
              disabled={busy || !ready}
              data-testid="join-enter"
            >
              {t('surprise.join.enter')}
            </Button>
          </form>
        )}
      </div>
    </PageContainer>
  );
}
