// pnpm flaws:check [--scripted] [--concurrency 2]
//
// Section 12 acceptance: runs the 6 built-in personas against "Sign up", "Reach checkout"
// and "Find the return policy" on the demo shop, then reports which of the 8 planted flaws
// the findings cover. Passes (exit 0) when at least 6 of the enabled flaws are detected and
// the keyboard-only persona fails checkout because of flaw 7.
//
// Without --scripted this uses the real AI model (about 18 runs × $0.25). --scripted replays
// the recorded demo shop policy, which is what CI runs.
import { parseArgs } from 'node:util';
import { closeBrowser, demoShopPolicy, ReplayProvider } from '@fl/agent';
import { prisma } from '@fl/db';
import { createBatch } from '@fl/db/services';
import {
  DEMO_ACCEPTANCE_JOURNEYS,
  DEMO_ACCEPTANCE_PERSONAS,
  KEYBOARD_PERSONA_SLUG,
  detectDemoFlaws,
  flawCheckVerdict,
  formatUsd,
} from '@fl/shared';
import { appUrl, closeQueues, env } from '@fl/shared/server';
import { buildReportForBatch } from '../reports/build';
import { ensureDemoSetup } from './demo';
import { executeRunsInline } from './inline';

async function enabledFlaws(): Promise<number[]> {
  const res = await fetch(new URL('/api/health', env().DEMO_SHOP_URL), { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`The demo shop health check returned ${res.status}.`);
  const body = (await res.json()) as { flaws?: { n: number; on: boolean }[] };
  return (body.flaws ?? []).filter((f) => f.on).map((f) => f.n);
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      scripted: { type: 'boolean', default: false },
      concurrency: { type: 'string', default: '2' },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log('Usage: pnpm flaws:check [--scripted] [--concurrency 2]');
    return 0;
  }
  const flawsOn = await enabledFlaws().catch((err: Error) => {
    throw new Error(`The demo shop is not reachable at ${env().DEMO_SHOP_URL} (${err.message}). Start it with pnpm dev.`);
  });
  const { org, site, journeys } = await ensureDemoSetup(DEMO_ACCEPTANCE_JOURNEYS);
  const personas = await prisma.persona.findMany({ where: { organizationId: null, slug: { in: [...DEMO_ACCEPTANCE_PERSONAS] } } });
  if (personas.length !== DEMO_ACCEPTANCE_PERSONAS.length) throw new Error('Built-in personas are missing. Run pnpm db:seed first.');

  const { batch, runs } = await createBatch({
    organizationId: org.id,
    siteId: site.id,
    triggeredBy: 'MANUAL',
    journeyIds: journeys.map((j) => j.id),
    personaIds: personas.map((p) => p.id),
    enqueue: false,
  });
  console.log(`Flaws enabled in the demo shop: ${flawsOn.join(', ') || 'none'}`);
  console.log(`Running ${runs.length} runs (${values.scripted ? 'recorded policy' : 'AI model'}) …`);
  await executeRunsInline(
    runs.map((r) => r.id),
    {
      llm: values.scripted ? new ReplayProvider({ policy: demoShopPolicy }) : undefined,
      concurrency: Number(values.concurrency) || 2,
      onFinished: (r, done, total) => console.log(`  [${done}/${total}] ${r.status.padEnd(9)} ${r.outcomeReason ?? ''}`),
    },
  );
  const report = await buildReportForBatch(batch.id).catch(() => null);

  const finished = await prisma.run.findMany({
    where: { batchId: batch.id },
    include: { persona: { select: { slug: true, name: true } }, journey: { select: { templateKey: true, name: true } } },
  });
  const occurrences = await prisma.findingOccurrence.findMany({ where: { batchId: batch.id }, include: { finding: true } });
  const findings = [...new Map(occurrences.map((o) => [o.finding.id, o.finding])).values()];
  const detections = detectDemoFlaws(findings);
  const keyboardCheckout = finished.find((r) => r.persona.slug === KEYBOARD_PERSONA_SLUG && r.journey.templateKey === 'reach-checkout');
  const verdict = flawCheckVerdict(detections, flawsOn, keyboardCheckout?.status ?? null);

  console.log('');
  console.log('Flaw                                                            On   Detected  By');
  for (const d of detections) {
    const on = flawsOn.includes(d.flaw.n) ? 'yes' : 'no ';
    const by = d.findings.slice(0, 2).join(' | ');
    console.log(`${String(d.flaw.n)}. ${d.flaw.label.padEnd(60).slice(0, 60)} ${on}  ${d.detected ? 'yes' : 'NO '}       ${by}`);
  }
  console.log('');
  const cost = finished.reduce((sum, r) => sum + r.costUsd, 0);
  console.log(`Detected ${verdict.detected} of ${verdict.enabled} enabled flaws. Keyboard-only checkout: ${keyboardCheckout?.status ?? 'not run'}. Cost: ${formatUsd(cost, { precise: true })}.`);
  if (report) console.log(`Report: ${appUrl(`/app/reports/${report.id}`)}`);
  if (verdict.passed) {
    console.log('PASS: the demo shop acceptance criteria are met.');
    return 0;
  }
  for (const p of verdict.problems) console.log(`FAIL: ${p}`);
  return 1;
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
