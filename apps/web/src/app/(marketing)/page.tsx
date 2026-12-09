import { ArrowRight, Check, FileBarChart, Globe, PlayCircle, ShieldCheck, UsersRound } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { BUILT_IN_PERSONAS, FREE_PLAN_PERSONA_SLUGS, INPUT_MODE_LABELS, NETWORK_LABELS, PLAN_LIMITS, describeDevice, pluralize } from '@fl/shared';
import { PersonaAvatar } from '@/components/common';
import { HeroReplay } from '@/components/marketing/hero-replay';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { loadHeroReplay } from '@/lib/marketing';
import { PLAN_BLURBS, PLAN_ORDER, planFeatures } from '@/lib/plans';
import { demoMode } from '@fl/shared/server';
import { getSessionUser } from '@/lib/session';

// The hero replay uses short-lived signed screenshot URLs, so the page is rendered per request.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { absolute: 'FrictionLens — AI mystery shoppers for your website' },
  description:
    'AI personas with real constraints (low vision, keyboard only, a budget phone on slow 3G) try to use your website in a real browser and show you where they get stuck.',
};

const STEPS = [
  {
    icon: Globe,
    title: 'Add and verify your site',
    body: 'Paste your address and prove you own it with a DNS record, a meta tag or a file. FrictionLens only tests sites you control.',
  },
  {
    icon: UsersRound,
    title: 'Pick journeys and personas',
    body: 'Choose goals such as “buy a product” or “find the return policy”, and the people who should try them. Smart defaults get you started in a minute.',
  },
  {
    icon: PlayCircle,
    title: 'Watch them try, then fix what hurts',
    body: 'Each persona thinks aloud in a real browser. You get replays, findings ranked by severity, and a report you can share with your team.',
  },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: 'Are the personas real people?',
    a: 'No. Each persona is an AI model given a person’s constraints: their device, eyesight, patience, network and how they use a keyboard or mouse. They are simulations that point you at likely problems quickly. Confirm important findings with real users.',
  },
  {
    q: 'Will it buy things or overload my site?',
    a: (
      <>
        No. Testers stop before any real payment and only enter test card details you provide, on sites you mark as staging. At most 3 testers run at once per site, each loads at most one page per
        second, and every request identifies itself as <code>FrictionLensBot</code>.
      </>
    ),
  },
  {
    q: 'Why do I have to verify my site?',
    a: 'So nobody can point a swarm of testers at a site they do not own. You add a DNS record, a meta tag or a small file once, and we check it before the first run.',
  },
  {
    q: 'What about CAPTCHAs and bot protection?',
    a: 'They are never bypassed. If a persona hits a bot wall, the run ends as Blocked and you get a finding that explains how to let the tester through with a header, user agent or IP allowlist.',
  },
  {
    q: 'What is a run?',
    a: 'One persona trying one journey. Testing 3 journeys with 4 personas uses 12 runs from your monthly allowance.',
  },
  {
    q: 'How accurate is “revenue at risk”?',
    a: 'It is an estimate, not a forecast. It multiplies your monthly visitors, conversion rate and average order value by the share of runs that were abandoned, then by 0.3 to stay conservative. The report shows the formula next to the number.',
  },
  {
    q: 'How long do you keep data?',
    a: 'Screenshots, videos and traces are kept for 90 days on paid plans and 30 days on Free. Logins you save for testers are encrypted at rest and never shown in replays.',
  },
  {
    q: 'Can I run it in CI?',
    a: 'Yes, on Growth and Agency: start a batch from the GitHub Action or the REST API after each deploy, and get the results by webhook or in Slack.',
  },
];

function priceLabel(usd: number): string {
  return usd === 0 ? '$0' : `$${usd}`;
}

