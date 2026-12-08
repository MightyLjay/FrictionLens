// After each batch report (section 10): email and Slack alerts for new or regressed findings
// at or above the organization's minimum severity, and webhook events.
import { jsonValue, prisma, type Finding, type Report } from '@fl/db';
import { memberEmails } from '@fl/db/services';
import { emailElements, sendEmail } from '@fl/emails';
import { isAtOrAbove, planHasFeature, SEVERITY_RANK, type Severity, type WebhookEvent } from '@fl/shared';
import { appUrl, createLogger, decryptSecret, getQueue, postSlackMessage } from '@fl/shared/server';

const log = createLogger('worker.notify');
const MAX_FINDING_EVENTS = 50;

export function reportLinks(report: Pick<Report, 'id' | 'shareToken'>) {
  return { reportUrl: appUrl(`/app/reports/${report.id}`), shareUrl: appUrl(`/r/${report.shareToken}`) };
}

function findingPayload(f: Finding) {
  return {
    id: f.id,
    siteId: f.siteId,
    title: f.title,
    category: f.category,
    severity: f.severity,
    source: f.source,
    status: f.status,
    regressed: f.regressed,
    pageUrl: f.pageUrl,
    personasAffected: f.personasAffected,
    occurrences: f.occurrences,
    suggestedFix: f.suggestedFix,
    url: appUrl(`/app/findings/${f.id}`),
  };
}

/** New and regressed findings of a batch, most severe first. */
export async function batchChanges(batchId: string, siteId: string): Promise<{ created: Finding[]; regressed: Finding[] }> {
  const created = await prisma.finding.findMany({ where: { siteId, firstBatchId: batchId } });
  const regressedIds = (
    await prisma.findingOccurrence.findMany({ where: { batchId, wasRegression: true }, select: { findingId: true } })
  ).map((o) => o.findingId);
  const regressed = regressedIds.length ? await prisma.finding.findMany({ where: { id: { in: [...new Set(regressedIds)] } } }) : [];
  const bySeverity = (a: Finding, b: Finding) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  return { created: created.sort(bySeverity), regressed: regressed.sort(bySeverity) };
}

async function queueWebhookEvents(organizationId: string, events: { event: WebhookEvent; payload: Record<string, unknown> }[]) {
  if (!events.length) return 0;
  const hooks = await prisma.webhook.findMany({ where: { organizationId, enabled: true } });
  if (!hooks.length) return 0;
  const queue = await getQueue('webhooks');
  let count = 0;
  for (const hook of hooks) {
    for (const e of events) {
      if (!hook.events.includes(e.event)) continue;
      const delivery = await prisma.webhookDelivery.create({
        data: {
          organizationId,
          webhookId: hook.id,
          event: e.event,
          payload: jsonValue({ event: e.event, createdAt: new Date().toISOString(), data: e.payload }),
        },
      });
      // 1 attempt + 3 retries with exponential backoff (30 s, 60 s, 120 s).
      await queue.add('deliver', { deliveryId: delivery.id }, { jobId: `delivery-${delivery.id}`, attempts: 4, backoff: { type: 'exponential', delay: 30_000 } });
      count++;
    }
  }
  return count;
}

/** Sends alerts and webhook events for a batch whose report was just built. Never throws. */
export async function notifyBatchReported(reportId: string): Promise<void> {
  try {
    const report = await prisma.report.findUniqueOrThrow({
      where: { id: reportId },
      include: { batch: true, site: true, organization: { include: { slackIntegration: true } } },
    });
    const org = report.organization;
    const links = reportLinks(report);
    const { created, regressed } = await batchChanges(report.batchId, report.siteId);

    // Webhooks (Growth and Agency).
    if (planHasFeature(org.plan, 'webhooks')) {
      const runs = await prisma.run.groupBy({ by: ['status'], where: { batchId: report.batchId }, _count: true });
      const counts = Object.fromEntries(runs.map((r) => [r.status, r._count]));
      const events: { event: WebhookEvent; payload: Record<string, unknown> }[] = [
        {
          event: 'batch.completed',
          payload: {
            batch: {
              id: report.batchId,
              siteId: report.siteId,
              status: report.batch.status,
              triggeredBy: report.batch.triggeredBy,
              commitSha: report.batch.commitSha,
              targetUrl: report.batch.targetUrlOverride ?? report.site.baseUrl,
              finishedAt: report.batch.finishedAt?.toISOString() ?? null,
              runs: counts,
            },
            report: {
              id: report.id,
              url: links.reportUrl,
              shareUrl: links.shareUrl,
              healthScore: report.healthScore,
              frictionScore: report.frictionScore,
              journeySuccessRate: report.journeySuccessRate,
            },
            newFindings: created.length,
            regressedFindings: regressed.length,
            newCriticalFindings: created.filter((f) => f.severity === 'CRITICAL').length,
          },
        },
        ...created.slice(0, MAX_FINDING_EVENTS).map((f) => ({ event: 'finding.created' as const, payload: { finding: findingPayload(f), batchId: report.batchId } })),
        ...regressed.slice(0, MAX_FINDING_EVENTS).map((f) => ({ event: 'finding.regressed' as const, payload: { finding: findingPayload(f), batchId: report.batchId } })),
      ];
      const queued = await queueWebhookEvents(org.id, events);
      if (queued) log.info({ reportId, queued }, 'webhook deliveries queued');
    }

    const alertable = (min: Severity) => [
      ...created.filter((f) => f.status !== 'IGNORED' && isAtOrAbove(f.severity, min)).map((f) => ({ f, regressed: false })),
      ...regressed.filter((f) => isAtOrAbove(f.severity, min)).map((f) => ({ f, regressed: true })),
    ];

    // Email alerts (Starter and above).
    const forEmail = alertable(org.alertMinSeverity);
    if (forEmail.length && planHasFeature(org.plan, 'emailAlerts')) {
      await sendEmail({
        to: await memberEmails(org.id),
        subject: `${forEmail.length} new or returning problem${forEmail.length === 1 ? '' : 's'} on ${report.site.name}`,
        react: emailElements.findingsAlert({
          siteName: report.site.name,
          reportUrl: links.reportUrl,
          findings: forEmail.map(({ f, regressed: r }) => ({ title: f.title, severity: f.severity, personas: f.personasAffected, regressed: r })),
        }),
      }).catch((err) => log.warn({ err: (err as Error).message }, 'alert email failed'));
    }

    // Slack (Growth and Agency).
    const slack = org.slackIntegration;
    if (slack && planHasFeature(org.plan, 'slack')) {
      const forSlack = alertable(slack.minSeverity);
      if (forSlack.length) {
        const lines = forSlack.slice(0, 15).map(
          ({ f, regressed: r }) => `• *${f.severity}*${r ? ' (regressed)' : ''} ${f.title} — ${f.personasAffected.join(', ') || 'no persona'}`,
        );
        lines.push(`<${links.reportUrl}|Open the report>`);
        await postSlackMessage(decryptSecret(slack.webhookUrl),`${forSlack.length} new or returning problem${forSlack.length === 1 ? '' : 's'} on ${report.site.name}`, lines).catch(
          (err) => log.warn({ err: (err as Error).message }, 'Slack alert failed'),
        );
      }
    }
  } catch (err) {
    log.error({ err: (err as Error).message, reportId }, 'batch notifications failed');
  }
}
