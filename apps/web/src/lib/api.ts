// Plumbing for the public REST API (/api/v1, section 10): bearer API keys, 60 requests per
// minute per key, the plan's `api` feature, and one JSON error shape:
// { "error": { "code": "...", "message": "...", "details"?: ... } }.
import { z } from 'zod';
import { errorStatus, LimitError, prisma, type Finding } from '@fl/db';
import { authenticateApiKey, type ApiKeyAuth } from '@fl/db/services';
import { cheapestPlanWith, getPlanLimits, isRunFinished, planHasFeature, SEVERITIES, type Severity } from '@fl/shared';
import { appUrl, bearerToken, createLogger, UnsafeTargetError } from '@fl/shared/server';
import { rateLimit } from './rate-limit';

const log = createLogger('web.api');

export const API_RATE_LIMIT_PER_MINUTE = 60;
const MAX_BODY_BYTES = 64 * 1024;

const STATUS_CODES: Record<number, string> = {
  400: 'invalid_request',
  401: 'unauthorized',
  402: 'plan_limit_reached',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  429: 'rate_limited',
  503: 'unavailable',
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiResult {
  status?: number;
  body: unknown;
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

function errorBody(code: string, message: string, details?: unknown) {
  return { error: { code, message, ...(details === undefined ? {} : { details }) } };
}

export function apiError(err: unknown): { status: number; body: unknown } {
  if (err instanceof ApiError) return { status: err.status, body: errorBody(err.code, err.message, err.details) };
  if (err instanceof z.ZodError) {
    return { status: 400, body: errorBody('invalid_request', 'The request is not valid.', z.flattenError(err)) };
  }
  if (err instanceof UnsafeTargetError) return { status: 400, body: errorBody('invalid_request', err.message) };
  const status = errorStatus(err);
  if (status < 500 || status === 503) {
    const details = err instanceof LimitError && err.upgradeTo ? { upgradeTo: err.upgradeTo } : undefined;
    return { status, body: errorBody(STATUS_CODES[status] ?? 'error', (err as Error).message, details) };
  }
  log.error({ err }, 'API request failed');
  return { status: 500, body: errorBody('internal_error', 'Something went wrong on our side. Please try again.') };
}

/** Authenticates the bearer key, applies the rate limit and plan check, then runs `handler`. */
export async function withApiKey(req: Request, handler: (auth: ApiKeyAuth) => Promise<ApiResult>): Promise<Response> {
  const token = bearerToken(req.headers.get('authorization'));
  const challenge = { 'www-authenticate': 'Bearer realm="FrictionLens API"' };
  if (!token) return json(errorBody('unauthorized', 'Send your API key as "Authorization: Bearer fl_...".'), 401, challenge);

  let auth: ApiKeyAuth | null;
  try {
    auth = await authenticateApiKey(token);
  } catch (err) {
    const { status, body } = apiError(err);
    return json(body, status);
  }
  if (!auth) return json(errorBody('unauthorized', 'This API key is not valid. It may have been revoked.'), 401, challenge);

  const limit = await rateLimit(`api:${auth.apiKey.id}`, API_RATE_LIMIT_PER_MINUTE, 60);
  const rateHeaders = {
    'x-ratelimit-limit': String(API_RATE_LIMIT_PER_MINUTE),
    'x-ratelimit-remaining': String(limit.remaining),
    'x-ratelimit-reset': String(Math.ceil(limit.resetAt.getTime() / 1000)),
  };
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
    return json(errorBody('rate_limited', `Too many requests. The limit is ${API_RATE_LIMIT_PER_MINUTE} per minute per key.`), 429, {
      ...rateHeaders,
      'retry-after': String(retryAfter),
    });
  }
  if (!planHasFeature(auth.org.plan, 'api')) {
    const plan = getPlanLimits(cheapestPlanWith('api'));
    return json(
      errorBody('plan_upgrade_required', `The REST API is included from the ${plan.name} plan. Your organization is on ${getPlanLimits(auth.org.plan).name}.`, {
        upgradeTo: plan.plan,
      }),
      403,
      rateHeaders,
    );
  }

  try {
    const result = await handler(auth);
    return json(result.body, result.status ?? 200, rateHeaders);
  } catch (err) {
    const { status, body } = apiError(err);
    return json(body, status, rateHeaders);
  }
}

/** Parses a JSON request body (an empty body counts as {}). */
export async function readJson(req: Request): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) throw new ApiError(413, 'payload_too_large', 'The request body is too large.');
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new ApiError(413, 'payload_too_large', 'The request body is too large.');
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, 'invalid_json', 'The request body is not valid JSON.');
  }
}

