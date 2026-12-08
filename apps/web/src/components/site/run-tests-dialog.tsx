'use client';

import { Lock, Play } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { SubmitButton } from '@/components/client';
import { FormMessage } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import type { ActionState } from '@/lib/actions';

export interface PickJourney {
  id: string;
  name: string;
  goal: string;
}
export interface PickPersona {
  id: string;
  name: string;
  tagline: string;
  allowed: boolean;
  defaultSelected: boolean;
}

export function RunPicker({
  journeys,
  personas,
  remainingRuns,
  action,
  hidden,
}: {
  journeys: PickJourney[];
  personas: PickPersona[];
  remainingRuns: number;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  hidden?: Record<string, string>;
}) {
  const [state, formAction] = useActionState(action, null);
  const [journeyIds, setJourneyIds] = useState(() => new Set(journeys.map((j) => j.id)));
  const [personaIds, setPersonaIds] = useState(() => new Set(personas.filter((p) => p.allowed && p.defaultSelected).map((p) => p.id)));
  const runs = journeyIds.size * personaIds.size;
  const over = runs > remainingRuns;

  const toggle = (set: Set<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };

  return (
    <form action={formAction} className="grid gap-4">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Journeys</legend>
        {journeys.length === 0 ? <p className="text-sm text-muted-foreground">This site has no journeys yet.</p> : null}
        {journeys.map((j) => (
          <label key={j.id} className="flex items-start gap-2 rounded-md border p-2 text-sm has-[:checked]:border-primary/60 has-[:checked]:bg-accent/40">
            <input
              type="checkbox"
              name="journeyIds"
              value={j.id}
              checked={journeyIds.has(j.id)}
              onChange={(e) => setJourneyIds((s) => toggle(s, j.id, e.target.checked))}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <span className="font-medium">{j.name}</span>
              <span className="block text-xs text-muted-foreground">{j.goal}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Personas</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {personas.map((p) => (
            <label
              key={p.id}
              className="flex items-start gap-2 rounded-md border p-2 text-sm has-[:checked]:border-primary/60 has-[:checked]:bg-accent/40 has-[:disabled]:opacity-60"
            >
              <input
                type="checkbox"
                name="personaIds"
                value={p.id}
                disabled={!p.allowed}
                checked={personaIds.has(p.id)}
                onChange={(e) => setPersonaIds((s) => toggle(s, p.id, e.target.checked))}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="font-medium">{p.name}</span>
                {!p.allowed ? (
                  <span className="ml-1 inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                    <Lock className="size-3" aria-hidden /> paid plans
                  </span>
                ) : null}
                <span className="block text-xs text-muted-foreground">{p.tagline}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className={over ? 'text-sm font-medium text-destructive' : 'text-sm text-muted-foreground'} aria-live="polite">
        {runs} run{runs === 1 ? '' : 's'} ({journeyIds.size} journey{journeyIds.size === 1 ? '' : 's'} × {personaIds.size} persona
        {personaIds.size === 1 ? '' : 's'}). {remainingRuns} left this period.
        {over ? (
          <>
            {' '}
            <Link href="/app/settings/billing" className="underline">
              Upgrade for more runs
            </Link>
            .
          </>
        ) : null}
      </p>
      <FormMessage state={state} />
      <SubmitButton disabled={runs === 0 || over} pendingText="Queuing runs…">
        <Play aria-hidden /> Start {runs} run{runs === 1 ? '' : 's'}
      </SubmitButton>
    </form>
  );
}

export function RunTestsDialog(props: Parameters<typeof RunPicker>[0] & { disabledReason?: string | null }) {
  if (props.disabledReason) {
    return (
      <Button disabled title={props.disabledReason}>
        <Play aria-hidden /> Run tests now
      </Button>
    );
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Play aria-hidden /> Run tests now
        </Button>
      </DialogTrigger>
      <DialogContent title="Run tests now" description="Each persona tries each journey in a real browser. Runs take 1–5 minutes each.">
        <RunPicker {...props} />
      </DialogContent>
    </Dialog>
  );
}
