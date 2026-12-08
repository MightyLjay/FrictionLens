import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-muted text-foreground',
        accent: 'border-transparent bg-accent text-accent-foreground',
        critical: 'border-sev-critical/40 bg-sev-critical/10 text-sev-critical',
        high: 'border-sev-high/40 bg-sev-high/10 text-sev-high',
        medium: 'border-sev-medium/50 bg-sev-medium/10 text-foreground',
        low: 'border-sev-low/40 bg-sev-low/10 text-foreground',
        success: 'border-success/40 bg-success/10 text-success',
        warning: 'border-warning/50 bg-warning/10 text-foreground',
        danger: 'border-destructive/40 bg-destructive/10 text-destructive',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>['tone']>;

export function Badge({ className, tone, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
