import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Logo } from '@/components/common';
import { ShowcaseReplays } from '@/components/marketing/showcase-replays';
import { ReportView } from '@/components/report/report-view';
import { loadShowcase } from '@/lib/marketing';
import { loadSharedReport } from '@/lib/reports';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Recorded demo',
  description: 'A real FrictionLens test of a demo shop with eight planted usability problems: every persona replay, finding and the report.',
};

const REPO = 'https://github.com/MightyLjay/FrictionLens';

/**
 * The recorded demo: one finished test of the bundled demo shop, read-only. It needs no
 * sign-in or worker, so `scripts/export-showcase.mjs` can save it as static files.
 */
export default async function ShowcasePage() {
  const showcase = await loadShowcase();
  const loaded = showcase ? await loadSharedReport(showcase.shareToken) : null;
  if (!showcase || !loaded) notFound();

  return (
    <main id="main" className="px-4 py-8 sm:px-6">
      <div className="mx-auto grid max-w-6xl gap-12">
        <header className="grid gap-4">
          <Logo />
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">A recorded FrictionLens test</h1>
          <div className="grid max-w-3xl gap-3 text-pretty text-muted-foreground">
            <p>
              FrictionLens sends AI personas through a website in a real browser and shows where customers get stuck. This page is one real test of Pinecrest, its
              demo shop with eight usability problems planted on purpose: {showcase.runs.length} runs of personas such as a 72-year-old with low vision and a shopper
              on a budget phone over slow 3G.
            </p>
            <p>
              The browser, screenshots and automatic checks (accessibility, page speed, image weight, surprise fees, form errors) are real. The personas’ choices and
              thoughts come from a scripted stand-in for the AI, written for this shop, so the recording needed no API key. Hosting the live app needs a server with a
              browser, so this page is a saved copy.
            </p>
          </div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            <a href={REPO} className="text-primary underline-offset-4 hover:underline">
              Source code
            </a>
            <a href={`${REPO}#run-it-locally`} className="text-primary underline-offset-4 hover:underline">
              Run it yourself
            </a>
          </p>
        </header>

        <section aria-labelledby="replays" className="grid gap-4">
          <div className="grid gap-1">
            <h2 id="replays" className="text-2xl font-semibold tracking-tight">
              Watch the personas
            </h2>
            <p className="text-muted-foreground">Pick a persona and journey. Each frame shows what they saw, what they did and what they thought.</p>
          </div>
          <ShowcaseReplays runs={showcase.runs} initialId={showcase.featuredId ?? undefined} />
        </section>

        <section aria-labelledby="report" className="grid gap-4">
          <div className="grid gap-1">
            <h2 id="report" className="text-2xl font-semibold tracking-tight">
              The report
            </h2>
            <p className="text-muted-foreground">What the site owner gets: scores, the results matrix and every finding, ranked.</p>
          </div>
          <ReportView loaded={loaded} mode="share" headingOffset={2} />
        </section>
      </div>
    </main>
  );
}
