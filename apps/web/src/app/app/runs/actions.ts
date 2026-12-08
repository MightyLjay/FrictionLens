'use server';

import { revalidatePath } from 'next/cache';
import { cancelBatch, cancelRun, retryRun } from '@fl/db/services';
import { actionError, type ActionState } from '@/lib/actions';
import { requireTenant } from '@/lib/session';

export async function retryRunAction(runId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    await retryRun(ctx, runId);
    revalidatePath(`/app/runs/${runId}`);
    return { ok: true, message: 'Queued again. The replay updates as the new attempt runs.' };
  } catch (err) {
    return actionError(err);
  }
}

export async function cancelRunAction(runId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    await cancelRun(ctx, runId);
    revalidatePath(`/app/runs/${runId}`);
    return { ok: true, message: 'Run canceled.' };
  } catch (err) {
    return actionError(err);
  }
}

export async function cancelBatchAction(batchId: string, siteId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await cancelBatch(ctx, batchId);
  revalidatePath(`/app/sites/${siteId}/runs`);
}
