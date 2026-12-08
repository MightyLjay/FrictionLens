'use client';

import { useActionState, useId, useState } from 'react';
import { SubmitButton } from '@/components/client';
import { ActionResult } from '@/components/settings/action-form';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';

export interface CredentialValues {
  siteId: string;
  label: string;
  kind: 'ACCOUNT' | 'TEST_CARD';
  username: string;
  notes: string;
}

export function CredentialForm({
  sites,
  values,
  editing,
  save,
  submitLabel,
}: {
  sites: { id: string; name: string }[];
  values: CredentialValues;
  editing: boolean;
  save: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
}) {
  const id = useId();
  const [kind, setKind] = useState<CredentialValues['kind']>(values.kind);
  const [state, action] = useActionState(save, null);
  const fe = state?.fieldErrors ?? {};
  const card = kind === 'TEST_CARD';
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-site`} label="Site" error={fe.siteId}>
          <Select id={`${id}-site`} name="siteId" defaultValue={values.siteId} required>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${id}-kind`} label="Type" error={fe.kind}>
          <Select id={`${id}-kind`} name="kind" value={kind} onChange={(e) => setKind(e.target.value as CredentialValues['kind'])}>
            <option value="ACCOUNT">Test account (login)</option>
            <option value="TEST_CARD">Test payment card</option>
          </Select>
        </Field>
      </div>
      <Field id={`${id}-label`} label="Label" hint={card ? 'For example “Stripe test Visa”.' : 'For example “Returning customer” or “Admin user”.'} error={fe.label}>
        <Input id={`${id}-label`} name="label" defaultValue={values.label} required maxLength={80} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-username`} label={card ? 'Card number' : 'Email or username'} error={fe.username}>
          <Input
            id={`${id}-username`}
            name="username"
            defaultValue={values.username}
            required
            maxLength={200}
            autoComplete="off"
            inputMode={card ? 'numeric' : undefined}
            placeholder={card ? '4242 4242 4242 4242' : 'tester@example.com'}
          />
        </Field>
        <Field
          id={`${id}-password`}
          label={card ? 'Expiry and CVC' : 'Password'}
          hint={editing ? 'Leave empty to keep the saved value.' : card ? 'Separated by a comma, e.g. “12/34, 123”.' : undefined}
          error={fe.password}
        >
          <Input
            id={`${id}-password`}
            name="password"
            type={card ? 'text' : 'password'}
            required={!editing}
            maxLength={500}
            autoComplete="new-password"
            placeholder={card ? '12/34, 123' : undefined}
          />
        </Field>
      </div>
      <Field id={`${id}-notes`} label="Notes for the tester (optional)" hint="Anything a person would need, e.g. “Use the second store” or “2FA is off for this account”." error={fe.notes}>
        <Textarea id={`${id}-notes`} name="notes" defaultValue={values.notes} maxLength={500} rows={2} />
      </Field>
      {card ? (
        <p className="text-xs text-muted-foreground">
          Only use your payment provider&apos;s published test card numbers with a test-mode checkout. Never save a real card. Journeys stop before payment unless you turn that
          off for a journey.
        </p>
      ) : null}
      <div>
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
      <ActionResult state={state} />
    </form>
  );
}
