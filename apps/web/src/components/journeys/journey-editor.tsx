'use client';

import { CheckCircle2, FlaskConical, Loader2, Plus, Trash2, XCircle } from 'lucide-react';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { CRITERIA_TYPES, type Criterion, type CriterionType } from '@fl/shared';
import { SubmitButton } from '@/components/client';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, FormMessage, Input, Label, Select, Textarea } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';
import type { CriteriaTestStart, CriteriaTestStatus } from '@/app/app/journeys/actions';

const TYPE_LABELS: Record<CriterionType, string> = {
  URL_CONTAINS: 'Page address contains',
  TEXT_VISIBLE: 'Page shows text',
  ELEMENT_VISIBLE: 'Element is visible (CSS selector)',
};

const PLACEHOLDERS: Record<CriterionType, string> = {
  URL_CONTAINS: '/order-confirmed',
  TEXT_VISIBLE: 'Thanks for your order',
  ELEMENT_VISIBLE: '[data-testid="order-number"]',
};

export interface EditableJourney {
  id: string;
  name: string;
  goal: string;
  startPath: string;
  maxSteps: number;
  stopBeforePayment: boolean;
  successCriteria: Criterion[];
}

function CriteriaTester({
  rules,
  defaultUrl,
  start,
  status,
}: {
  rules: Criterion[];
  defaultUrl: string;
  start: (url: string, rules: Criterion[]) => Promise<CriteriaTestStart>;
  status: (jobId: string) => Promise<CriteriaTestStatus>;
}) {
  const id = useId();
  const [url, setUrl] = useState(defaultUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<CriteriaTestStatus, { state: 'done' }>['result'] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    const started = await start(url, rules.filter((r) => r.value.trim()));
    if ('error' in started) {
      setBusy(false);
      setError(started.error);
      return;
    }
    const begin = Date.now();
    const poll = async () => {
      const s = await status(started.jobId);
      if (s.state === 'pending') {
        if (Date.now() - begin > 90_000) {
          setBusy(false);
          setError('The check is taking too long. Is the worker busy or stopped?');
          return;
        }
        timer.current = setTimeout(poll, 1500);
        return;
      }
      setBusy(false);
      if (s.state === 'failed') setError(s.error);
      else if (s.result.error) setError(s.result.error);
      else setResult(s.result);
    };
    timer.current = setTimeout(poll, 1200);
  }

  return (
    <div className="grid gap-2 rounded-md border border-dashed p-3">
      <Label htmlFor={`${id}-url`} className="flex items-center gap-1.5">
        <FlaskConical className="size-4" aria-hidden /> Test these rules on a page
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input id={`${id}-url`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-site.com/thank-you" aria-describedby={`${id}-help`} />
        <Button type="button" variant="outline" onClick={run} disabled={busy || !url.trim() || !rules.some((r) => r.value.trim())}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {busy ? 'Checking…' : 'Check page'}
        </Button>
      </div>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        A browser opens the page on your verified site and checks each rule, without logging in. Open the page a persona would reach at the goal.
      </p>
      <div role="status" aria-live="polite" className="text-sm">
        {error ? <p className="text-destructive">{error}</p> : null}
        {result ? (
          <div className="grid gap-1">
            <p className={result.matched ? 'font-medium text-success' : 'font-medium text-sev-critical'}>
              {result.matched ? 'The goal would count as reached on this page.' : 'No rule matches on this page.'}
            </p>
            <ul className="grid gap-0.5 text-xs">
              {result.results.map((r, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  {r.matched ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-label="matched" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-label="not matched" />}
                  <span>
                    {TYPE_LABELS[r.type as CriterionType] ?? r.type}: <code className="break-all">{r.value}</code>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Checked {result.finalUrl}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Create or edit a journey: goal, start path, 1–5 success rules and a live rule test. */
export function JourneyEditor({
  journey,
  siteUrl,
  save,
  startTest,
  testStatus,
  submitLabel,
}: {
  journey?: EditableJourney;
  siteUrl: string;
  save: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  startTest: (url: string, rules: Criterion[]) => Promise<CriteriaTestStart>;
  testStatus: (jobId: string) => Promise<CriteriaTestStatus>;
  submitLabel: string;
}) {
  const id = useId();
  const initialRules: Criterion[] = journey?.successCriteria.length ? journey.successCriteria : [{ type: 'URL_CONTAINS', value: '' }];
  const [rules, setRules] = useState<Criterion[]>(initialRules);
  const [state, action] = useActionState(async (prev: ActionState, formData: FormData) => {
    const result = await save(prev, formData);
    // A new journey was added: clear the rules for the next one (the other fields reset with the form).
    if (result?.ok && !journey) setRules([{ type: 'URL_CONTAINS', value: '' }]);
    return result;
  }, null);
  const fe = state?.fieldErrors ?? {};
  const update = (i: number, patch: Partial<Criterion>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-name`} label="Name" error={fe.name}>
          <Input id={`${id}-name`} name="name" defaultValue={journey?.name} required maxLength={80} placeholder="Buy a gift card" />
        </Field>
        <Field id={`${id}-start`} label="Start page" hint="Path on your site where the persona starts" error={fe.startPath}>
          <Input id={`${id}-start`} name="startPath" defaultValue={journey?.startPath ?? '/'} maxLength={300} />
        </Field>
      </div>
      <Field id={`${id}-goal`} label="Goal" hint="Write it the way a customer would think of it. The persona sees only this, not your rules." error={fe.goal}>
        <Textarea id={`${id}-goal`} name="goal" defaultValue={journey?.goal} required maxLength={600} placeholder="Buy a $50 gift card and stop at the payment step." />
      </Field>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Success rules (the goal is reached when any rule matches)</legend>
        {rules.map((r, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[14rem_1fr_auto]">
            <Select aria-label={`Rule ${i + 1} type`} name="ruleType" value={r.type} onChange={(e) => update(i, { type: e.target.value as CriterionType })}>
              {CRITERIA_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
            <Input aria-label={`Rule ${i + 1} value`} name="ruleValue" value={r.value} maxLength={300} placeholder={PLACEHOLDERS[r.type]} onChange={(e) => update(i, { value: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove rule ${i + 1}`} disabled={rules.length === 1} onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        {fe.successCriteria ? <p className="text-xs font-medium text-destructive">{fe.successCriteria[0]}</p> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={rules.length >= 5} onClick={() => setRules((rs) => [...rs, { type: 'TEXT_VISIBLE', value: '' }])}>
            <Plus aria-hidden /> Add rule
          </Button>
          <p className="text-xs text-muted-foreground">
            Text and address rules can be regular expressions written as <code>/pattern/i</code>.
          </p>
        </div>
      </fieldset>

      <CriteriaTester rules={rules} defaultUrl={siteUrl} start={startTest} status={testStatus} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-steps`} label="Step limit" hint="The persona gives up after this many steps (3–60)" error={fe.maxSteps}>
          <Input id={`${id}-steps`} name="maxSteps" type="number" min={3} max={60} defaultValue={journey?.maxSteps ?? 30} />
        </Field>
        <div className="flex items-start gap-2 pt-6">
          <Checkbox id={`${id}-stop`} name="stopBeforePayment" defaultChecked={journey?.stopBeforePayment ?? true} />
          <Label htmlFor={`${id}-stop`} className="leading-snug font-normal">
            Stop before payment. Personas never submit real payments; with this on they stop as soon as a payment form appears.
          </Label>
        </div>
      </div>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
