import type { ReactNode } from 'react';

/** Rótulo + campo + erro. O rótulo envolve o campo, então tocar no texto também o seleciona. */
export function Field({
  label,
  error,
  className,
  children,
}: {
  label: string;
  error?: string | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={className ?? 'block'}>
      <span className="mb-1 block text-xs font-medium text-ink-muted">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  );
}
