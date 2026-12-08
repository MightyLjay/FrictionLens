// pnpm seed:demo [--real] [--personas margaret,alex,...] [--concurrency 2]
//
// Builds the sample data behind the landing page's "See a sample report": the "Pinecrest
// Demo" organization, the verified demo shop, and one finished batch (built-in personas ×
// "Sign up", "Reach checkout", "Find the return policy") with its report. By default the
// runs replay the recorded demo shop policy (no AI cost); --real uses the AI model.
// The demo shop must be running (pnpm dev starts it).
import { parseArgs } from 'node:util';
import { closeBrowser, demoShopPolicy, ReplayProvider } from '@fl/agent';
import { prisma } from '@fl/db';
import { createBatch } from '@fl/db/services';
import { DEMO_ACCEPTANCE_PERSONAS, DEMO_ACCEPTANCE_JOURNEYS, formatDuration } from '@fl/shared';
import { appUrl, closeQueues } from '@fl/shared/server';
import { buildReportForBatch } from '../reports/build';
import { renderReportPdf } from '../reports/pdf';
import { ensureDemoSetup } from './demo';
import { executeRunsInline } from './inline';

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      real: { type: 'boolean', default: false },
      personas: { type: 'string' },
      concurrency: { type: 'string', default: '2' },
      pdf: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log('Usage: pnpm seed:demo [--real] [--personas margaret,alex] [--concurrency 2] [--pdf]');
    return 0;
  }
  const started = Date.now();
  const { org, site, journeys } = await ensureDemoSetup(DEMO_ACCEPTANCE_JOURNEYS);
  const slugs = values.personas ? values.personas.split(',').map((s) => s.trim()).filter(Boolean) : [...DEMO_ACCEPTANCE_PERSONAS];
  const personas = await prisma.persona.findMany({ where: { organizationId: null, slug: { in: slugs } } });
  if (!personas.length) throw new Error(`No built-in personas match ${slugs.join(', ')}. Run pnpm db:seed first.`);

  const { batch, runs } = await createBatch({
    organizationId: org.id,
    siteId: site.id,
    triggeredBy: 'MANUAL',
    journeyIds: journeys.map((j) => j.id),
    personaIds: personas.map((p) => p.id),
    enqueue: false,
  });
  console.log(
    `Seeding a demo batch: ${personas.length} personas × ${journeys.length} journeys = ${runs.length} runs (${values.real ? 'AI model' : 'recorded policy'}) …`,
  );
  await executeRunsInline(
    runs.map((r) => r.id),
    {
      llm: values.real ? undefined : new ReplayProvider({ policy: demoShopPolicy }),
      concurrency: Number(values.concurrency) || 2,
      onFinished: (r, done, total) => console.log(`  [${done}/${total}] ${r.status.padEnd(9)} ${r.outcomeReason ?? ''}`),
    },
  );
  const report = await buildReportForBatch(batch.id);
  if (values.pdf) {
    await renderReportPdf(report.id).catch((err) =>
      console.warn(`PDF not rendered (is the web app running at ${appUrl()}?): ${(err as Error).message}`),
    );
  }
  console.log('');
  console.log(`Done in ${formatDuration(Date.now() - started)}.`);
  console.log(`Report:        ${appUrl(`/app/reports/${report.id}`)}`);
  console.log(`Public share:  ${appUrl(`/r/${report.shareToken}`)}`);
  console.log(`Sample link:   ${appUrl('/sample-report')} (always opens the newest demo report)`);
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error((err as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBrowser();
    await closeQueues();
    await prisma.$disconnect();
  });
