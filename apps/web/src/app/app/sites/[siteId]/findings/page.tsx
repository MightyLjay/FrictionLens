import { Download, Kanban, ListChecks, Table2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma, scopedOrBuiltIn } from '@fl/db';
import { CATEGORY_LABELS, FINDING_CATEGORIES, FINDING_STATUSES, FINDING_STATUS_LABELS, SEVERITIES, SEVERITY_LABELS } from '@fl/shared';
import { EmptyState, PageHeader } from '@/components/common';
import { FindingsBoard, type BoardFinding } from '@/components/findings/findings-board';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/field';
import { getSite } from '@/lib/data';
import { filtersToQuery, findFindings, parseFindingFilters } from '@/lib/findings';
import { requireTenant } from '@/lib/session';
import { cn, param, type SearchParams } from '@/lib/utils';
import { bulkFindingsAction } from '../../../findings/actions';

export const metadata: Metadata = { title: 'Findings' };

export default async function FindingsPage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: SearchParams }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  const sp = await searchParams;
  const view = param(sp.view) === 'kanban' ? 'kanban' : 'table';
  const filters = parseFindingFilters(sp);
  // The table defaults to open findings; the Kanban board always shows every status column.
  const statusFilter = view === 'table' && !param(sp.status) ? 'OPEN' : filters.status;
  const effective = { ...filters, status: statusFilter };

  const [findings, personas, totalCount] = await Promise.all([
    findFindings(ctx, site.id, effective, { ignoreStatus: view === 'kanban' }),
    prisma.persona.findMany({ where: scopedOrBuiltIn(ctx), select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.finding.count({ where: { organizationId: ctx.organizationId, siteId: site.id } }),
  ]);
  const rows: BoardFinding[] = findings.map((f) => ({
    id: f.id,
    title: f.title,
    severity: f.severity,
    category: f.category,
    status: f.status,
    source: f.source,
    regressed: f.regressed,
    pageUrl: f.pageUrl,
    personasAffected: f.personasAffected,
    occurrences: f.occurrences,
    lastSeenAt: f.lastSeenAt.toISOString(),
  }));
  const base = `/app/sites/${site.id}/findings`;
  const viewHref = (v: 'table' | 'kanban') => `${base}${filtersToQuery({ ...filters, status: v === 'kanban' ? undefined : filters.status }, { view: v === 'kanban' ? 'kanban' : undefined })}`;
  const exportHref = `${base}/export${filtersToQuery(effective, view === 'kanban' ? { all: '1' } : {})}`;
  const filtered = Boolean(filters.severity || filters.category || filters.persona || filters.page || filters.status);

  return (
    <>
      <PageHeader
        title="Findings"
        description="Every problem the personas ran into, merged across runs. Resolve a finding once it is fixed; if it shows up again it is marked regressed."
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-md border p-0.5" role="group" aria-label="View">
              <Link
                href={viewHref('table')}
                aria-current={view === 'table' ? 'page' : undefined}
                className={cn('flex items-center gap-1 rounded px-2.5 py-1 text-sm', view === 'table' ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                <Table2 className="size-4" aria-hidden /> Table
              </Link>
              <Link
                href={viewHref('kanban')}
                aria-current={view === 'kanban' ? 'page' : undefined}
                className={cn('flex items-center gap-1 rounded px-2.5 py-1 text-sm', view === 'kanban' ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                <Kanban className="size-4" aria-hidden /> Kanban
              </Link>
            </div>
            <Button asChild variant="outline" size="sm">
              <a href={exportHref} download>
                <Download aria-hidden /> Export CSV
              </a>
            </Button>
          </div>
        }
      />

      <form method="get" className="mb-4 grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
        {view === 'kanban' ? <input type="hidden" name="view" value="kanban" /> : null}
        <div className="grid gap-1">
          <Label htmlFor="f-severity">Severity</Label>
          <Select id="f-severity" name="severity" defaultValue={filters.severity ?? ''}>
            <option value="">All severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-category">Category</Label>
          <Select id="f-category" name="category" defaultValue={filters.category ?? ''}>
            <option value="">All categories</option>
            {FINDING_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-persona">Persona</Label>
          <Select id="f-persona" name="persona" defaultValue={filters.persona ?? ''}>
            <option value="">All personas</option>
            {personas.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="f-page">Page contains</Label>
          <Input id="f-page" name="page" placeholder="/checkout" defaultValue={filters.page ?? ''} />
        </div>
        {view === 'table' ? (
          <div className="grid gap-1">
            <Label htmlFor="f-status">Status</Label>
            <Select id="f-status" name="status" defaultValue={statusFilter ?? ''}>
              {FINDING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {FINDING_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <div className="hidden lg:block" />
        )}
        <div className="flex gap-2">
          <Button type="submit">Filter</Button>
          <Button asChild variant="ghost">
            <Link href={view === 'kanban' ? `${base}?view=kanban` : base}>Reset</Link>
          </Button>
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title={totalCount === 0 ? 'No findings yet' : 'Nothing matches'}>
          {totalCount === 0
            ? 'Findings appear here after the first test batch finishes. Run tests from the site overview.'
            : filtered
              ? 'Try clearing the filters.'
              : 'No open findings. Nice work.'}
        </EmptyState>
      ) : (
        <FindingsBoard findings={rows} view={view} bulk={bulkFindingsAction.bind(null, site.id)} />
      )}
    </>
  );
}