/** Ids are cuids; anything else cannot exist, so it is a 404 without a database query. */
export function assertId(value: string, what: string): string {
  if (!/^[a-z0-9]{10,40}$/i.test(value)) throw new ApiError(404, 'not_found', `${what} not found.`);
  return value;
}

// ---------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------

export function findingResource(f: Finding) {
  return {
    id: f.id,
    siteId: f.siteId,
    title: f.title,
    description: f.description,
    category: f.category,
    severity: f.severity,
    source: f.source,
    status: f.status,
    regressed: f.regressed,
    pageUrl: f.pageUrl,
    personasAffected: f.personasAffected,
    occurrences: f.occurrences,
    suggestedFix: f.suggestedFix,
    firstSeenAt: f.firstSeenAt.toISOString(),
    lastSeenAt: f.lastSeenAt.toISOString(),
    resolvedAt: f.resolvedAt?.toISOString() ?? null,
    url: appUrl(`/app/findings/${f.id}`),
  };
}

function severityCounts(rows: { severity: Severity }[]) {
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
  for (const r of rows) bySeverity[r.severity]++;
  return { total: rows.length, bySeverity };
}

/** A batch with run counts, new and regressed findings, and its report once built. */
export async function batchResource(organizationId: string, batchId: string) {
  const batch = await prisma.testBatch.findFirst({
    where: { id: batchId, organizationId },
    include: { report: true, site: { select: { id: true, name: true, baseUrl: true } } },
  });
  if (!batch) throw new ApiError(404, 'not_found', 'Batch not found.');
  const [runs, created, regressions] = await Promise.all([
    prisma.run.findMany({ where: { batchId: batch.id }, select: { status: true } }),
    prisma.finding.findMany({ where: { organizationId, firstBatchId: batch.id }, select: { severity: true } }),
    prisma.findingOccurrence.findMany({
      where: { batchId: batch.id, wasRegression: true },
      select: { findingId: true, severity: true },
      distinct: ['findingId'],
    }),
  ]);
  const byStatus: Record<string, number> = {};
  for (const r of runs) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  const report = batch.report;
  return {
    id: batch.id,
    siteId: batch.siteId,
    site: { id: batch.site.id, name: batch.site.name, url: batch.site.baseUrl },
    status: batch.status,
    finished: ['COMPLETED', 'FAILED', 'CANCELED'].includes(batch.status),
    triggeredBy: batch.triggeredBy,
    commitSha: batch.commitSha,
    targetUrl: batch.targetUrlOverride ?? batch.site.baseUrl,
    createdAt: batch.createdAt.toISOString(),
    startedAt: batch.startedAt?.toISOString() ?? null,
    finishedAt: batch.finishedAt?.toISOString() ?? null,
    runs: {
      total: runs.length,
      finished: runs.filter((r) => isRunFinished(r.status)).length,
      byStatus,
    },
    newFindings: severityCounts(created),
    regressedFindings: severityCounts(regressions),
    report: report
      ? {
          id: report.id,
          url: appUrl(`/app/reports/${report.id}`),
          shareUrl: appUrl(`/r/${report.shareToken}`),
          healthScore: report.healthScore,
          frictionScore: report.frictionScore,
          journeySuccessRate: report.journeySuccessRate,
          estimatedMonthlyRevenueAtRisk: report.estimatedMonthlyRevenueAtRisk,
          executiveSummary: report.executiveSummary,
          createdAt: report.createdAt.toISOString(),
        }
      : null,
    links: {
      self: appUrl(`/api/v1/batches/${batch.id}`),
      dashboard: appUrl(`/app/sites/${batch.siteId}/runs`),
    },
  };
}
