'use client';

import { AlertTriangle, ChevronLeft, ChevronRight, Download, Film, Image as ImageIcon, Loader2, Pause, Play, RotateCcw, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { CATEGORY_LABELS, formatDuration, formatUsd, type RunStatus } from '@fl/shared';
import { ConfusionBadge, RunStatusBadge, SeverityBadge } from '@/components/badges';
import { ConfusionChart } from '@/components/charts';
import { SubmitButton } from '@/components/client';
import { PersonaAvatar } from '@/components/common';
import { HighlightedScreenshot } from '@/components/screenshot';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ActionState } from '@/lib/actions';
import type { ReplayPayload, ReplayStep } from '@/lib/replay';
import { cn } from '@/lib/utils';

const SPEEDS = [0.5, 1, 2, 4];
const FAILED: RunStatus[] = ['ABANDONED', 'BLOCKED', 'ERROR', 'CANCELED'];

function Screenshot({ step, number }: { step: ReplayStep; number: number }) {
  return (
    <HighlightedScreenshot
      src={step.screenshotUrl}
      alt={`What the persona saw at step ${number}: ${step.pageTitle || step.url}`}
      box={step.targetBox}
      viewport={step.viewport}
      marker={number}
    />
  );
}

export function ReplayViewer({
  initial,
  initialStep,
  retry,
  cancel,
}: {
  initial: ReplayPayload;
  /** Step index (as stored) to open at, e.g. from a finding's "open in replay" link. */
  initialStep?: number | null;
  retry: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  cancel: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const requested = initialStep != null ? initial.steps.findIndex((s) => s.index === initialStep) : -1;
  const [data, setData] = useState(initial);
  const [index, setIndex] = useState(() =>
    requested >= 0 ? requested : Math.max(0, initial.steps.length - (initial.run.finished ? initial.steps.length : 1)),
  );
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<'screenshot' | 'video'>('screenshot');
  const followRef = useRef(!initial.run.finished && requested < 0);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [retryState, retryAction] = useActionState(retry, null);
  const [cancelState, cancelAction] = useActionState(cancel, null);

  const steps = data.steps;
  const last = steps.length - 1;
  const current = steps[Math.min(index, Math.max(0, last))];
  const effectivePlaying = playing && index < last;
  const live = !data.run.finished;
  const restarted = retryState?.ok === true;

  // Live updates: poll every 2 seconds while the run is queued or running (or was just retried).
  useEffect(() => {
    if (data.run.finished && !restarted) return;
    let stopped = false;
    const id = setInterval(async () => {
      try {
        const res = await fetch(`/api/runs/${data.run.id}`, { cache: 'no-store' });
        if (!res.ok || stopped) return;
        const next = (await res.json()) as ReplayPayload;
        setData(next);
        if (followRef.current && next.steps.length) setIndex(next.steps.length - 1);
      } catch {
        // Network hiccup: the next tick tries again.
      }
    }, 2000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [data.run.id, data.run.finished, restarted]);

  useEffect(() => {
    if (!effectivePlaying) return;
    const id = setInterval(() => setIndex((i) => Math.min(i + 1, last)), 1800 / speed);
    return () => clearInterval(id);
  }, [effectivePlaying, speed, last]);

  useEffect(() => {
    itemRefs.current[index]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [index]);

  const select = (i: number) => {
    followRef.current = i >= last && live;
    setPlaying(false);
    setIndex(Math.max(0, Math.min(i, last)));
  };

  const giveUpIndex = FAILED.includes(data.run.status) ? steps.findLastIndex((s) => s.action.type === 'give_up') : -1;
  const giveUp = giveUpIndex >= 0 ? steps[giveUpIndex] : null;
  const findingsByStep = new Map<number, typeof data.findings>();
  for (const f of data.findings) {
    if (f.stepIndex == null) continue;
    findingsByStep.set(f.stepIndex, [...(findingsByStep.get(f.stepIndex) ?? []), f]);
  }
  const consoleErrors = steps.flatMap((s) => s.consoleErrors.map((e) => ({ step: s.index, e })));
  const failedRequests = steps.flatMap((s) => s.failedRequests.map((r) => ({ step: s.index, r })));
  const runLevelFindings = data.findings.filter((f) => f.stepIndex == null);

  return (
    <div className="grid gap-4">
      {/* Top: who, what, outcome */}
      <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <PersonaAvatar name={data.persona.name} color={data.persona.color} size="lg" />
          <div className="min-w-0">
            <h1 className="text-lg leading-tight font-semibold">
              {data.persona.name}, {data.persona.age} · {data.journey.name}
            </h1>
            <p className="truncate text-sm text-muted-foreground">
              {data.persona.tagline} · {data.persona.device} · {data.persona.inputMode}
            </p>
            <p className="truncate text-xs text-muted-foreground">Goal: {data.journey.goal}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Outcome</dt>
            <dd>
              <RunStatusBadge status={data.run.status} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Duration</dt>
            <dd className="tabular-nums">{formatDuration(data.run.durationMs)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Steps</dt>
            <dd className="tabular-nums">{steps.length}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Cost</dt>
            <dd className="tabular-nums">{formatUsd(data.run.costUsd, { precise: true })}</dd>
          </div>
        </dl>
      </div>

      {data.run.outcomeReason || data.run.errorMessage ? (
        <div
          role={FAILED.includes(data.run.status) ? 'alert' : 'status'}
          className={cn(
            'flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
            data.run.status === 'COMPLETED' ? 'border-success/40 bg-success/10' : FAILED.includes(data.run.status) ? 'border-destructive/40 bg-destructive/5' : 'bg-card',
          )}
        >
          <p>
            <span className="font-medium">{data.run.statusLabel}: </span>
            {data.run.outcomeReason ?? data.run.errorMessage}
          </p>
          {FAILED.includes(data.run.status) && !restarted ? (
            <form action={retryAction}>
              <SubmitButton size="sm" variant="outline" pendingText="Queuing…">
                <RotateCcw aria-hidden /> Retry
              </SubmitButton>
            </form>
          ) : null}
        </div>
      ) : null}
      {retryState?.error ? <p role="alert" className="text-sm text-destructive">{retryState.error}</p> : null}
      {retryState?.message ? <p role="status" className="text-sm text-success">{retryState.message}</p> : null}

      {live ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-accent/50 px-4 py-2 text-sm" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {data.run.status === 'QUEUED' ? 'Waiting for a worker to start this run…' : 'Running live — new steps appear as the persona acts.'}
          <form action={cancelAction} className="ml-auto">
            <SubmitButton size="sm" variant="ghost" pendingText="Canceling…">
              <XCircle aria-hidden /> Cancel run
            </SubmitButton>
          </form>
          {cancelState?.error ? <span className="text-destructive">{cancelState.error}</span> : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Left 60%: screenshot or video, with playback controls */}
        <section aria-label="Replay" className="grid content-start gap-3 lg:col-span-3">
          <Tabs value={view} onValueChange={(v) => setView(v as 'screenshot' | 'video')}>
            <TabsList>
              <TabsTrigger value="screenshot">
                <ImageIcon className="mr-1 inline size-3.5" aria-hidden /> Steps
              </TabsTrigger>
              <TabsTrigger value="video">
                <Film className="mr-1 inline size-3.5" aria-hidden /> Full video
              </TabsTrigger>
            </TabsList>
            <TabsContent value="screenshot">
              {current ? (
                <Screenshot step={current} number={current.index + 1} />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-md border bg-muted text-sm text-muted-foreground">
                  {live ? 'The first step appears here as soon as the browser opens the site.' : 'This run has no steps.'}
                </div>
              )}
            </TabsContent>
            <TabsContent value="video">
              {data.run.videoUrl ? (
                <video src={data.run.videoUrl} controls className="w-full rounded-md border bg-black" preload="metadata">
                  <track kind="captions" />
                </video>
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-md border bg-muted px-6 text-center text-sm text-muted-foreground">
                  {live ? 'The video is saved when the run finishes.' : 'No video was recorded for this run (or it passed the retention period).'}
                </div>
              )}
            </TabsContent>
          </Tabs>

          {view === 'screenshot' && steps.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => select(index - 1)} disabled={index <= 0} aria-label="Previous step">
                <ChevronLeft aria-hidden />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  if (effectivePlaying) setPlaying(false);
                  else {
                    followRef.current = false;
                    if (index >= last) setIndex(0);
                    setPlaying(true);
                  }
                }}
                aria-label={effectivePlaying ? 'Pause' : 'Play'}
              >
                {effectivePlaying ? <Pause aria-hidden /> : <Play aria-hidden />}
              </Button>
              <Button variant="outline" size="icon" onClick={() => select(index + 1)} disabled={index >= last} aria-label="Next step">
                <ChevronRight aria-hidden />
              </Button>
              <label className="flex items-center gap-1 text-sm">
                <span className="text-muted-foreground">Speed</span>
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-8 rounded-md border border-input bg-card px-2 text-sm">
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              <span className="ml-auto text-sm text-muted-foreground tabular-nums" aria-live="polite">
                Step {Math.min(index, last) + 1} of {steps.length}
              </span>
            </div>
          ) : null}

          {current ? (
            <div className="rounded-md border bg-card p-3 text-sm">
              <p className="truncate text-xs text-muted-foreground" title={current.url}>
                {current.pageTitle ? `${current.pageTitle} · ` : ''}
                {current.url}
              </p>
              <p className="mt-1">
                <span className="font-medium">Saw: </span>
                {current.observation}
              </p>
              {current.actionError ? (
                <p className="mt-1 text-destructive">
                  <AlertTriangle className="mr-1 inline size-3.5" aria-hidden />
                  {current.actionError}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Right 40%: timeline of think-aloud steps */}
        <section aria-label="Timeline" className="lg:col-span-2">
          <h2 className="mb-2 text-sm font-semibold">Think-aloud timeline</h2>
          <ol className="grid max-h-[70dvh] gap-2 overflow-y-auto pr-1">
            {steps.map((s, i) => {
              const isGiveUp = i === giveUpIndex;
              const pinned = findingsByStep.get(s.index) ?? [];
              return (
                <li key={s.index} ref={(el) => void (itemRefs.current[i] = el)}>
                  <button
                    type="button"
                    onClick={() => select(i)}
                    aria-current={i === index ? 'step' : undefined}
                    className={cn(
                      'grid w-full gap-2 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted/60',
                      i === index && 'border-primary ring-1 ring-primary',
                      isGiveUp && 'border-destructive bg-destructive/5',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Step {s.index + 1}
                        {s.system ? ' · check' : ` · ${s.feeling}`}
                      </span>
                      {!s.system ? <ConfusionBadge value={s.confusion} /> : null}
                    </span>
                    {!s.system ? (
                      <span className={cn('relative rounded-lg bg-muted px-3 py-2 italic', isGiveUp && 'bg-destructive/10 font-medium text-destructive not-italic')}>
                        “{s.thought}”
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{s.thought}</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {s.summary}
                      {s.actionResult !== 'OK' ? <span className="ml-1 font-medium text-destructive">({s.actionResult === 'FAILED' ? 'failed' : 'no effect'})</span> : null}
                    </span>
                    {pinned.length ? (
                      <span className="flex flex-wrap gap-1">
                        {pinned.map((f) => (
                          <Badge key={f.id} tone={f.severity === 'CRITICAL' ? 'critical' : f.severity === 'HIGH' ? 'high' : 'medium'}>
                            {f.title.length > 48 ? `${f.title.slice(0, 47)}…` : f.title}
                          </Badge>
                        ))}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {live ? (
              <li className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Waiting for the next step…
              </li>
            ) : null}
          </ol>
          {giveUp ? (
            <p className="mt-3 rounded-lg border border-destructive bg-destructive/5 p-3 text-sm font-medium text-destructive">
              {data.persona.name} gave up at step {giveUp.index + 1}: “{giveUp.thought}”
            </p>
          ) : null}
        </section>
      </div>

      {/* Bottom: confusion chart and diagnostics */}
      <section aria-label="Diagnostics" className="grid gap-4 rounded-lg border bg-card p-4">
        <div>
          <h2 className="text-sm font-semibold">Confusion by step</h2>
          <p className="text-xs text-muted-foreground">Click a point to jump to that step. The red point marks where the persona gave up.</p>
          <ConfusionChart values={steps.map((s) => s.confusion)} current={index} giveUpIndex={giveUpIndex >= 0 ? giveUpIndex : null} onSelect={select} />
        </div>
        <Tabs defaultValue="findings">
          <TabsList className="flex-wrap">
            <TabsTrigger value="findings">Findings ({data.findings.length})</TabsTrigger>
            <TabsTrigger value="console">Console errors ({consoleErrors.length})</TabsTrigger>
            <TabsTrigger value="network">Failed requests ({failedRequests.length})</TabsTrigger>
            <TabsTrigger value="trace">Trace</TabsTrigger>
          </TabsList>
          <TabsContent value="findings">
            {data.findings.length === 0 ? (
              <p className="text-sm text-muted-foreground">{live ? 'Findings are saved when the run finishes.' : 'No findings in this run.'}</p>
            ) : (
              <ul className="grid gap-2">
                {data.findings.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <SeverityBadge severity={f.severity} />
                    <span className="text-xs text-muted-foreground">{CATEGORY_LABELS[f.category]}</span>
                    <Link href={`/app/findings/${f.id}`} className="font-medium hover:underline">
                      {f.title}
                    </Link>
                    {f.source === 'AI' ? <Badge tone="accent">AI-generated</Badge> : null}
                    {f.stepIndex != null ? (
                      <button type="button" className="text-xs text-primary underline" onClick={() => select(steps.findIndex((s) => s.index === f.stepIndex))}>
                        Step {f.stepIndex + 1}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {runLevelFindings.length ? <p className="mt-2 text-xs text-muted-foreground">Findings without a step apply to the whole run.</p> : null}
          </TabsContent>
          <TabsContent value="console">
            {consoleErrors.length === 0 ? (
              <p className="text-sm text-muted-foreground">No JavaScript console errors.</p>
            ) : (
              <ul className="grid max-h-64 gap-1 overflow-y-auto font-mono text-xs">
                {consoleErrors.map(({ step, e }, i) => (
                  <li key={i} className="rounded bg-muted px-2 py-1 break-all">
                    <span className="text-muted-foreground">step {step + 1}: </span>
                    {e}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="network">
            {failedRequests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No failed network requests.</p>
            ) : (
              <ul className="grid max-h-64 gap-1 overflow-y-auto font-mono text-xs">
                {failedRequests.map(({ step, r }, i) => (
                  <li key={i} className="rounded bg-muted px-2 py-1 break-all">
                    <span className="text-muted-foreground">step {step + 1}: </span>
                    {r.method} {r.status || 'failed'} {r.url}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="trace">
            {data.run.traceUrl ? (
              <div className="grid gap-2 text-sm">
                <p className="text-muted-foreground">
                  Open the Playwright trace at trace.playwright.dev or with <code className="rounded bg-muted px-1">npx playwright show-trace</code> to inspect every
                  network call, DOM snapshot and console message.
                </p>
                <div>
                  <Button asChild variant="outline" size="sm">
                    <a href={data.run.traceUrl}>
                      <Download aria-hidden /> Download trace
                    </a>
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{live ? 'The trace is saved when the run finishes.' : 'No trace was saved for this run.'}</p>
            )}
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
