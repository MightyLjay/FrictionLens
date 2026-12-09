import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export const ONBOARDING_STEPS = ['Add your site', 'Verify ownership', 'Pick tests', 'Watch it run'] as const;

/** The wizard's progress: done steps get a tick, the current one is marked for screen readers. */
export function OnboardingStepper({ current }: { current: number }) {
  return (
    <nav aria-label="Setup progress">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ONBOARDING_STEPS.map((label, i) => {
          const n = i + 1;
          const done = n < current;
          const active = n === current;
          return (
            <li
              key={label}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                active ? 'border-primary bg-accent/60 font-medium' : 'bg-card',
                !active && !done && 'text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  done ? 'bg-success text-white' : active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                )}
                aria-hidden
              >
                {done ? <Check className="size-3.5" /> : n}
              </span>
              <span>
                {label}
                {done ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
