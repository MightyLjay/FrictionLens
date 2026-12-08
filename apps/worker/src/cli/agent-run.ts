// pnpm agent:run --site <site id | URL> --journey <journey id | template key> --persona <slug | id> [--scripted]
//
// Runs one persona through one journey in this process (no queue needed) and saves the
// steps, findings and media exactly like a queued run. --scripted uses the recorded demo
// shop policy instead of the AI model (demo shop only).
import { parseArgs } from 'node:util';
import { closeBrowser, demoShopPolicy, ReplayProvider } from '@fl/agent';
import { prisma } from '@fl/db';
import { addTemplateJourneys, createBatch, normalizeBaseUrl } from '@fl/db/services';
import { formatDuration, formatUsd, journeyTemplate } from '@fl/shared';
import { closeQueues, isDemoShopUrl } from '@fl/shared/server';
import { buildReportForBatch } from '../reports/build';
import { executeRun } from '../runs/execute';
import { ensureDemoSetup } from './demo';

const USAGE = `Usage: pnpm agent:run --site <site id | URL> --journey <journey id | template key> --persona <persona slug | id> [--scripted]

Examples:
  pnpm agent:run --site http://localhost:3002 --journey reach-checkout --persona jordan
  pnpm agent:run --site http://localhost:3002 --journey sign-up --persona alex --scripted`;

async function resolveSite(value: string) {
  if (/^https?:\/\//i.test(value)) {
    const baseUrl = normalizeBaseUrl(value);
    const site = await prisma.site.findFirst({ where: { baseUrl }, orderBy: { createdAt: 'asc' } });
    if (site) return site;
    if (isDemoShopUrl(baseUrl)) return (await ensureDemoSetup([])).site;
    throw new Error(`No site with the URL ${baseUrl}. Add and verify it in the dashboard first.`);
  }
  const site = await prisma.site.findUnique({ where: { id: value } });
  if (!site) throw new Error(`No site with id ${value}.`);
  return site;
}

async function resolveJourney(site: { id: string; organizationId: string }, value: string) {
  const byId = await prisma.journey.findFirst({ where: { id: value, organizationId: site.organizationId } });
  if (byId) return byId;
  if (!journeyTemplate(value)) throw new Error(`No journey with id or template key "${value}".`);
  const [journey] = await addTemplateJourneys({ organizationId: site.organizationId }, site.id, [value]);
  if (!journey) throw new Error(`The "${value}" template needs details (such as a product name); create it in the dashboard.`);
  return journey;
}

async function resolvePersona(organizationId: string, value: string) {
  const persona = await prisma.persona.findFirst({
    where: {
      archivedAt: null,
      OR: [{ id: value }, { slug: value, organizationId: null }, { slug: value, organizationId }],
    },
    orderBy: { createdAt: 'asc' },
  });
  if (!persona) throw new Error(`No persona with slug or id "${value}". Built-in slugs: margaret, kenji, priya, alex, sam, jordan.`);
  return persona;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      site: { type: 'string' },
      journey: { type: 'string' },
      persona: { type: 'string' },
      scripted: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: false,
  });
  if (values.help || !values.site || !values.journey || !values.persona) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }

  const site = await resolveSite(values.site);
  if (values.scripted && !isDemoShopUrl(site.baseUrl)) {
    throw new Error('--scripted only works against the bundled demo shop (DEMO_SHOP_URL).');
  }
  const journey = await resolveJourney(site, values.journey);
  const persona = await resolvePersona(site.organizationId, values.persona);

  const { batch, runs } = await createBatch({
    organizationId: site.organizationId,
    siteId: site.id,
    triggeredBy: 'MANUAL',
    journeyIds: [journey.id],
    personaIds: [persona.id],
    enqueue: false,
  });
  const run = runs[0]!;
  console.log(`Running ${persona.name} on "${journey.name}" at ${site.baseUrl} (run ${run.id}) …`);

  const outcome = await executeRun(run.id, {
    llm: values.scripted ? new ReplayProvider({ policy: demoShopPolicy }) : undefined,
    skipReportQueue: true,
  });
  if (outcome.kind !== 'finished') throw new Error(`The run did not start: ${outcome.kind === 'retry' ? outcome.error : outcome.reason}`);
  await buildReportForBatch(batch.id).catch((err) => console.warn(`Report not built: ${(err as Error).message}`));

  const saved = await prisma.run.findUniqueOrThrow({
    where: { id: run.id },
    include: { steps: { orderBy: { index: 'asc' } }, findings: { orderBy: { severity: 'asc' } } },
  });
  console.log('');
  console.log(`Outcome: ${saved.status} — ${saved.outcomeReason ?? ''}`);
  console.log(`Steps: ${saved.stepsCount} · Duration: ${formatDuration(saved.durationMs)} · Cost: ${formatUsd(saved.costUsd, { precise: true })}`);
  for (const step of saved.steps) {
    const action = step.action as { type?: string; reason?: string };
    console.log(`  ${String(step.index + 1).padStart(2)}. [${step.confusion}/10] ${action.type ?? '?'} ${step.targetLabel ? `"${step.targetLabel}"` : ''} — ${step.thought}`);
  }
  const occurrences = await prisma.findingOccurrence.findMany({ where: { runId: run.id }, include: { finding: true } });
  console.log(`Findings (${occurrences.length}):`);
  for (const o of occurrences) {
    console.log(`  - ${o.finding.severity} ${o.finding.category}: ${o.finding.title}`);
  }
  return saved.status === 'ERROR' ? 1 : 0;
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
