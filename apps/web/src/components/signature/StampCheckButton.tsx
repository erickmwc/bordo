import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

/**
 * Microinteração de assinatura: carimbo "batendo" ao marcar uma parada como concluída.
 * Respeita rigorosamente `prefers-reduced-motion`.
 */
export function StampCheckButton({
  checked,
  onToggle,
  label,
  className,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  const reduced = useReducedMotion();

  return (
    <motion.button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={checked}
      aria-label={label}
      whileTap={reduced ? undefined : { scale: 0.88 }}
      animate={
        reduced
          ? undefined
          : checked
            ? { scale: [1.28, 0.94, 1], rotate: [-12, 4, 0] }
            : { scale: 1, rotate: 0 }
      }
      transition={{ type: 'spring', stiffness: 520, damping: 24 }}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors cursor-pointer',
        checked
          ? 'border-seagreen bg-seagreen text-white shadow-[var(--shadow-paper-sm)]'
          : 'border-line-strong bg-surface text-transparent hover:border-terracotta',
        className,
      )}
    >
      <Check className="h-4 w-4 stroke-[2.5]" />
    </motion.button>
  );
}
