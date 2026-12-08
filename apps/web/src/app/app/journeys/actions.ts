'use server';

import { revalidatePath } from 'next/cache';
import { prisma, scoped } from '@fl/db';
import { archiveJourney, createJourneyFromTemplate, saveJourney, workerStatus } from '@fl/db/services';
import { CRITERIA_TYPES, CriteriaTestInputSchema, journeyTemplate, type CriterionType } from '@fl/shared';
import { getQueue, randomToken, type CriteriaCheckResult } from '@fl/shared/server';
import { actionError, formList, formString, type ActionState } from '@/lib/actions';
import { rateLimit } from '@/lib/rate-limit';
import { requireTenant } from '@/lib/session';

function rulesFrom(formData: FormData) {
  const types = formList(formData, 'ruleType');
  const values = formList(formData, 'ruleValue');
  return types
    .map((type, i) => ({ type: (CRITERIA_TYPES as readonly string[]).includes(type) ? (type as CriterionType) : 'TEXT_VISIBLE', value: values[i] ?? '' }))
    .filter((r) => r.value.trim());
}

export async function saveJourneyAction(siteId: string, journeyId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const journey = await saveJourney(
      ctx,
      siteId,
      {
        name: formString(formData, 'name'),
        goal: formString(formData, 'goal'),
        startPath: formString(formData, 'startPath') || '/',
        successCriteria: rulesFrom(formData),
        stopBeforePayment: formData.get('stopBeforePayment') === 'on',
        maxSteps: formString(formData, 'maxSteps') || 30,
        templateKey: null,
      },
      journeyId,
    );
    revalidatePath(`/app/sites/${siteId}`, 'layout');
    return { ok: true, message: journeyId ? `Saved “${journey.name}”.` : `Added “${journey.name}”.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function addTemplateJourneyAction(siteId: string, key: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const t = journeyTemplate(key);
    const vars = Object.fromEntries((t?.variables ?? []).map((v) => [v.name, formString(formData, `var:${v.name}`)]));
    const journey = await createJourneyFromTemplate(ctx, siteId, key, vars);
    revalidatePath(`/app/sites/${siteId}`, 'layout');
    return { ok: true, message: `Added “${journey.name}”.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function archiveJourneyAction(siteId: string, journeyId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await archiveJourney(ctx, siteId, journeyId);
  revalidatePath(`/app/sites/${siteId}`, 'layout');
}

export type CriteriaTestStart = { jobId: string } | { error: string };
export type CriteriaTestStatus = { state: 'pending' } | { state: 'done'; result: CriteriaCheckResult } | { state: 'failed'; error: string };

/** Queues a browser check of the success rules on one URL of the verified site. */
export async function startCriteriaTestAction(siteId: string, url: string, successCriteria: unknown): Promise<CriteriaTestStart> {
  const { ctx } = await requireTenant();
  const site = await prisma.site.findFirst({ where: scoped(ctx, { id: siteId }), select: { id: true, verifiedAt: true } });
  if (!site) return { error: 'Site not found.' };
  if (!site.verifiedAt) return { error: 'Verify that you own this site first.' };
  const parsed = CriteriaTestInputSchema.safeParse({ url, successCriteria });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the URL and the rules.' };
  const limited = await rateLimit(`criteria-test:${ctx.organizationId}`, 20, 600);
  if (!limited.ok) return { error: 'Too many checks in a short time. Try again in a few minutes.' };
  const worker = await workerStatus();
  if (!worker.online) return { error: 'No worker is running, so the rules cannot be checked right now. Start the worker and try again.' };
  const jobId = `criteria-${randomToken(12)}`;
  try {
    await (await getQueue('browser')).add(
      'criteria-check',
      { kind: 'criteria-check', organizationId: ctx.organizationId, siteId: site.id, url: parsed.data.url, successCriteria: parsed.data.successCriteria },
      { jobId, attempts: 1, removeOnComplete: { age: 3600 }, removeOnFail: { age: 3600 } },
    );
  } catch {
    return { error: 'The job queue is not reachable. Try again in a minute.' };
  }
  return { jobId };
}

export async function criteriaTestStatusAction(jobId: string): Promise<CriteriaTestStatus> {
  const { ctx } = await requireTenant();
  if (!/^criteria-[A-Za-z0-9_-]{8,40}$/.test(jobId)) return { state: 'failed', error: 'Unknown check.' };
  const job = await (await getQueue('browser')).getJob(jobId);
  if (!job || job.data.organizationId !== ctx.organizationId) return { state: 'failed', error: 'Unknown check.' };
  const state = await job.getState();
  if (state === 'completed') return { state: 'done', result: job.returnvalue as CriteriaCheckResult };
  if (state === 'failed') return { state: 'failed', error: job.failedReason || 'The check failed.' };
  return { state: 'pending' };
}
