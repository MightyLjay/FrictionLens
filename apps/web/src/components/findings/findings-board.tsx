'use client';

import { CheckCircle2, EyeOff, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { CATEGORY_LABELS, displayPath, formatRelative, type FindingCategory, type FindingSource, type FindingStatus, type Severity } from '@fl/shared';
import { FindingStatusBadge, SeverityBadge } from '@/components/badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormMessage } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';
import { cn } from '@/lib/utils';

export interface BoardFinding {
  id: string;
  title: string;
  severity: Severity;
  category: FindingCategory;
  status: FindingStatus;
  source: FindingSource;
  regressed: boolean;
  pageUrl: string;
  personasAffected: string[];
  occurrences: number;
  lastSeenAt: string;
}

const COLUMNS: { status: FindingStatus; label: string }[] = [
  { status: 'OPEN', label: 'Open' },
  { status: 'RESOLVED', label: 'Resolved' },
  { status: 'IGNORED', label: 'Ignored' },
];

// Each card has the same three buttons, so the finding's title is added for screen readers,
// after the visible word so that voice control ("click Resolve") still matches.
function StatusButtons({ id, status, title }: { id: string; status: FindingStatus; title: string }) {
  const about = <span className="sr-only">: {title}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {status !== 'RESOLVED' ? (
        <Button type="submit" name="status" value={`RESOLVED:${id}`} size="sm" variant="outline">
          <CheckCircle2 aria-hidden /> Resolve
          {about}
        </Button>
      ) : null}
      {status !== 'IGNORED' ? (
        <Button type="submit" name="status" value={`IGNORED:${id}`} size="sm" variant="ghost">
          <EyeOff aria-hidden /> Ignore
          {about}
        </Button>
      ) : null}
      {status !== 'OPEN' ? (
        <Button type="submit" name="status" value={`OPEN:${id}`} size="sm" variant="ghost">
          <RotateCcw aria-hidden /> Reopen
          {about}
        </Button>
      ) : null}
    </span>
  );
}

export function FindingsBoard({
  findings,
  view,
  bulk,
}: {
  findings: BoardFinding[];
  view: 'table' | 'kanban';
  bulk: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [state, action] = useActionState(async (prev: ActionState, formData: FormData) => {
    // Single-card buttons submit "STATUS:id"; the bulk bar submits a plain status plus the checked ids.
    const raw = String(formData.get('status') ?? '');
    const [status, single] = raw.split(':');
    const fd = new FormData();
    fd.set('status', status ?? '');
    if (single) fd.append('findingIds', single);
    else for (const id of formData.getAll('findingIds')) fd.append('findingIds', String(id));
    const result = await bulk(prev, fd);
    if (result?.ok && !single) setSelected(new Set());
    return result;
  }, null);
  const allSelected = findings.length > 0 && selected.size === findings.length;

  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <form action={action} className="grid gap-3">
      {[...selected].map((id) => (
        <input key={id} type="hidden" name="findingIds" value={id} />
      ))}
      {view === 'table' ? (
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 text-sm lg:top-0" role="toolbar" aria-label="Bulk actions">
          <span className="px-1 text-muted-foreground" aria-live="polite">
            {selected.size} selected
          </span>
          <Button type="submit" name="status" value="RESOLVED" size="sm" variant="outline" disabled={!selected.size}>
            <CheckCircle2 aria-hidden /> Resolve
          </Button>
          <Button type="submit" name="status" value="IGNORED" size="sm" variant="outline" disabled={!selected.size}>
            <EyeOff aria-hidden /> Ignore
          </Button>
          <Button type="submit" name="status" value="OPEN" size="sm" variant="outline" disabled={!selected.size}>
            <RotateCcw aria-hidden /> Reopen
          </Button>
        </div>
      ) : null}
      <FormMessage state={state} />

      {view === 'table' ? (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Select all findings"
                    checked={allSelected}
                    onChange={(e) => setSelected(e.target.checked ? new Set(findings.map((f) => f.id)) : new Set())}
                    className="size-4 accent-primary"
                  />
                </th>
                <th className="px-3 py-2 text-xs font-medium text-muted-foreground">Severity</th>
                <th className="px-3 py-2 text-xs font-medium text-muted-foreground">Finding</th>
                <th className="px-3 py-2 text-xs font-medium text-muted-foreground">Personas</th>
                <th className="px-3 py-2 text-xs font-medium text-muted-foreground">Page</th>
                <th className="px-3 py-2 text-xs font-medium text-muted-foreground">Status</th>
                <th className="px-3 py-2 text-xs font-medium text-muted-foreground">Last seen</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {findings.map((f) => (
                <tr key={f.id} className={cn('hover:bg-muted/40', selected.has(f.id) && 'bg-accent/40')}>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${f.title}`}
                      checked={selected.has(f.id)}
                      onChange={(e) => toggle(f.id, e.target.checked)}
                      className="size-4 accent-primary"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <SeverityBadge severity={f.severity} />
                  </td>
                  <td className="max-w-md px-3 py-2">
                    <Link href={`/app/findings/${f.id}`} className="font-medium hover:underline">
                      {f.title}
                    </Link>
                    <span className="mt-0.5 flex flex-wrap gap-1 text-xs text-muted-foreground">
                      {CATEGORY_LABELS[f.category]}
                      {f.source === 'AI' ? <Badge tone="accent">AI-generated</Badge> : null}
                      <span>· seen {f.occurrences}×</span>
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs">{f.personasAffected.join(', ')}</td>
                  <td className="max-w-[12rem] truncate px-3 py-2 text-xs text-muted-foreground" title={f.pageUrl}>
                    {displayPath(f.pageUrl)}
                  </td>
                  <td className="px-3 py-2">
                    <FindingStatusBadge status={f.status} regressed={f.regressed} />
                  </td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">{formatRelative(f.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((col) => {
            const items = findings.filter((f) => f.status === col.status);
            return (
              <section key={col.status} aria-label={`${col.label} findings`} className="rounded-lg border bg-muted/30 p-3">
                <h2 className="mb-3 flex items-center justify-between text-sm font-semibold">
                  {col.label} <Badge>{items.length}</Badge>
                </h2>
                <ul className="grid gap-2">
                  {items.length === 0 ? <li className="text-xs text-muted-foreground">Nothing here.</li> : null}
                  {items.map((f) => (
                    <li key={f.id} className="grid gap-2 rounded-md border bg-card p-3 text-sm shadow-xs">
                      <span className="flex flex-wrap items-center gap-1">
                        <SeverityBadge severity={f.severity} />
                        {f.regressed ? <Badge tone="critical">Regressed</Badge> : null}
                        {f.source === 'AI' ? <Badge tone="accent">AI</Badge> : null}
                      </span>
                      <Link href={`/app/findings/${f.id}`} className="font-medium hover:underline">
                        {f.title}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {CATEGORY_LABELS[f.category]} · {f.personasAffected.length} persona{f.personasAffected.length === 1 ? '' : 's'} · {displayPath(f.pageUrl)}
                      </span>
                      <StatusButtons id={f.id} status={f.status} title={f.title} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </form>
  );
}
