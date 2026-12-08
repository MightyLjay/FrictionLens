import { Archive, Route } from 'lucide-react';
import type { Metadata } from 'next';
import { prisma, scoped } from '@fl/db';
import { JOURNEY_TEMPLATES, SuccessCriteriaSchema, describeCriteria } from '@fl/shared';
import { ConfirmSubmit } from '@/components/client';
import { EmptyState, PageHeader } from '@/components/common';
import { JourneyEditor } from '@/components/journeys/journey-editor';
import { TemplateCard } from '@/components/journeys/template-card';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSite, siteJourneys } from '@/lib/data';
import { requireTenant } from '@/lib/session';
import { addTemplateJourneyAction, archiveJourneyAction, criteriaTestStatusAction, saveJourneyAction, startCriteriaTestAction } from '../../../journeys/actions';

export const metadata: Metadata = { title: 'Journeys' };

export default async function JourneysPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { ctx } = await requireTenant();
  const site = await getSite(ctx, (await params).siteId);
  const [journeys, credentials] = await Promise.all([
    siteJourneys(ctx, site.id),
    prisma.siteCredential.count({ where: scoped(ctx, { siteId: site.id, kind: 'ACCOUNT' }) }),
  ]);
  const startTest = startCriteriaTestAction.bind(null, site.id);
  const templates = JOURNEY_TEMPLATES.filter((t) => t.key !== 'custom');

  return (
    <>
      <PageHeader
        title="Journeys"
        description="A journey is a goal a persona tries to reach on your site, plus the rules that tell FrictionLens the goal was reached."
      />

      <section aria-labelledby="current" className="grid gap-4">
        <h2 id="current" className="text-lg font-semibold">
          This site’s journeys
        </h2>
        {journeys.length === 0 ? (
          <EmptyState icon={Route} title="No journeys yet">
            Add one from a template below or write your own.
          </EmptyState>
        ) : (
          journeys.map((j) => {
            const parsed = SuccessCriteriaSchema.safeParse(j.successCriteria);
            const criteria = parsed.success ? parsed.data : [];
            return (
              <Card key={j.id}>
                <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <CardTitle as="h3" className="flex flex-wrap items-center gap-2">
                      {j.name}
                      {j.templateKey ? <Badge>Template</Badge> : <Badge tone="accent">Custom</Badge>}
                      {j.templateKey === 'log-in' && credentials === 0 ? <Badge tone="warning">Add a test account in Settings</Badge> : null}
                    </CardTitle>
                    <CardDescription>{j.goal}</CardDescription>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Starts at {j.startPath} · up to {j.maxSteps} steps{j.stopBeforePayment ? ' · stops before payment' : ''} · done when {criteria.length ? describeCriteria(criteria) : 'no rule (edit to add one)'}
                    </p>
                  </div>
                  <form action={archiveJourneyAction.bind(null, site.id, j.id)}>
                    <ConfirmSubmit variant="ghost" size="sm" message={`Archive “${j.name}”? Past runs and reports keep it; new batches and schedules will not use it.`}>
                      <Archive aria-hidden /> Archive
                    </ConfirmSubmit>
                  </form>
                </CardHeader>
                <CardContent>
                  <details className="group">
                    <summary className="cursor-pointer text-sm font-medium text-primary">Edit journey and rules</summary>
                    <div className="mt-4">
                      <JourneyEditor
                        journey={{
                          id: j.id,
                          name: j.name,
                          goal: j.goal,
                          startPath: j.startPath,
                          maxSteps: j.maxSteps,
                          stopBeforePayment: j.stopBeforePayment,
                          successCriteria: criteria,
                        }}
                        siteUrl={site.baseUrl}
                        save={saveJourneyAction.bind(null, site.id, j.id)}
                        startTest={startTest}
                        testStatus={criteriaTestStatusAction}
                        submitLabel="Save changes"
                      />
                    </div>
                  </details>
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      <section aria-labelledby="templates" className="mt-10">
        <h2 id="templates" className="mb-1 text-lg font-semibold">
          Add from a template
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">Templates come with tested success rules. Fill in the blanks where there are any.</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <TemplateCard
              key={t.key}
              template={{
                key: t.key,
                name: t.name,
                description: t.description,
                variables: t.variables,
                needsCredentials: Boolean(t.needsCredentials),
                added: journeys.some((j) => j.templateKey === t.key),
              }}
              add={addTemplateJourneyAction.bind(null, site.id, t.key)}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="custom" className="mt-10">
        <Card>
          <CardHeader>
            <CardTitle as="h2" id="custom">
              Write a custom journey
            </CardTitle>
            <CardDescription>A goal in plain words, and one to five rules that prove it was reached.</CardDescription>
          </CardHeader>
          <CardContent>
            <JourneyEditor siteUrl={site.baseUrl} save={saveJourneyAction.bind(null, site.id, null)} startTest={startTest} testStatus={criteriaTestStatusAction} submitLabel="Add journey" />
          </CardContent>
        </Card>
      </section>
    </>
  );
}
