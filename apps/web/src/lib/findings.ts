// Findings board filters, shared by the page and the CSV export.
import { prisma, scoped, type Finding, type Prisma, type TenantContext } from '@fl/db';
import { FINDING_CATEGORIES, FINDING_STATUSES, SEVERITIES, SEVERITY_RANK, type FindingCategory, type FindingStatus, type Severity } from '@fl/shared';
import { param } from '@/lib/utils';

export interface FindingFilters {
  status?: FindingStatus;
  severity?: Severity;
  category?: FindingCategory;
  persona?: string;
  page?: string;
}

export function parseFindingFilters(sp: Record<string, string | string[] | undefined>): FindingFilters {
  const pick = <T extends string>(value: string | undefined, allowed: readonly T[]) => (allowed.includes(value as T) ? (value as T) : undefined);
  return {
    status: pick(param(sp.status), FINDING_STATUSES),
    severity: pick(param(sp.severity), SEVERITIES),
    category: pick(param(sp.category), FINDING_CATEGORIES),
    persona: param(sp.persona)?.slice(0, 60) || undefined,
    page: param(sp.page)?.slice(0, 300) || undefined,
  };
}

export function filtersToQuery(f: FindingFilters, extra: Record<string, string | undefined> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export async function findFindings(ctx: TenantContext, siteId: string, f: FindingFilters, opts: { ignoreStatus?: boolean } = {}): Promise<Finding[]> {
  const where: Prisma.FindingWhereInput = scoped(ctx, {
    siteId,
    ...(f.status && !opts.ignoreStatus ? { status: f.status } : {}),
    ...(f.severity ? { severity: f.severity } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.persona ? { personasAffected: { has: f.persona } } : {}),
    ...(f.page ? { pageUrl: { contains: f.page, mode: 'insensitive' as const } } : {}),
  });
  const rows = await prisma.finding.findMany({ where, orderBy: { lastSeenAt: 'desc' }, take: 1000 });
  return rows.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      b.personasAffected.length - a.personasAffected.length ||
      b.occurrences - a.occurrences,
  );
}
