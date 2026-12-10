'use client';

import { useState } from 'react';
import { HeroReplay } from '@/components/marketing/hero-replay';
import type { ShowcaseRun } from '@/lib/marketing';
import { cn } from '@/lib/utils';

/** The recorded demo's replays: pick a persona and journey in the grid, then step through what they saw. */
export function ShowcaseReplays({ runs, initialId }: { runs: ShowcaseRun[]; initialId?: string }) {
  const [selected, setSelected] = useState(initialId ?? runs[0]?.id ?? '');
  const current = runs.find((r) => r.id === selected) ?? runs[0];
  const personas = [...new Set(runs.map((r) => r.personaName))];
  const journeys = [...new Set(runs.map((r) => r.journeyName))];
  if (!current) return null;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <table className="w-full table-fixed border-separate border-spacing-1 text-sm">
        <caption className="sr-only">Every run in this test. Pick one to watch its replay.</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[22%] p-1 text-left font-medium text-muted-foreground">
              Persona
            </th>
            {journeys.map((j) => (
              <th key={j} scope="col" className="p-1 text-left align-bottom text-xs font-medium text-muted-foreground">
                {j}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {personas.map((persona) => (
            <tr key={persona}>
              <th scope="row" className="truncate p-1 text-left font-medium">
                {persona}
              </th>
              {journeys.map((journey) => {
                const run = runs.find((r) => r.personaName === persona && r.journeyName === journey);
                if (!run) return <td key={journey} />;
                const active = run.id === current.id;
                return (
                  <td key={journey}>
                    <button
                      type="button"
                      onClick={() => setSelected(run.id)}
                      aria-pressed={active}
                      aria-label={`${persona}, ${journey}: ${run.status}`}
                      className={cn(
                        'w-full truncate rounded-md border px-1.5 py-1.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-accent',
                        !active && run.status !== 'Completed' && 'text-destructive',
                      )}
                    >
                      {run.status}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="min-w-0">
        <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
          {current.personaName} tries “{current.journeyName}”: {current.status.toLowerCase()}.
        </p>
        <HeroReplay key={current.id} replay={current.replay} />
      </div>
    </div>
  );
}
