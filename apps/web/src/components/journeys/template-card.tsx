'use client';

import { Plus } from 'lucide-react';
import { useActionState, useId } from 'react';
import { SubmitButton } from '@/components/client';
import { Badge } from '@/components/ui/badge';
import { FormMessage, Input, Label } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';

export interface TemplateSummary {
  key: string;
  name: string;
  description: string;
  variables: { name: string; label: string; example: string }[];
  needsCredentials: boolean;
  added: boolean;
}

/** One journey template with its variables, added to the site in one click. */
export function TemplateCard({ template, add }: { template: TemplateSummary; add: (prev: ActionState, formData: FormData) => Promise<ActionState> }) {
  const id = useId();
  const [state, action] = useActionState(add, null);
  const repeatable = template.variables.length > 0;
  return (
    <form action={action} className="grid content-between gap-3 rounded-lg border bg-card p-4">
      <div>
        <h3 className="flex flex-wrap items-center gap-2 font-medium">
          {template.name}
          {template.added && !repeatable ? <Badge tone="success">Added</Badge> : null}
          {template.needsCredentials ? <Badge tone="warning">Needs a test account</Badge> : null}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{template.description}</p>
      </div>
      {template.variables.map((v) => (
        <div key={v.name} className="grid gap-1">
          <Label htmlFor={`${id}-${v.name}`}>{v.label}</Label>
          <Input id={`${id}-${v.name}`} name={`var:${v.name}`} placeholder={v.example} required maxLength={100} />
        </div>
      ))}
      <FormMessage state={state} />
      <div>
        <SubmitButton variant="outline" size="sm" disabled={template.added && !repeatable} pendingText="Adding…">
          <Plus aria-hidden /> Add journey
        </SubmitButton>
      </div>
    </form>
  );
}
