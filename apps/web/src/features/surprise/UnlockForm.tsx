import { LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { PinInput } from './PinInput';
import { unlock } from './surpriseStore';
import { useAction } from './useAction';

/** Pede o PIN de quem planeja. Nada na tela diz para onde é a viagem. */
export function UnlockForm({ title, hint }: { title: string; hint: string }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [pin, setPin] = useState('');
  const submit = async (value: string) => {
    if (!(await run(() => unlock(value), { inline: true }))) setPin('');
  };
  return (
    <form
      data-testid="surprise-unlock"
      className="mx-auto max-w-md rounded-2xl border border-line bg-surface px-6 py-10 text-center shadow-[var(--shadow-paper-md)]"
      onSubmit={(e) => {
        e.preventDefault();
        if (pin.length === 4) void submit(pin);
      }}
    >
      <LockKeyhole className="mx-auto h-9 w-9 text-terracotta" aria-hidden="true" />
      <h2 className="mt-4 font-serif text-2xl font-semibold text-ink">{title}</h2>
      <p className="mt-2 text-sm text-ink-muted">{hint}</p>
      <div className="mx-auto mt-6 max-w-44">
        <PinInput
          value={pin}
          label={t('surprise.pin.label')}
          testId="surprise-pin"
          autoFocus
          onChange={(value) => {
            setPin(value);
            if (value.length === 4 && !busy) void submit(value);
          }}
        />
      </div>
      {error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="mt-5 min-w-44" disabled={busy || pin.length !== 4}>
        {t('surprise.pin.open')}
      </Button>
    </form>
  );
}
