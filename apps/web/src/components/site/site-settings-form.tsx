'use client';

import { useActionState, useId } from 'react';
import { REVENUE_AT_RISK_FORMULA, SITE_ENVIRONMENTS, SITE_TYPES } from '@fl/shared';
import { SubmitButton } from '@/components/client';
import { Field, FormMessage, Input, Select, Textarea } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';

export interface SiteSettingsValues {
  name: string;
  environment: string;
  siteType: string;
  monthlyVisitors: number | null;
  conversionRate: number | null;
  averageOrderValue: number | null;
  currency: string;
  country: string;
  allowedDomains: string[];
  verifiedWildcard: string | null;
}

const TYPE_LABELS: Record<string, string> = { ECOMMERCE: 'Online store', SAAS: 'Software (SaaS)', OTHER: 'Other' };
const ENV_LABELS: Record<string, string> = { PRODUCTION: 'Production', STAGING: 'Staging' };

export function SiteSettingsForm({ values, save, readOnly }: { values: SiteSettingsValues; save: (prev: ActionState, formData: FormData) => Promise<ActionState>; readOnly: boolean }) {
  const id = useId();
  const [state, action] = useActionState(save, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-6">
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">General</legend>
        <Field id={`${id}-name`} label="Site name" error={fe.name}>
          <Input id={`${id}-name`} name="name" defaultValue={values.name} required maxLength={80} />
        </Field>
        <Field id={`${id}-type`} label="Site type" error={fe.siteType}>
          <Select id={`${id}-type`} name="siteType" defaultValue={values.siteType}>
            {SITE_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${id}-env`} label="Environment" hint="Staging sites are labelled in reports." error={fe.environment}>
          <Select id={`${id}-env`} name="environment" defaultValue={values.environment}>
            {SITE_ENVIRONMENTS.map((e) => (
              <option key={e} value={e}>
                {ENV_LABELS[e]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${id}-country`} label="Country (2 letters)" hint="Personas expect local prices and formats." error={fe.country}>
          <Input id={`${id}-country`} name="country" defaultValue={values.country} maxLength={2} className="uppercase" />
        </Field>
      </fieldset>

      <fieldset disabled={readOnly} className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Revenue at risk (optional)</legend>
        <p className="text-sm text-muted-foreground">
          Enter all three numbers to see a rough monthly estimate. Formula: {REVENUE_AT_RISK_FORMULA}.
        </p>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field id={`${id}-visitors`} label="Monthly visitors" error={fe.monthlyVisitors}>
            <Input id={`${id}-visitors`} name="monthlyVisitors" type="number" min={0} step={1} defaultValue={values.monthlyVisitors ?? ''} />
          </Field>
          <Field id={`${id}-cr`} label="Conversion rate (%)" error={fe.conversionRate}>
            <Input id={`${id}-cr`} name="conversionRate" type="number" min={0} max={100} step="0.01" defaultValue={values.conversionRate ?? ''} />
          </Field>
          <Field id={`${id}-aov`} label="Average order value" error={fe.averageOrderValue}>
            <Input id={`${id}-aov`} name="averageOrderValue" type="number" min={0} step="0.01" defaultValue={values.averageOrderValue ?? ''} />
          </Field>
          <Field id={`${id}-cur`} label="Currency" error={fe.currency}>
            <Input id={`${id}-cur`} name="currency" defaultValue={values.currency} maxLength={3} className="uppercase" />
          </Field>
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Domains</legend>
        <Field
          id={`${id}-domains`}
          label="Other domains personas may visit"
          hint="One per line, for example a hosted checkout (checkout.stripe.com) or login provider. Personas never leave your site for anything else."
          error={fe.allowedDomains}
        >
          <Textarea id={`${id}-domains`} name="allowedDomains" defaultValue={values.allowedDomains.join('\n')} rows={3} />
        </Field>
        <Field
          id={`${id}-wildcard`}
          label="Preview deployments (wildcard)"
          hint="For example *.preview.example.com, so CI can test preview URLs. Changing it asks you to verify ownership again with a DNS TXT record."
          error={fe.verifiedWildcard}
        >
          <Input id={`${id}-wildcard`} name="verifiedWildcard" defaultValue={values.verifiedWildcard ?? ''} placeholder="*.preview.example.com" />
        </Field>
      </fieldset>
      <FormMessage state={state} />
      {readOnly ? (
        <p className="text-sm text-muted-foreground">Only owners and admins can change site settings.</p>
      ) : (
        <div>
          <SubmitButton pendingText="Saving…">Save settings</SubmitButton>
        </div>
      )}
    </form>
  );
}
