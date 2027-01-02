import * as TabsPrimitive from '@radix-ui/react-tabs';
import { Eye, LockKeyhole } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  request,
  SurpriseError,
  type Dossier,
  type PassengerView,
  type SurpriseState,
} from './api';
import { DossierClues } from './DossierClues';
import { DossierMoney } from './DossierMoney';
import { DossierPrepare } from './DossierPrepare';
import { DossierReveal } from './DossierReveal';
import { DossierTrip } from './DossierTrip';
import { LoadState } from './LoadState';
import { PassengerHome } from './PassengerHome';
import { lock, noteFolderClosed, sendLinkedTrip } from './surpriseStore';
import { UnlockForm } from './UnlockForm';
import { errorText, useAction } from './useAction';

export interface DossierTabProps {
  dossier: Dossier;
  currency: string;
  /** Muda algo no serviço; a resposta é a pasta atualizada */
  change: (
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    inline?: boolean,
  ) => Promise<boolean>;
  reload: () => Promise<void>;
  busy: boolean;
  error: string | null;
}

/** A pasta de quem planeja: só abre com o PIN, e fecha sozinha. */
export function DossierHome({
  surprise,
  unlocked,
}: {
  surprise: SurpriseState;
  unlocked: boolean;
}) {
  const { t } = useTranslation();
  if (!unlocked) {
    return (
      <UnlockForm
        title={t('surprise.dossier.locked')}
        hint={t('surprise.dossier.lockedHint', { name: surprise.view.passenger })}
      />
    );
  }
  return <OpenDossier surprise={surprise} />;
}

function OpenDossier({ surprise }: { surprise: SurpriseState }) {
  const { t } = useTranslation();
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [mirror, setMirror] = useState<PassengerView | null>(null);
  const { busy, error, run } = useAction();

  const load = useCallback(async () => {
    setProblem(null);
    try {
      setDossier(await request<Dossier>('GET', '/dossie'));
    } catch (err) {
      if (err instanceof SurpriseError && err.code === 'pastaTrancada') noteFolderClosed();
      else setProblem(errorText(t, err));
    }
  }, [t]);

  useEffect(() => {
    // Antes de mostrar, manda o que mudou na viagem do Bordo; sem internet, a leitura é que avisa
    void sendLinkedTrip()
      .catch(() => {})
      .then(load);
  }, [load, surprise.roundId]);

  const change = useCallback<DossierTabProps['change']>(
    (method, path, body, inline = false) =>
      run(async () => setDossier(await request<Dossier>(method, path, body)), { inline }),
    [run],
  );

  if (!dossier) return <LoadState error={problem} onRetry={() => void load()} />;
  const props: DossierTabProps = {
    dossier,
    change,
    busy,
    error,
    currency: surprise.currency,
    reload: load,
  };
  const returned = dossier.phase === 'return';
  const tabs = [
    { key: 'trip', view: <DossierTrip {...props} /> },
    { key: 'clues', view: <DossierClues {...props} /> },
    { key: 'prepare', view: <DossierPrepare {...props} /> },
    { key: 'money', view: <DossierMoney {...props} /> },
    {
      key: returned ? 'return' : 'reveal',
      view: <DossierReveal {...props} meId={surprise.me.id} />,
    },
  ];

  return (
    <div data-testid="dossier">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-ink">
            {t('surprise.dossier.title', { name: dossier.passenger })}
          </h2>
          <p className="text-sm text-ink-muted">
            {dossier.daysToGo === null || dossier.daysToGo < 0
              ? t(`surprise.phases.${dossier.phase}`)
              : t('surprise.dossier.daysToGo', { count: dossier.daysToGo })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            data-testid="dossier-mirror"
            onClick={() =>
              void run(async () =>
                setMirror(await request<PassengerView>('GET', '/dossie/espelho')),
              )
            }
          >
            <Eye className="h-4 w-4" />
            {t('surprise.dossier.seeAs', { name: dossier.passenger })}
          </Button>
          <Button variant="secondary" size="sm" onClick={lock} data-testid="dossier-lock">
            <LockKeyhole className="h-4 w-4" />
            {t('surprise.dossier.lock')}
          </Button>
        </div>
      </div>

      <TabsPrimitive.Root defaultValue={returned ? 'return' : 'trip'}>
        <TabsPrimitive.List
          aria-label={t('surprise.dossier.sections')}
          className="no-scrollbar -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
        >
          {tabs.map(({ key }) => (
            <TabsPrimitive.Trigger
              key={key}
              value={key}
              data-testid={`dossier-tab-${key}`}
              className="min-h-11 shrink-0 border-b-2 border-transparent px-3 text-sm font-medium text-ink-muted hover:text-ink data-[state=active]:border-terracotta data-[state=active]:font-semibold data-[state=active]:text-ink focus-visible:-outline-offset-2 cursor-pointer"
            >
              {t(`surprise.dossier.tabs.${key}`)}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>
        {tabs.map(({ key, view }) => (
          <TabsPrimitive.Content key={key} value={key} className="space-y-6 outline-none">
            {view}
          </TabsPrimitive.Content>
        ))}
      </TabsPrimitive.Root>

      <Dialog open={mirror !== null} onOpenChange={(open) => !open && setMirror(null)}>
        {mirror && (
          <DialogContent
            className="max-w-5xl bg-paper"
            title={t('surprise.dossier.seeAs', { name: dossier.passenger })}
            description={t('surprise.dossier.mirrorHint', { name: dossier.passenger })}
            data-testid="dossier-mirror-view"
          >
            <PassengerHome
              view={mirror}
              roundId={surprise.roundId}
              meId=""
              currency={surprise.currency}
              mirror
            />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
