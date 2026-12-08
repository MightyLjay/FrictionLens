import { CalendarClock, Pause, Play, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma, scoped } from '@fl/db';
import { SCHEDULE_PRESETS, canUseScheduleCadence, formatDateTime, getPlanLimits } from '@fl/shared';
import { appUrl } from '@fl/shared/server';
import { ConfirmSubmit, SubmitButton } from '@/components/client';
import { EmptyState, Notice, PageHeader } from '@/components/common';
import { ScheduleForm } from '@/components/schedules/schedule-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSite, personaOptions, siteJourneys } from '@/lib/data';
import { presetFor } from '@/lib/schedules';
import { requireTenant } from '@/lib/session';
import { deleteScheduleAction, saveScheduleAction, toggleScheduleAction } from '../../../schedules/actions';

export const metadata: Metadata = { title: 'Schedules' };

export default async function SchedulesPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { ctx, org } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  const [schedules, journeys, options] = await Promise.all([
    prisma.schedule.findMany({ where: scoped(ctx, { siteId: site.id }), orderBy: { createdAt: 'asc' } }),
    siteJourneys(ctx, site.id),
    personaOptions(ctx, org.plan),
  ]);
  const allowed = {
    daily: canUseScheduleCadence(org.plan, 'DAILY'),
    weekly: canUseScheduleCadence(org.plan, 'WEEKLY'),
    deploy: canUseScheduleCadence(org.plan, 'DEPLOY'),
  };
  const anyAllowed = allowed.daily || allowed.weekly || allowed.deploy;
  const journeyNames = new Map(journeys.map((j) => [j.id, j.name]));
  const personaNames = new Map(options.map((o) => [o.persona.id, o.persona.name]));
  const pickJourneys = journeys.map((j) => ({ id: j.id, name: j.name }));
  const pickPersonas = options.map((o) => ({ id: o.persona.id, name: o.persona.name, allowed: o.allowed }));

  return (
    <>
      <PageHeader title="Schedules" description="Run the same journeys and personas automatically, and get alerts when something new breaks." />

      {!anyAllowed ? (
        <Notice
          tone="info"
          className="mb-6"
          title={`Schedules are not included in the ${getPlanLimits(org.plan).name} plan`}
          action={
            <Button asChild size="sm">
              <Link href="/app/settings/billing">See plans</Link>
            </Button>
          }
        >
          Starter adds a weekly schedule; Growth adds daily runs and runs on every deploy.
        </Notice>
      ) : null}

      <section aria-labelledby="list" className="grid gap-4">
        <h2 id="list" className="sr-only">
          Schedules
        </h2>
        {schedules.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No schedules yet">
            {anyAllowed ? 'Create one below.' : 'Upgrade to schedule tests.'}
          </EmptyState>
        ) : (
          schedules.map((s) => {
            const preset = presetFor(s.trigger, s.cron);
            const when =
              preset === 'deploy'
                ? 'On deploy, through the API'
                : preset === 'custom'
                  ? `Cron ${s.cron} (${s.timezone})`
                  : `${SCHEDULE_PRESETS[preset].label} (${s.timezone})`;
            return (
              <Card key={s.id}>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <CardTitle as="h3" className="flex flex-wrap items-center gap-2">
                      {s.name} {s.enabled ? <Badge tone="success">On</Badge> : <Badge>Paused</Badge>}
                    </CardTitle>
                    <CardDescription>{when}</CardDescription>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {s.journeyIds.map((id) => journeyNames.get(id) ?? 'Archived journey').join(', ') || 'No journeys'} ·{' '}
                      {s.personaIds.map((id) => personaNames.get(id) ?? 'Archived persona').join(', ') || 'No personas'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.trigger === 'CRON' ? `Next run: ${s.enabled && s.nextRunAt ? formatDateTime(s.nextRunAt, s.timezone) : '—'} · ` : ''}
                      Last run: {s.lastRunAt ? formatDateTime(s.lastRunAt) : 'never'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <form action={toggleScheduleAction.bind(null, site.id, s.id, !s.enabled)}>
                      <SubmitButton variant="outline" size="sm">
                        {s.enabled ? <Pause aria-hidden /> : <Play aria-hidden />} {s.enabled ? 'Pause' : 'Resume'}
                      </SubmitButton>
                    </form>
                    <form action={deleteScheduleAction.bind(null, site.id, s.id)}>
                      <ConfirmSubmit variant="ghost" size="sm" message={`Delete the schedule “${s.name}”?`}>
                        <Trash2 aria-hidden /> Delete
                      </ConfirmSubmit>
                    </form>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-4">
                  {s.trigger === 'DEPLOY' ? (
                    <div className="rounded-md bg-muted p-3 text-xs">
                      <p className="mb-2 font-medium">Call this from your deploy pipeline (or use the GitHub Action):</p>
                      <pre className="overflow-x-auto whitespace-pre-wrap">
                        {`curl -X POST ${appUrl(`/api/v1/sites/${site.id}/batches`)} \\
  -H "Authorization: Bearer $FRICTIONLENS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"commitSha": "'"$GIT_SHA"'"}'`}
                      </pre>
                      <p className="mt-2 text-muted-foreground">
                        Create an API key in <Link href="/app/settings/api-keys" className="underline">Settings → API keys</Link>. See the <Link href="/docs/api" className="underline">API docs</Link>.
                      </p>
                    </div>
                  ) : null}
                  <details>
                    <summary className="cursor-pointer text-sm font-medium text-primary">Edit schedule</summary>
                    <div className="mt-4">
                      <ScheduleForm
                        draft={{
                          name: s.name,
                          preset,
                          cron: s.cron ?? '',
                          timezone: s.timezone,
                          journeyIds: s.journeyIds,
                          personaIds: s.personaIds,
                          enabled: s.enabled,
                        }}
                        allowed={allowed}
                        journeys={pickJourneys}
                        personas={pickPersonas}
                        save={saveScheduleAction.bind(null, site.id, s.id)}
                        submitLabel="Save schedule"
                      />
                    </div>
                  </details>
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      {anyAllowed ? (
        <Card className="mt-8">
          <CardHeader>
            <CardTitle as="h2">New schedule</CardTitle>
            <CardDescription>Pick when to run and who runs which journeys.</CardDescription>
          </CardHeader>
          <CardContent>
            {journeys.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Add a journey first on the <Link href={`/app/sites/${site.id}/journeys`} className="underline">Journeys</Link> tab.
              </p>
            ) : (
              <ScheduleForm allowed={allowed} journeys={pickJourneys} personas={pickPersonas} save={saveScheduleAction.bind(null, site.id, null)} submitLabel="Create schedule" />
            )}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
