// The 4-step setup a new account lands on after sign-up: add a site → verify ownership →
// pick journeys and personas → watch the first runs live. The step and the records it works
// on travel in the URL (?step=1..4&siteId=&batchId=), so a reload or a returning user resumes
// where they left off. It sits outside the /app shell, whose layout needs an organization.
import { ArrowRight, ExternalLink, LayoutDashboard, LogOut } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { prisma, scoped, type Site } from '@fl/db';
import { currentUsage, workerStatus } from '@fl/db/services';
import { PLAN_LIMITS, isRunFinished } from '@fl/shared';
import { demoMode, env, isDemoShopUrl, verificationInstructions } from '@fl/shared/server';
import { RunStatusBadge } from '@/components/badges';
import { AutoRefresh, SubmitButton } from '@/components/client';
import { Logo, Notice } from '@/components/common';
import { DemoShopButton } from '@/components/onboarding/demo-shop-button';
import { OnboardingStepper } from '@/components/onboarding/stepper';
import { NewSiteForm } from '@/components/site/new-site-form';
import { ResultsMatrix } from '@/components/site/results-matrix';
import { RunPicker } from '@/components/site/run-tests-dialog';
import { VerificationPanel } from '@/components/site/verification-panel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSite, personaOptions, siteJourneys } from '@/lib/data';
import { personaTagline, toPickPersonas } from '@/lib/personas';
import { accountLabel, getTenant, requireUser, type Tenant } from '@/lib/session';
import { signOutAction } from '../(auth)/actions';
import { runTestsNowAction } from '../app/sites/actions';
import { addDemoShopAction, checkOnboardingVerificationAction, createOnboardingSiteAction, finishOnboardingAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Get started', robots: { index: false } };

type SearchParams = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (typeof v === 'string' && v ? v : null);

/** Where an existing site picks up: verification if it is not verified yet, else test picking. */
const resumeUrl = (site: Pick<Site, 'id' | 'verifiedAt'>) => `/onboarding?step=${site.verifiedAt ? 3 : 2}&siteId=${site.id}`;

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser('/onboarding');
  const sp = await searchParams;
  const requested = Number.parseInt(one(sp.step) ?? '1', 10);
  const step = Number.isFinite(requested) ? Math.min(4, Math.max(1, requested)) : 1;
  const siteId = one(sp.siteId);
  const batchId = one(sp.batchId);
  const tenant = await getTenant();

  // Later steps need an organization and a site; without them, start over at step 1.
  if (step > 1 && (!tenant || !siteId)) redirect('/onboarding');
  const site = step > 1 && tenant && siteId ? await getSite(tenant.ctx, siteId) : null;
  if (site && step >= 3 && !site.verifiedAt) redirect(`/onboarding?step=2&siteId=${site.id}`);
  if (site && step === 4 && !batchId) redirect(`/onboarding?step=3&siteId=${site.id}`);

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="hidden truncate sm:inline">{accountLabel(user)}</span>
            {tenant ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/app">
                  <LayoutDashboard aria-hidden /> Dashboard
                </Link>
              </Button>
            ) : null}
            <form action={signOutAction}>
              <Button type="submit" variant="ghost" size="sm">
                <LogOut aria-hidden /> Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6">
        <OnboardingStepper current={step} />
        {step === 1 ? <StepAddSite tenant={tenant} /> : null}
        {step === 2 && site ? <StepVerify site={site} /> : null}
        {step === 3 && site && tenant ? <StepPickTests site={site} tenant={tenant} /> : null}
        {step === 4 && site && tenant && batchId ? <StepWatch site={site} tenant={tenant} batchId={batchId} /> : null}
        <p className="text-xs text-muted-foreground">FrictionLens personas are AI simulations; confirm important findings with real users.</p>
      </main>
    </div>
  );
}

function StepHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

