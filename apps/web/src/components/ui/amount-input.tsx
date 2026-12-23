import { useTranslation } from 'react-i18next';
import { formatMoney, parseAmountInput } from '@bordo/core';
import { Input } from './input';

/**
 * Campo de valor em dinheiro. Mostra embaixo como o número foi entendido, porque "15.000" pode ser
 * quinze mil ou quinze, e avisa quando não dá para entender.
 */
export function AmountInput({
  value,
  currency,
  onValueChange,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof Input>, 'value' | 'onChange'> & {
  value: string;
  currency: string;
  onValueChange: (raw: string) => void;
}) {
  const { t } = useTranslation();
  const parsed = parseAmountInput(value);
  const invalid = value.trim() !== '' && parsed === null;
  return (
    <div>
      <Input
        inputMode="decimal"
        placeholder={t('common.amountPlaceholder')}
        {...props}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={invalid}
      />
      {invalid ? (
        <p className="mt-1 text-xs text-danger">{t('common.amountInvalid')}</p>
      ) : (
        parsed !== null &&
        /[.,]/.test(value) &&
        /^[A-Z]{3}$/.test(currency) && (
          <p className="mt-1 text-xs tabular-nums text-ink-muted">
            {t('common.amountUnderstood', { amount: formatMoney(parsed, currency) })}
          </p>
        )
      )}
    </div>
  );
}
