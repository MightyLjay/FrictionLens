'use client';

import { useActionState, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { SCHEDULE_PRESETS } from '@fl/shared';
import { SubmitButton } from '@/components/client';
import { Checkbox, Field, FormMessage, Input, Label, Select } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';
import type { SchedulePreset } from '@/lib/schedules';

export interface ScheduleDraft {
  name: string;
  preset: SchedulePreset;
  cron: string;
  timezone: string;
  journeyIds: string[];
  personaIds: string[];
  enabled: boolean;
}

const COMMON_ZONES = ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Tokyo', 'Asia/Singapore', 'Australia/Sydney'];

let cachedZones: string[] | null = null;
function supportedZones(): string[] {
  cachedZones ??= typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : COMMON_ZONES;
  return cachedZones;
}
function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
const noSubscription = () => () => {};

/** Schedule editor: preset (daily, weekly, on deploy or custom cron), time zone, journeys and personas. */
export function ScheduleForm({
  draft,
  allowed,
  journeys,
  personas,
  save,
  submitLabel,
}: {
  draft?: ScheduleDraft;
  allowed: { daily: boolean; weekly: boolean; deploy: boolean };
  journeys: { id: string; name: string }[];
  personas: { id: string; name: string; allowed: boolean }[];
  save: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
}) {
  const id = useId();
  const [state, action] = useActionState(save, null);
  const [preset, setPreset] = useState<SchedulePreset>(draft?.preset ?? (allowed.weekly ? 'weekly' : 'deploy'));
  // New schedules default to the browser's time zone (the server renders UTC first).
  const browserZone = useSyncExternalStore(noSubscription, browserTimeZone, () => 'UTC');
  const allZones = useSyncExternalStore(noSubscription, supportedZones, () => COMMON_ZONES);
  const initialZone = draft?.timezone ?? browserZone;
  const zones = useMemo(() => [...new Set(['UTC', initialZone, ...allZones])], [initialZone, allZones]);
  const fe = state?.fieldErrors ?? {};

  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-name`} label="Name" error={fe.name}>
          <Input id={`${id}-name`} name="name" required maxLength={80} defaultValue={draft?.name ?? 'Nightly check'} />
        </Field>
        <Field id={`${id}-preset`} label="When">
          <Select id={`${id}-preset`} name="preset" value={preset} onChange={(e) => setPreset(e.target.value as SchedulePreset)}>
            <option value="daily" disabled={!allowed.daily}>
              {SCHEDULE_PRESETS.daily.label}
              {allowed.daily ? '' : ' (Growth plan)'}
            </option>
            <option value="weekly" disabled={!allowed.weekly}>
              {SCHEDULE_PRESETS.weekly.label}
              {allowed.weekly ? '' : ' (Starter plan)'}
            </option>
            <option value="deploy" disabled={!allowed.deploy}>
              On deploy, through the API{allowed.deploy ? '' : ' (Growth plan)'}
            </option>
            <option value="custom" disabled={!allowed.weekly}>
              Custom cron expression
            </option>
          </Select>
        </Field>
      </div>
      {preset === 'custom' ? (
        <Field id={`${id}-cron`} label="Cron expression" hint="Five fields: minute hour day-of-month month day-of-week. Daily or more often needs the Growth plan." error={fe.cron}>
          <Input id={`${id}-cron`} name="cron" defaultValue={draft?.cron ?? '0 3 * * 1'} required className="font-mono" />
        </Field>
      ) : null}
      {preset !== 'deploy' ? (
        <Field id={`${id}-tz`} label="Time zone" error={fe.timezone}>
          <Select key={initialZone} id={`${id}-tz`} name="timezone" defaultValue={initialZone}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          On-deploy schedules have no timer. When your CI calls the API (or the GitHub Action) without naming journeys or personas, this selection is used.
        </p>
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Journeys</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {journeys.map((j) => (
            <div key={j.id} className="flex items-center gap-2">
              <Checkbox id={`${id}-j-${j.id}`} name="journeyIds" value={j.id} defaultChecked={draft ? draft.journeyIds.includes(j.id) : true} />
              <Label htmlFor={`${id}-j-${j.id}`} className="font-normal">
                {j.name}
              </Label>
            </div>
          ))}
        </div>
        {fe.journeyIds ? <p className="text-xs font-medium text-destructive">{fe.journeyIds[0]}</p> : null}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Personas</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {personas.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <Checkbox id={`${id}-p-${p.id}`} name="personaIds" value={p.id} disabled={!p.allowed} defaultChecked={p.allowed && (draft ? draft.personaIds.includes(p.id) : false)} />
              <Label htmlFor={`${id}-p-${p.id}`} className="font-normal">
                {p.name}
                {p.allowed ? '' : ' (upgrade)'}
              </Label>
            </div>
          ))}
        </div>
        {fe.personaIds ? <p className="text-xs font-medium text-destructive">{fe.personaIds[0]}</p> : null}
      </fieldset>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-enabled`} name="enabled" defaultChecked={draft?.enabled ?? true} />
        <Label htmlFor={`${id}-enabled`} className="font-normal">
          Enabled
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">Each run of the schedule uses one run per persona per journey. If your plan has no runs left, the batch is skipped and admins get an email.</p>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
