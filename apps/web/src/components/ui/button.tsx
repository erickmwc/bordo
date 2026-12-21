import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none min-h-11',
  {
    variants: {
      variant: {
        primary:
          'bg-terracotta text-terracotta-fg hover:bg-terracotta-hover shadow-[var(--shadow-paper-sm)]',
        secondary:
          'bg-surface border border-line text-ink hover:bg-surface-muted shadow-[var(--shadow-paper-sm)]',
        ghost: 'text-ink hover:bg-surface-muted',
        seagreen: 'bg-seagreen text-white hover:opacity-90 shadow-[var(--shadow-paper-sm)]',
        danger: 'bg-danger text-white hover:opacity-90',
        outline: 'border border-line-strong bg-transparent text-ink hover:bg-surface',
      },
      size: {
        sm: 'min-h-9 px-3 text-xs rounded-lg',
        md: 'min-h-11 px-4 py-2 text-sm',
        lg: 'min-h-12 px-6 text-base',
        icon: 'min-h-11 min-w-11 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
