import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide border',
  {
    variants: {
      variant: {
        default: 'bg-surface-muted border-line text-ink',
        terracotta: 'bg-terracotta/15 border-terracotta/30 text-terracotta',
        seagreen: 'bg-seagreen-soft border-seagreen/30 text-seagreen',
        amber: 'bg-amber-soft border-amber/40 text-ink',
        danger: 'bg-danger-soft border-danger/40 text-danger',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
