import { Input } from '@/components/ui/input';

/** PIN de 4 números, próprio da viagem surpresa. Nunca oferecido ao gerenciador de senhas. */
export function PinInput({
  value,
  label,
  onChange,
  testId,
  autoFocus,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
  testId?: string;
  autoFocus?: boolean;
}) {
  return (
    <Input
      type="password"
      inputMode="numeric"
      autoComplete="off"
      data-1p-ignore
      data-lpignore="true"
      aria-label={label}
      data-testid={testId}
      autoFocus={autoFocus}
      value={value}
      maxLength={4}
      placeholder="••••"
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
      className="text-center font-serif text-2xl tracking-[0.4em]"
    />
  );
}
