import { Archive, Lock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { Persona } from '@fl/db';
import { devicePresetKey } from '@fl/db/services';
import { INPUT_MODE_LABELS, NETWORK_LABELS, canCreateCustomPersona, canUsePersona, describeDevice, getPlanLimits, type DeviceProfile } from '@fl/shared';
import { ConfirmSubmit } from '@/components/client';
import { Notice, PageHeader, PersonaAvatar } from '@/components/common';
import { PersonaForm, type PersonaValues } from '@/components/personas/persona-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { personaOptions } from '@/lib/data';
import { personaColor, personaTagline } from '@/lib/personas';
import { requireTenant } from '@/lib/session';
import { archivePersonaAction, savePersonaAction } from './actions';

export const metadata: Metadata = { title: 'Personas' };

function valuesOf(p: Persona, rename?: string): PersonaValues {
  return {
    name: rename ?? p.name,
    age: p.age,
    summary: p.summary,
    techConfidence: p.techConfidence,
    patience: p.patience,
    devicePreset: devicePresetKey(p.deviceProfile),
    network: p.network,
    cpuSlowdown: p.cpuSlowdown,
    locale: p.locale,
    timezone: p.timezone,
    zoomPercent: p.zoomPercent,
    inputMode: p.inputMode,
    traits: p.traits,
  };
}

function PersonaFacts({ p }: { p: Persona }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-1">
      <li>
        <Badge>{describeDevice({ deviceProfile: p.deviceProfile as unknown as DeviceProfile, zoomPercent: p.zoomPercent })}</Badge>
      </li>
      <li>
        <Badge>{INPUT_MODE_LABELS[p.inputMode]}</Badge>
      </li>
      {p.network !== 'NONE' ? (
        <li>
          <Badge>{NETWORK_LABELS[p.network]}</Badge>
        </li>
      ) : null}
      {p.cpuSlowdown > 1 ? (
        <li>
          <Badge>{p.cpuSlowdown}× slower CPU</Badge>
        </li>
      ) : null}
      {p.locale !== 'en-US' ? (
        <li>
          <Badge>{p.locale}</Badge>
        </li>
      ) : null}
    </ul>
  );
}

export default async function PersonasPage() {
  const { ctx, org } = await requireTenant();
  const options = await personaOptions(ctx, org.plan);
  const builtIn = options.filter((o) => o.persona.isBuiltIn).map((o) => o.persona);
  const custom = options.filter((o) => !o.persona.isBuiltIn).map((o) => o.persona);
  const limits = getPlanLimits(org.plan);
  const canCreate = canCreateCustomPersona(org.plan, custom.length);
  const blank: PersonaValues = {
    name: '',
    age: 35,
    summary: '',
    techConfidence: 3,
    patience: 20,
    devicePreset: 'desktop-1366',
    network: 'FAST_4G',
    cpuSlowdown: 1,
    locale: 'en-US',
    timezone: 'America/New_York',
    zoomPercent: 100,
    inputMode: 'MOUSE',
    traits: [],
  };

  return (
    <>
      <PageHeader
        title="Personas"
        description="Each persona is an AI shopper with a background, a device, a way of using it and a limited amount of patience."
      />

      {limits.customPersonas === 0 ? (
        <Notice
          className="mb-6"
          title={`Custom personas are not included in the ${limits.name} plan`}
          action={
            <Button asChild size="sm">
              <Link href="/app/settings/billing">See plans</Link>
            </Button>
          }
        >
          Growth includes 10 custom personas and Agency unlimited. You can still use the built-in personas below.
        </Notice>
      ) : null}

      <section aria-labelledby="built-in">
        <h2 id="built-in" className="mb-3 text-lg font-semibold">
          Built-in personas
        </h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {builtIn.map((p) => {
            const allowed = canUsePersona(org.plan, p);
            return (
              <Card key={p.id} className="flex flex-col">
                <CardHeader className="flex-row items-start gap-3">
                  <PersonaAvatar name={p.name} color={personaColor(p)} size="lg" />
                  <div className="min-w-0">
                    <CardTitle as="h3" className="flex flex-wrap items-center gap-2">
                      {p.name}
                      {allowed ? null : (
                        <Badge tone="warning">
                          <Lock aria-hidden /> Paid plans
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription>{personaTagline(p)}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <p className="text-sm">{p.summary}</p>
                  <PersonaFacts p={p} />
                  {p.traits.length ? <p className="text-xs text-muted-foreground">{p.traits.join(' · ')}</p> : null}
                  {canCreate ? (
                    <details className="mt-auto">
                      <summary className="cursor-pointer text-sm font-medium text-primary">Use as a template</summary>
                      <div className="mt-3">
                        <PersonaForm values={valuesOf(p, `${p.name} (custom)`)} save={savePersonaAction.bind(null, null, p.id)} submitLabel="Create persona" />
                      </div>
                    </details>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="custom" className="mt-10">
        <h2 id="custom" className="mb-1 text-lg font-semibold">
          Your personas
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">
          {limits.customPersonas === Infinity
            ? `${custom.length} custom persona${custom.length === 1 ? '' : 's'}.`
            : `${custom.length} of ${limits.customPersonas} custom personas used.`}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {custom.map((p) => (
            <Card key={p.id}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <PersonaAvatar name={p.name} color={personaColor(p)} />
                  <div className="min-w-0">
                    <CardTitle as="h3">{p.name}</CardTitle>
                    <CardDescription>{personaTagline(p)}</CardDescription>
                  </div>
                </div>
                <form action={archivePersonaAction.bind(null, p.id)}>
                  <ConfirmSubmit variant="ghost" size="sm" message={`Archive ${p.name}? Past runs keep them; schedules stop using them.`}>
                    <Archive aria-hidden /> Archive
                  </ConfirmSubmit>
                </form>
              </CardHeader>
              <CardContent className="grid gap-3">
                <PersonaFacts p={p} />
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-primary">Edit</summary>
                  <div className="mt-3">
                    <PersonaForm values={valuesOf(p)} save={savePersonaAction.bind(null, p.id, null)} submitLabel="Save persona" />
                  </div>
                </details>
              </CardContent>
            </Card>
          ))}
        </div>
        {canCreate ? (
          <Card className="mt-6">
            <CardHeader>
              <CardTitle as="h3">New persona from scratch</CardTitle>
              <CardDescription>Or open “Use as a template” on a built-in persona to start from theirs.</CardDescription>
            </CardHeader>
            <CardContent>
              <PersonaForm values={blank} save={savePersonaAction.bind(null, null, null)} submitLabel="Create persona" />
            </CardContent>
          </Card>
        ) : limits.customPersonas > 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">You have used every custom persona in your plan. Archive one or upgrade to add more.</p>
        ) : null}
      </section>
    </>
  );
}
