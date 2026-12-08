// Account emails sent from several places (dashboard, API, schedules, worker).
import { emailElements, sendEmail } from '@fl/emails';
import { usageState } from '@fl/shared';
import { appUrl, createLogger } from '@fl/shared/server';
import { prisma } from '../index';

const log = createLogger('notifications');

/** Email addresses of an organization's members, optionally only owners and admins. */
export async function memberEmails(organizationId: string, opts: { adminsOnly?: boolean } = {}): Promise<string[]> {
  const members = await prisma.membership.findMany({
    where: { organizationId, ...(opts.adminsOnly ? { role: { in: ['OWNER', 'ADMIN'] } } : {}) },
    include: { user: { select: { email: true } } },
  });
  return [...new Set(members.map((m) => m.user.email).filter((e): e is string => !!e))];
}

/** Sends the 80% usage email once per billing period (section 11). Never throws. */
export async function sendUsageWarningIfNeeded(organizationId: string): Promise<void> {
  try {
    const org = await prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org || org.usageWarningSentAt) return;
    const usage = usageState(org.plan, org.runsUsedThisPeriod);
    if (!usage.warning) return;
    const claimed = await prisma.organization.updateMany({
      where: { id: org.id, usageWarningSentAt: null },
      data: { usageWarningSentAt: new Date() },
    });
    if (!claimed.count) return;
    await sendEmail({
      to: await memberEmails(org.id, { adminsOnly: true }),
      subject: usage.blocked ? 'You have used all your FrictionLens runs this month' : `You have used ${usage.percent}% of your FrictionLens runs`,
      react: emailElements.usageWarning({
        organizationName: org.name,
        used: usage.used,
        limit: usage.limit,
        percent: usage.percent,
        billingUrl: appUrl('/app/settings/billing'),
      }),
    });
  } catch (err) {
    log.warn({ err: (err as Error).message, organizationId }, 'usage warning email failed');
  }
}