async function StepAddSite({ tenant }: { tenant: Tenant | null }) {
  const demoShopUrl = env().DEMO_SHOP_URL || null;
  // The live demo tests the demo shop only (createSite refuses other sites there).
  const demo = demoMode();
  const sites = tenant ? await prisma.site.findMany({ where: scoped(tenant.ctx), orderBy: { createdAt: 'asc' }, select: { id: true, name: true, baseUrl: true, verifiedAt: true } }) : [];
  const limit = tenant ? PLAN_LIMITS[tenant.org.plan] : null;
  const atLimit = !!limit && sites.length >= limit.sites;

  return (
    <>
      <StepHeading title="Which site should the personas test?">
        {demo
          ? 'Add the demo shop, let FrictionLens check it, then pick which personas try which journeys. It takes about two minutes.'
          : 'Give us the home page. Next you will prove you own it, then pick what to test. It takes about five minutes.'}
      </StepHeading>
      {sites.length ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Continue with a site you already added</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {sites.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{s.baseUrl}</span>
                  </span>
                  <Button asChild size="sm" variant="outline">
                    <Link href={resumeUrl(s)}>
                      Continue <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {atLimit && limit ? (
        <Notice
          tone="info"
          title={`The ${limit.name} plan includes ${limit.sites} site${limit.sites === 1 ? '' : 's'}.`}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/app/settings/billing">See plans</Link>
            </Button>
          }
        >
          Continue with the site above, or upgrade to add another.
        </Notice>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          {demo ? null : (
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle as="h2">{sites.length ? 'Add another site' : 'Your site'}</CardTitle>
              <CardDescription>Personas browse it in a real browser. They never buy anything and stop before payment.</CardDescription>
            </CardHeader>
            <CardContent>
              <NewSiteForm action={createOnboardingSiteAction} submitLabel="Add site and continue" />
            </CardContent>
          </Card>
          )}
          {demoShopUrl ? (
            <Card className={demo ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <CardHeader>
                <CardTitle as="h2">{demo ? 'Test the demo shop' : 'Just trying it out?'}</CardTitle>
                <CardDescription>
                  {demo
                    ? 'The live demo tests Pinecrest, a bundled demo shop with eight usability problems planted on purpose. Its ownership check passes straight away. To test your own site, run FrictionLens yourself.'
                    : 'Use Pinecrest, the bundled demo shop. It has eight usability problems planted on purpose, and its ownership check passes straight away.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DemoShopButton action={addDemoShopAction} />
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}

function StepVerify({ site }: { site: Site }) {
  return (
    <>
      <StepHeading title={`Prove that you own ${site.name}`}>
        FrictionLens only tests sites their owners have verified, so nobody can point it at someone else’s site. Add the token with any one method, then press “Check now”.
      </StepHeading>
      <VerificationPanel
        instructions={verificationInstructions(site.baseUrl, site.verificationToken)}
        verified={!!site.verifiedAt}
        lastError={site.verificationError}
        isDemoShop={isDemoShopUrl(site.baseUrl)}
        check={checkOnboardingVerificationAction.bind(null, site.id)}
      />
      <div className="flex flex-wrap items-center gap-3">
        {site.verifiedAt ? (
          <Button asChild>
            <Link href={`/onboarding?step=3&siteId=${site.id}`}>
              Continue <ArrowRight aria-hidden />
            </Link>
          </Button>
        ) : null}
        <Button asChild variant="ghost">
          <Link href="/onboarding">Use a different site</Link>
        </Button>
      </div>
    </>
  );
}

async function StepPickTests({ site, tenant }: { site: Site; tenant: Tenant }) {
  const [journeys, options, { usage }] = await Promise.all([siteJourneys(tenant.ctx, site.id), personaOptions(tenant.ctx, tenant.org.plan), currentUsage(tenant.org.id)]);
  return (
    <>
      <StepHeading title="Pick what to test">
        Each persona tries each journey once. We picked journeys for this type of site and four personas who struggle in different ways. Runs take one to five minutes each, and several run at once.
      </StepHeading>
      {usage.blocked ? (
        <Notice
          tone="danger"
          title={demoMode() ? `This sandbox has used its ${usage.limit} runs.` : `You have used all ${usage.limit} runs this period.`}
          action={
            demoMode() ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/sample-report">Sample report</Link>
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href="/app/settings/billing">Upgrade</Link>
              </Button>
            )
          }
        />
      ) : null}
      {journeys.length === 0 ? (
        <Notice tone="warning" title="This site has no journeys yet.">
          <Link href={`/app/sites/${site.id}/journeys`} className="underline">
            Add a journey
          </Link>{' '}
          and come back.
        </Notice>
      ) : (
        <Card>
          <CardContent className="pt-5">
            <RunPicker
              journeys={journeys.map((j) => ({ id: j.id, name: j.name, goal: j.goal }))}
              personas={toPickPersonas(options)}
              remainingRuns={usage.remaining}
              action={runTestsNowAction.bind(null, site.id)}
              hidden={{ trigger: 'ONBOARDING', next: 'onboarding' }}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}

async function StepWatch({ site, tenant, batchId }: { site: Site; tenant: Tenant; batchId: string }) {
  const [batch, worker] = await Promise.all([
    prisma.testBatch.findFirst({
      where: scoped(tenant.ctx, { id: batchId, siteId: site.id }),
      include: { runs: { include: { persona: true, journey: true }, orderBy: { createdAt: 'asc' } }, report: { select: { id: true } } },
    }),
    workerStatus(),
  ]);
  if (!batch) notFound();
  const finished = batch.runs.filter((r) => isRunFinished(r.status)).length;
  const total = batch.runs.length;
  const running = finished < total;
  const personas = [...new Map(batch.runs.map((r) => [r.personaId, r.persona])).values()];
  const journeys = [...new Map(batch.runs.map((r) => [r.journeyId, r.journey])).values()];
  const percent = total ? Math.round((finished / total) * 100) : 0;

  return (
    <>
      <AutoRefresh active={running} intervalMs={3000} />
      <StepHeading title={running ? 'Your first test is running' : 'Your first test is done'}>
        {running
          ? 'The personas are working through your site now. Open any run to watch it step by step; this page updates by itself.'
          : 'Every run has finished. Open a run to see what the persona saw and thought, or go to the dashboard for the findings.'}
      </StepHeading>
      {!worker.online ? (
        <Notice tone="warning" title="No test worker is online.">
          The runs are queued and will start when a worker comes online.
        </Notice>
      ) : worker.llmConfigured === false ? (
        <Notice tone="warning" title="AI is not configured on the worker.">
          Runs will stop with “AI not configured” until an Anthropic API key is set on the worker.
        </Notice>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle as="h2">
            {finished} of {total} run{total === 1 ? '' : 's'} finished
          </CardTitle>
          <div
            role="progressbar"
            aria-label="Runs finished"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={finished}
            className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
          </div>
        </CardHeader>
        <CardContent className="grid gap-5">
          <ResultsMatrix
            caption="Outcome of each persona on each journey"
            personas={personas.map((p) => ({ id: p.id, name: p.name, detail: personaTagline(p) }))}
            journeys={journeys.map((j) => ({ id: j.id, name: j.name }))}
            cells={batch.runs.map((r) => ({ personaId: r.personaId, journeyId: r.journeyId, runId: r.id, status: r.status, avgConfusion: r.avgConfusion }))}
          />
          <ul className="grid gap-2" aria-label="Runs">
            {batch.runs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{r.persona.name}</span> · {r.journey.name}
                  {/* Why a run did not succeed is worth a line; a success reason is the raw goal rule, so it is left to the replay. */}
                  {r.outcomeReason && isRunFinished(r.status) && r.status !== 'COMPLETED' ? (
                    <span className="block truncate text-xs text-muted-foreground" title={r.outcomeReason}>
                      {r.outcomeReason}
                    </span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2">
                  <RunStatusBadge status={r.status} />
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/app/runs/${r.id}`}>
                      {isRunFinished(r.status) ? 'Replay' : 'Watch'} <ExternalLink aria-hidden />
                    </Link>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <form action={finishOnboardingAction.bind(null, site.id)}>
          <SubmitButton pendingText="Opening…">
            <LayoutDashboard aria-hidden /> Go to dashboard
          </SubmitButton>
        </form>
        {batch.report ? (
          <Button asChild variant="outline">
            <Link href={`/app/reports/${batch.report.id}`}>Open the report</Link>
          </Button>
        ) : running ? (
          <p className="text-sm text-muted-foreground">The report appears here when every run has finished.</p>
        ) : null}
      </div>
    </>
  );
}
