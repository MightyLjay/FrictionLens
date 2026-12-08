'use server';

import { revalidatePath } from 'next/cache';
import { setFindingStatus } from '@fl/db/services';
import { BulkFindingInputSchema, FINDING_STATUSES, type FindingStatus } from '@fl/shared';
import { actionError, formList, formString, type ActionState } from '@/lib/actions';
import { requireTenant } from '@/lib/session';

export async function setFindingStatusAction(findingId: string, status: FindingStatus, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  if (!FINDING_STATUSES.includes(status)) return;
  await setFindingStatus(ctx, [findingId], status);
  revalidatePath(`/app/findings/${findingId}`);
  revalidatePath('/app/sites', 'layout');
}

export async function bulkFindingsAction(siteId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const input = BulkFindingInputSchema.parse({ findingIds: formList(formData, 'findingIds'), status: formString(formData, 'status') });
    const count = await setFindingStatus(ctx, input.findingIds, input.status);
    revalidatePath(`/app/sites/${siteId}/findings`);
    return { ok: true, message: `${count} finding${count === 1 ? '' : 's'} marked ${input.status.toLowerCase()}.` };
  } catch (err) {
    return actionError(err);
  }
}
