import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { request, type Packing } from './api';
import { packingGroups } from './packingList';
import { useAction } from './useAction';
import { Section } from './visuals';

export function PackingCard({ packing, mirror }: { packing: Packing; mirror: boolean }) {
  const { t } = useTranslation();
  const { run } = useAction();
  const [checked, setChecked] = useState(packing.checked);
  useEffect(() => setChecked(packing.checked), [packing.checked]);
  const groups = useMemo(() => packingGroups(t, packing), [t, packing]);
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);

  const toggle = async (key: string) => {
    const next = checked.includes(key) ? checked.filter((k) => k !== key) : [...checked, key];
    setChecked(next);
    if (!(await run(() => request('PUT', '/mala/marcados', { checked: next }))))
      setChecked(checked);
  };

  return (
    <Section
      title={t('surprise.packing.title')}
      hint={t('surprise.packing.progress', { done: checked.length, total })}
      testId="surprise-packing"
    >
      <div className="gap-6 sm:columns-2">
        {groups.map((group) => (
          <fieldset key={group.key} className="mb-5 break-inside-avoid">
            <legend className="mb-1 text-xs font-semibold text-ink-muted">{group.title}</legend>
            {group.items.map((item) => (
              <label
                key={item.key}
                className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-ink"
              >
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-[var(--color-seagreen)]"
                  checked={checked.includes(item.key)}
                  disabled={mirror}
                  onChange={() => void toggle(item.key)}
                />
                <span className={checked.includes(item.key) ? 'text-ink-muted line-through' : ''}>
                  {item.label}
                </span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </Section>
  );
}
