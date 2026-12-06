import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium border whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--fg-muted)]',
        success: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-fg)]',
        warning: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-fg)]',
        danger: 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-fg)]',
        info: 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info-fg)]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
