import Link from 'next/link';
import { RUN_STATUS_LABELS, confusionBand, type RunStatus } from '@fl/shared';
import { cn } from '@/lib/utils';

export interface MatrixCell {
  personaId: string;
  journeyId: string;
  runId: string;
  status: RunStatus;
  avgConfusion: number | null;
}

const STATUS_STYLE: Record<RunStatus, string> = {
  QUEUED: 'border-dashed text-muted-foreground',
  RUNNING: 'border-primary/50 text-foreground',
  COMPLETED: 'text-success',
  ABANDONED: 'text-foreground',
  BLOCKED: 'text-destructive',
  ERROR: 'text-destructive',
  CANCELED: 'text-muted-foreground',
};

function confusionTint(value: number | null): string {
  if (value == null) return 'bg-card';
  const band = confusionBand(value);
  return band === 'high' ? 'bg-sev-critical/15' : band === 'medium' ? 'bg-warning/15' : 'bg-success/10';
}

/** Personas as rows, journeys as columns; each cell is the run's outcome, tinted by confusion. */
export function ResultsMatrix({
  personas,
  journeys,
  cells,
  linkPrefix = '/app/runs/',
  caption,
}: {
  personas: { id: string; name: string; detail?: string }[];
  journeys: { id: string; name: string }[];
  cells: MatrixCell[];
  linkPrefix?: string | null;
  caption?: string;
}) {
  const byKey = new Map(cells.map((c) => [`${c.personaId}:${c.journeyId}`, c]));
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[480px] border-collapse text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="bg-muted/50">
            <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">
              Persona
            </th>
            {journeys.map((j) => (
              <th key={j.id} scope="col" className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                {j.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {personas.map((p) => (
            <tr key={p.id}>
              <th scope="row" className="px-3 py-2 text-left font-medium">
                {p.name}
                {p.detail ? <span className="block text-xs font-normal text-muted-foreground">{p.detail}</span> : null}
              </th>
              {journeys.map((j) => {
                const cell = byKey.get(`${p.id}:${j.id}`);
                if (!cell) {
                  return (
                    <td key={j.id} className="px-3 py-2 text-xs text-muted-foreground">
                      Not run
                    </td>
                  );
                }
                // The persona and journey are added for screen readers around the visible words, so the
                // link's name still contains them and voice control ("click Completed") matches.
                const body = (
                  <span className={cn('flex flex-col rounded-md border px-2 py-1.5', confusionTint(cell.avgConfusion), STATUS_STYLE[cell.status])}>
                    {linkPrefix ? <span className="sr-only">{`${p.name}, ${j.name}: `}</span> : null}
                    <span className="font-medium">{RUN_STATUS_LABELS[cell.status]}</span>
                    <span className="text-xs text-muted-foreground">
                      {cell.avgConfusion == null ? '—' : `Confusion ${cell.avgConfusion.toFixed(1)}/10`}
                    </span>
                    {linkPrefix ? <span className="sr-only">. Open replay</span> : null}
                  </span>
                );
                return (
                  <td key={j.id} className="px-2 py-1.5">
                    {linkPrefix ? (
                      <Link href={`${linkPrefix}${cell.runId}`} className="block rounded-md hover:opacity-90">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