export default async function LandingPage() {
  const [replay, user] = await Promise.all([loadHeroReplay().catch(() => null), getSessionUser()]);
  const freeSlugs = FREE_PLAN_PERSONA_SLUGS as readonly string[];
  const demo = demoMode();
  const primaryCta = user
    ? { href: '/app', label: 'Open your dashboard' }
    : { href: '/signup', label: demo ? 'Try the live demo' : 'Test your site free' };

  return (
    <>
      <section className="border-b bg-gradient-to-b from-primary/5 to-transparent">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:py-20">
          <div className="grid gap-5">
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Find where customers get stuck, before they leave.</h1>
            <p className="text-lg text-pretty text-muted-foreground">
              FrictionLens sends AI mystery shoppers through your website in a real browser: a 72-year-old with low vision, a keyboard-only user, a shopper on a budget phone
              over slow 3G. They think aloud as they go, and you see exactly where and why they gave up.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="lg">
                <Link href={primaryCta.href}>
                  {primaryCta.label} <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/sample-report">See a sample report</Link>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {demo
                ? 'One click gives you a private sandbox. No email or card needed.'
                : `Free plan: ${pluralize(PLAN_LIMITS.FREE.sites, 'site')} and ${PLAN_LIMITS.FREE.runsPerMonth} runs a month. No card needed.`}
            </p>
          </div>
          <div className="min-w-0">
            {replay ? (
              <HeroReplay replay={replay} />
            ) : (
              <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
                <PlayCircle className="size-8" aria-hidden />
                {demo ? (
                  <p>The sample replay is still being recorded on the demo shop. Refresh in a few minutes.</p>
                ) : (
                  <p>
                    The replay is made from the bundled demo shop. Run <code>pnpm seed:demo</code> once to create it.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">How it works</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl border bg-card p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <s.icon className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-medium text-muted-foreground">Step {i + 1}</span>
              </div>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="personas" className="scroll-mt-16 border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Meet the testers</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Six built-in personas, each with a device, network, eyesight and patience of their own. On paid plans you can create your own.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BUILT_IN_PERSONAS.map((p) => (
              <li key={p.slug}>
                <Card className="h-full">
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <PersonaAvatar name={p.name} color={p.avatarColor} />
                      <div className="min-w-0">
                        <CardTitle as="h3" className="flex flex-wrap items-center gap-2">
                          {p.name}
                          {freeSlugs.includes(p.slug) ? <Badge tone="success">On Free</Badge> : null}
                        </CardTitle>
                        <CardDescription>{p.tagline}</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-3 text-sm">
                    <ul className="flex flex-wrap gap-1">
                      <li>
                        <Badge>{describeDevice(p)}</Badge>
                      </li>
                      <li>
                        <Badge>{INPUT_MODE_LABELS[p.inputMode]}</Badge>
                      </li>
                      {p.network !== 'NONE' ? (
                        <li>
                          <Badge>{NETWORK_LABELS[p.network]}</Badge>
                        </li>
                      ) : null}
                    </ul>
                    <p className="text-muted-foreground">{p.traits.join(' · ')}</p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid items-center gap-8 rounded-2xl border bg-card p-6 sm:p-10 md:grid-cols-[1fr_auto]">
          <div className="grid gap-3">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">A report your whole team can read</h2>
            <ul className="grid gap-2 text-muted-foreground">
              {[
                'A health score, journey success rate and friction score for every batch',
                'Findings ranked by severity, each with the screenshot and the persona’s own words',
                'A results matrix of personas against journeys, with a replay behind every cell',
                'A share link and a PDF for people who do not have an account',
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <Button asChild size="lg" variant="outline">
            <Link href="/sample-report">
              <FileBarChart aria-hidden /> Open the sample report
            </Link>
          </Button>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-16 border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Simple pricing</h2>
              <p className="mt-2 text-muted-foreground">One run is one persona trying one journey. Annual plans get two months free.</p>
            </div>
            <Button asChild variant="outline">
              <Link href="/pricing">Compare plans</Link>
            </Button>
          </div>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLAN_ORDER.map((key) => {
              const p = PLAN_LIMITS[key];
              return (
                <li key={key}>
                  <Card className={key === 'GROWTH' ? 'h-full border-primary' : 'h-full'}>
                    <CardHeader>
                      <CardTitle as="h3" className="flex flex-wrap items-center gap-2">
                        {p.name}
                        {key === 'GROWTH' ? <Badge tone="accent">Most teams</Badge> : null}
                      </CardTitle>
                      <CardDescription>{PLAN_BLURBS[key]}</CardDescription>
                      <p className="mt-2 text-3xl font-semibold tabular-nums">
                        {priceLabel(p.priceMonthlyUsd)}
                        <span className="text-sm font-normal text-muted-foreground"> / month</span>
                      </p>
                    </CardHeader>
                    <CardContent>
                      <ul className="grid gap-1.5 text-sm">
                        {planFeatures(p)
                          .slice(0, 5)
                          .map((f) => (
                            <li key={f} className="flex gap-2">
                              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                              {f}
                            </li>
                          ))}
                      </ul>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-16 px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Questions</h2>
        <div className="mt-6 divide-y rounded-xl border bg-card">
          {FAQ.map((f) => (
            <details key={f.q} className="group p-4">
              <summary className="cursor-pointer list-none font-medium marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="flex items-center justify-between gap-4">
                  {f.q}
                  <span className="text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto grid max-w-6xl justify-items-center gap-4 px-4 py-16 text-center sm:px-6">
          <ShieldCheck className="size-8 text-primary" aria-hidden />
          <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">See your site through someone else’s eyes</h2>
          <p className="max-w-xl text-muted-foreground">Add your site, verify it, and watch your first personas try it a few minutes later.</p>
          <Button asChild size="lg">
            <Link href={primaryCta.href}>
              {primaryCta.label} <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
