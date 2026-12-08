'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/client';
import { Field, FormMessage, Input, Select } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';

export function NewSiteForm({
  action,
  demoShopUrl,
  submitLabel = 'Add site',
  hidden,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  demoShopUrl?: string | null;
  submitLabel?: string;
  hidden?: Record<string, string>;
}) {
  const [state, formAction] = useActionState(action, null);
  const fe = state?.fieldErrors;
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Field id="baseUrl" label="Website URL" error={fe?.baseUrl} hint="The home page of the site to test, for example https://shop.example.com">
        <Input id="baseUrl" name="baseUrl" type="url" inputMode="url" required placeholder="https://shop.example.com" aria-invalid={!!fe?.baseUrl} />
      </Field>
      <Field id="name" label="Name" error={fe?.name}>
        <Input id="name" name="name" required placeholder="My shop" aria-invalid={!!fe?.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="siteType" label="Type of site" hint="Picks sensible default journeys.">
          <Select id="siteType" name="siteType" defaultValue="ECOMMERCE">
            <option value="ECOMMERCE">Online shop</option>
            <option value="SAAS">SaaS / web app</option>
            <option value="OTHER">Other</option>
          </Select>
        </Field>
        <Field id="environment" label="Environment" hint="Payment test mode is allowed only on staging.">
          <Select id="environment" name="environment" defaultValue="PRODUCTION">
            <option value="PRODUCTION">Production</option>
            <option value="STAGING">Staging</option>
          </Select>
        </Field>
      </div>
      {demoShopUrl ? (
        <p className="text-xs text-muted-foreground">
          Just trying it out? Use the bundled demo shop: <code className="rounded bg-muted px-1">{demoShopUrl}</code>
        </p>
      ) : null}
      <FormMessage state={fe ? null : state} />
      <div>
        <SubmitButton pendingText="Adding…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
