// Shared plumbing for server actions: one result shape for forms (useActionState) and one
// place that turns domain errors into messages a user can act on.
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { LimitError, errorStatus } from '@fl/db';
import { UnsafeTargetError, createLogger } from '@fl/shared/server';

const log = createLogger('web.actions');

export type ActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  upgradeTo?: string;
  data?: Record<string, unknown>;
} | null;

export function actionError(err: unknown): NonNullable<ActionState> {
  unstable_rethrow(err);
  if (err instanceof z.ZodError) {
    return { error: 'Please fix the highlighted fields.', fieldErrors: z.flattenError(err).fieldErrors as Record<string, string[]> };
  }
  if (err instanceof LimitError) return { error: err.message, upgradeTo: err.upgradeTo };
  if (err instanceof UnsafeTargetError) return { error: err.message };
  const status = errorStatus(err);
  if (status < 500 || status === 503) return { error: (err as Error).message };
  log.error({ err }, 'server action failed');
  return { error: 'Something went wrong on our side. Please try again.' };
}

/** Reads checkbox groups and multi-selects. */
export function formList(formData: FormData, name: string): string[] {
  return formData
    .getAll(name)
    .map((v) => String(v).trim())
    .filter(Boolean);
}

export function formString(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === 'string' ? v : '';
}

/** Only same-site relative paths are allowed as post-login destinations. */
export function safeRedirect(value: unknown, fallback = '/app'): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  return value;
}
