'use client';

import { Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ConfusionBadge } from '@/components/badges';
import { PersonaAvatar } from '@/components/common';
import { HighlightedScreenshot } from '@/components/screenshot';
import type { HeroReplay as HeroReplayData } from '@/lib/marketing';
import { cn } from '@/lib/utils';

const STEP_MS = 4000;
const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/** True when the visitor prefers less motion. The server assumes they do, so nothing moves before hydration. */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED).matches,
    () => true,
  );
}

function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

/** The landing page's replay: a real run on the demo shop, one frame every few seconds. */
export function HeroReplay({ replay }: { replay: HeroReplayData }) {
  const reduced = usePrefersReducedMotion();
  const [current, setCurrent] = useState(0);
  // null = follow the motion preference; true/false = the visitor pressed play or pause.
  const [playingChoice, setPlayingChoice] = useState<boolean | null>(null);
  const [held, setHeld] = useState(false);
  const playing = playingChoice ?? !reduced;
  const running = playing && !held;
  const steps = replay.steps;
  const step = steps[current]!;

  const next = useCallback(() => setCurrent((i) => (i + 1) % steps.length), [steps.length]);

  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(next, STEP_MS);
    return () => window.clearTimeout(t);
  }, [running, current, next]);

  return (
    <figure
      className="grid gap-3"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
    >
      <div className="overflow-hidden rounded-xl border bg-card shadow-lg">
        <div className="flex items-center gap-2 border-b bg-muted/60 px-3 py-2">
          <span className="flex gap-1" aria-hidden>
            <span className="size-2.5 rounded-full bg-muted-foreground/30" />
            <span className="size-2.5 rounded-full bg-muted-foreground/30" />
            <span className="size-2.5 rounded-full bg-muted-foreground/30" />
          </span>
          <span className="min-w-0 flex-1 truncate rounded bg-background px-2 py-0.5 font-mono text-xs text-muted-foreground" title={step.url}>
            <span className="sr-only">Page: </span>
            {pathOf(step.url)}
          </span>
        </div>
        <div key={current} className="animate-fade-in">
          <HighlightedScreenshot
            src={step.screenshotUrl}
            alt={`What ${replay.persona.name} saw at step ${step.index + 1}`}
            box={step.targetBox}
            viewport={step.viewport}
            className="rounded-none border-0"
          />
        </div>
        <div className="h-1 bg-muted" aria-hidden>
          {running ? (
            <div key={`bar-${current}`} className="h-full origin-left bg-primary" style={{ animation: `fl-progress ${STEP_MS}ms linear both` }} />
          ) : (
            <div className="h-full bg-primary" style={{ width: `${((current + 1) / steps.length) * 100}%` }} />
          )}
        </div>
        <figcaption className="grid gap-2 p-4" aria-live={running ? 'off' : 'polite'}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <PersonaAvatar name={replay.persona.name} color={replay.persona.color} size="sm" />
            <span className="font-medium">{replay.persona.name}</span>
            <span className="text-muted-foreground">{replay.persona.tagline}</span>
            <ConfusionBadge value={step.confusion} className="ml-auto" />
          </div>
          <blockquote className="border-l-2 border-primary pl-3 text-sm italic">“{step.thought}”</blockquote>
          <p className="text-xs text-muted-foreground">
            Step {step.index + 1}: {step.summary}
          </p>
        </figcaption>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPlayingChoice(!playing)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <ol className="flex flex-wrap gap-1" aria-label="Replay steps">
          {steps.map((s, i) => (
            <li key={s.index}>
              <button
                type="button"
                onClick={() => setCurrent(i)}
                aria-current={i === current ? 'step' : undefined}
                className={cn(
                  'h-8 min-w-8 rounded-md border px-2 text-xs font-medium tabular-nums focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  i === current ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-accent',
                )}
              >
                <span className="sr-only">Step </span>
                {s.index + 1}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-xs text-muted-foreground">
        A real run on our demo shop: {replay.persona.name} trying to “{replay.journey.name}”. Outcome: {replay.outcome}.
      </p>
    </figure>
  );
}
