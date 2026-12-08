'use client';

import Link from 'next/link';
import { useActionState, useId } from 'react';
import { DEVICE_PRESETS, INPUT_MODES, INPUT_MODE_LABELS, NETWORK_LABELS, NETWORK_PROFILES } from '@fl/shared';
import { SubmitButton } from '@/components/client';
import { Button } from '@/components/ui/button';
import { Field, FormMessage, Input, Select, Textarea } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';

export interface PersonaValues {
  name: string;
  age: number;
  summary: string;
  techConfidence: number;
  patience: number;
  devicePreset: string;
  network: string;
  cpuSlowdown: number;
  locale: string;
  timezone: string;
  zoomPercent: number;
  inputMode: string;
  traits: string[];
}

export function PersonaForm({ values, save, submitLabel }: { values: PersonaValues; save: (prev: ActionState, formData: FormData) => Promise<ActionState>; submitLabel: string }) {
  const id = useId();
  const [state, action] = useActionState(save, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Field id={`${id}-name`} label="Name" error={fe.name}>
          <Input id={`${id}-name`} name="name" defaultValue={values.name} required maxLength={60} />
        </Field>
        <Field id={`${id}-age`} label="Age" error={fe.age}>
          <Input id={`${id}-age`} name="age" type="number" min={13} max={110} defaultValue={values.age} required />
        </Field>
      </div>
      <Field id={`${id}-summary`} label="Who they are" hint="Background, needs and habits, in a few sentences. The persona thinks and acts from this." error={fe.summary}>
        <Textarea id={`${id}-summary`} name="summary" defaultValue={values.summary} required minLength={10} maxLength={600} rows={3} />
      </Field>
      <Field id={`${id}-traits`} label="Traits" hint="Up to 8, one per line, e.g. “Compares prices” or “Hates creating accounts”." error={fe.traits}>
        <Textarea id={`${id}-traits`} name="traits" defaultValue={values.traits.join('\n')} rows={3} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={`${id}-tech`} label="Tech confidence (1–5)" error={fe.techConfidence}>
          <Input id={`${id}-tech`} name="techConfidence" type="number" min={1} max={5} defaultValue={values.techConfidence} />
        </Field>
        <Field id={`${id}-patience`} label="Patience (3–60)" hint="Friction points before giving up; lower gives up sooner." error={fe.patience}>
          <Input id={`${id}-patience`} name="patience" type="number" min={3} max={60} defaultValue={values.patience} />
        </Field>
        <Field id={`${id}-zoom`} label="Browser zoom (%)" error={fe.zoomPercent}>
          <Input id={`${id}-zoom`} name="zoomPercent" type="number" min={50} max={300} step={5} defaultValue={values.zoomPercent} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={`${id}-device`} label="Device" error={fe.devicePreset}>
          <Select id={`${id}-device`} name="devicePreset" defaultValue={values.devicePreset}>
            {Object.entries(DEVICE_PRESETS).map(([key, d]) => (
              <option key={key} value={key}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${id}-input`} label="Input" error={fe.inputMode}>
          <Select id={`${id}-input`} name="inputMode" defaultValue={values.inputMode}>
            {INPUT_MODES.map((m) => (
              <option key={m} value={m}>
                {INPUT_MODE_LABELS[m]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={`${id}-network`} label="Network" error={fe.network}>
          <Select id={`${id}-network`} name="network" defaultValue={values.network}>
            {NETWORK_PROFILES.map((n) => (
              <option key={n} value={n}>
                {NETWORK_LABELS[n]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={`${id}-cpu`} label="CPU slowdown (1–8×)" error={fe.cpuSlowdown}>
          <Input id={`${id}-cpu`} name="cpuSlowdown" type="number" min={1} max={8} step="0.5" defaultValue={values.cpuSlowdown} />
        </Field>
        <Field id={`${id}-locale`} label="Language and region" hint="e.g. en-GB, de-DE" error={fe.locale}>
          <Input id={`${id}-locale`} name="locale" defaultValue={values.locale} maxLength={20} />
        </Field>
        <Field id={`${id}-tz`} label="Time zone" hint="e.g. Europe/Berlin" error={fe.timezone}>
          <Input id={`${id}-tz`} name="timezone" defaultValue={values.timezone} maxLength={60} />
        </Field>
      </div>
      <FormMessage state={state} />
      {state?.upgradeTo ? (
        <div>
          <Button asChild size="sm" variant="outline">
            <Link href="/app/settings/billing">Upgrade</Link>
          </Button>
        </div>
      ) : null}
      <div>
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
