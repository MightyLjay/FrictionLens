'use client';

import Link from 'next/link';
import { useActionState, type ReactNode } from 'react';
import { CopyButton } from '@/components/client';
import { FormMessage } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';
import { cn } from '@/lib/utils';

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function humanize(field: string): string {
  const spaced = field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_.]/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/** Result of a server action: message or error, field errors, an upgrade link and a one-time secret. */
export function ActionResult({ state }: { state: ActionState }) {
  if (!state) return null;
  const fieldErrors = Object.entries(state.fieldErrors ?? {}).flatMap(([field, errors]) => (errors ?? []).map((e) => `${humanize(field)}: ${e}`));
  const secret = typeof state.data?.secret === 'string' ? state.data.secret : null;
  const secretLabel = typeof state.data?.secretLabel === 'string' ? state.data.secretLabel : 'Secret';
  const secretNote = typeof state.data?.secretNote === 'string' ? state.data.secretNote : 'Copy it now. It will not be shown again.';
  return (
    <div className="grid w-full gap-2">
      <FormMessage state={state} />
      {fieldErrors.length ? (
        <ul role="alert" className="list-disc pl-5 text-xs text-destructive">
          {fieldErrors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
      {state.upgradeTo ? (
        <p className="text-sm">
          <Link href="/app/settings/billing" className="font-medium text-primary underline underline-offset-2">
            Compare plans and upgrade
          </Link>
        </p>
      ) : null}
      {secret ? (
        <div className="grid gap-2 rounded-md border border-warning/50 bg-warning/10 p-3">
          <p className="text-sm">
            <span className="font-medium">{secretLabel}.</span> {secretNote}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 rounded bg-muted px-2 py-1 font-mono text-xs break-all">{secret}</code>
            <CopyButton value={secret} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A form bound to a server action that returns ActionState, with the result shown below it. */
export function ActionForm({ action, children, className, inline = false }: { action: FormAction; children: ReactNode; className?: string; inline?: boolean }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={cn(inline ? 'flex flex-wrap items-center gap-2' : 'grid gap-4', className)}>
      {children}
      <ActionResult state={state} />
    </form>
  );
}
