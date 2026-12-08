// React Email templates for every email FrictionLens sends.
import { Button, Heading, Link, Section, Text } from '@react-email/components';
import type { Severity } from '@fl/shared';
import { buttonStyle, colors, EmailLayout, mutedStyle, textStyle } from './layout';

const headingStyle = { fontSize: 20, lineHeight: '28px', margin: '0 0 16px', color: colors.text };

export function MagicLinkEmail({ url, host }: { url: string; host: string }) {
  return (
    <EmailLayout preview="Your sign-in link for FrictionLens">
      <Heading as="h1" style={headingStyle}>
        Sign in to FrictionLens
      </Heading>
      <Text style={textStyle}>Click the button to sign in to {host}. The link works once and expires in 24 hours.</Text>
      <Button href={url} style={buttonStyle}>
        Sign in
      </Button>
      <Text style={{ ...mutedStyle, marginTop: 20 }}>If you did not ask for this email, you can ignore it.</Text>
    </EmailLayout>
  );
}

export interface AlertFinding {
  title: string;
  severity: Severity;
  personas: string[];
  regressed: boolean;
}

export function FindingsAlertEmail({
  siteName,
  findings,
  reportUrl,
}: {
  siteName: string;
  findings: AlertFinding[];
  reportUrl: string;
}) {
  const regressed = findings.filter((f) => f.regressed).length;
  return (
    <EmailLayout preview={`${findings.length} new or returning problem${findings.length === 1 ? '' : 's'} on ${siteName}`}>
      <Heading as="h1" style={headingStyle}>
        {findings.length} {findings.length === 1 ? 'problem needs' : 'problems need'} attention on {siteName}
      </Heading>
      <Text style={textStyle}>
        The latest test batch found {findings.length - regressed} new {findings.length - regressed === 1 ? 'problem' : 'problems'}
        {regressed ? ` and ${regressed} that came back after being resolved` : ''}.
      </Text>
      <Section style={{ margin: '0 0 20px' }}>
        {findings.slice(0, 10).map((f, i) => (
          <Text key={i} style={{ ...textStyle, margin: '0 0 10px' }}>
            <span style={{ color: colors[f.severity.toLowerCase() as 'critical' | 'high' | 'medium' | 'low'], fontWeight: 700 }}>
              {f.severity}
            </span>
            {f.regressed ? ' · regressed' : ''} — {f.title}
            <br />
            <span style={{ color: colors.muted, fontSize: 13 }}>Personas affected: {f.personas.join(', ') || '—'}</span>
          </Text>
        ))}
      </Section>
      <Button href={reportUrl} style={buttonStyle}>
        Open the report
      </Button>
    </EmailLayout>
  );
}

export function UsageWarningEmail({
  organizationName,
  used,
  limit,
  percent,
  billingUrl,
}: {
  organizationName: string;
  used: number;
  limit: number;
  percent: number;
  billingUrl: string;
}) {
  const blocked = used >= limit;
  return (
    <EmailLayout preview={blocked ? 'You have used all your test runs this month' : `You have used ${percent}% of your test runs`}>
      <Heading as="h1" style={headingStyle}>
        {blocked ? 'You have used all your runs this month' : `You have used ${percent}% of this month's runs`}
      </Heading>
      <Text style={textStyle}>
        {organizationName} has used {used} of the {limit} test runs included in its plan this billing period.
        {blocked ? ' New tests are paused until the period resets or you upgrade.' : ' New tests stop when you reach the limit.'}
      </Text>
      <Button href={billingUrl} style={buttonStyle}>
        See plans and usage
      </Button>
    </EmailLayout>
  );
}

export function ScheduleSkippedEmail({
  siteName,
  scheduleName,
  reason,
  billingUrl,
}: {
  siteName: string;
  scheduleName: string;
  reason: string;
  billingUrl: string;
}) {
  return (
    <EmailLayout preview={`Scheduled tests for ${siteName} were skipped`}>
      <Heading as="h1" style={headingStyle}>
        Scheduled tests for {siteName} were skipped
      </Heading>
      <Text style={textStyle}>
        The schedule “{scheduleName}” did not run: {reason}
      </Text>
      <Button href={billingUrl} style={buttonStyle}>
        Review your plan
      </Button>
    </EmailLayout>
  );
}

export function SiteUnverifiedEmail({ siteName, siteUrl, settingsUrl }: { siteName: string; siteUrl: string; settingsUrl: string }) {
  return (
    <EmailLayout preview={`We could not confirm that you still own ${siteName}`}>
      <Heading as="h1" style={headingStyle}>
        Tests are paused for {siteName}
      </Heading>
      <Text style={textStyle}>
        FrictionLens re-checks site ownership every 30 days. The latest check of {siteUrl} did not find your verification
        record, so tests for this site are paused until it passes again.
      </Text>
      <Button href={settingsUrl} style={buttonStyle}>
        Verify again
      </Button>
    </EmailLayout>
  );
}

export function InviteEmail({ organizationName, inviterName, url }: { organizationName: string; inviterName: string; url: string }) {
  return (
    <EmailLayout preview={`${inviterName} invited you to ${organizationName} on FrictionLens`}>
      <Heading as="h1" style={headingStyle}>
        Join {organizationName} on FrictionLens
      </Heading>
      <Text style={textStyle}>
        {inviterName} invited you to review website test results with the {organizationName} team. The invitation expires in 7
        days.
      </Text>
      <Button href={url} style={buttonStyle}>
        Accept the invitation
      </Button>
    </EmailLayout>
  );
}

type PropsOf<T> = T extends (props: infer P) => unknown ? P : never;

/** Element factories, so callers that do not use JSX (or React) can build emails. */
export const emailElements = {
  magicLink: (p: PropsOf<typeof MagicLinkEmail>) => <MagicLinkEmail {...p} />,
  findingsAlert: (p: PropsOf<typeof FindingsAlertEmail>) => <FindingsAlertEmail {...p} />,
  usageWarning: (p: PropsOf<typeof UsageWarningEmail>) => <UsageWarningEmail {...p} />,
  scheduleSkipped: (p: PropsOf<typeof ScheduleSkippedEmail>) => <ScheduleSkippedEmail {...p} />,
  siteUnverified: (p: PropsOf<typeof SiteUnverifiedEmail>) => <SiteUnverifiedEmail {...p} />,
  invite: (p: PropsOf<typeof InviteEmail>) => <InviteEmail {...p} />,
  paymentFailed: (p: PropsOf<typeof PaymentFailedEmail>) => <PaymentFailedEmail {...p} />,
};

export function PaymentFailedEmail({ organizationName, billingUrl }: { organizationName: string; billingUrl: string }) {
  return (
    <EmailLayout preview="Your FrictionLens payment did not go through">
      <Heading as="h1" style={headingStyle}>
        Your payment did not go through
      </Heading>
      <Text style={textStyle}>
        Stripe could not charge the card on file for {organizationName}. Update your payment method to keep your plan and
        scheduled tests running.
      </Text>
      <Button href={billingUrl} style={buttonStyle}>
        Update payment method
      </Button>
      <Text style={{ ...mutedStyle, marginTop: 20 }}>
        Questions? Reply to this email or visit <Link href={billingUrl}>your billing page</Link>.
      </Text>
    </EmailLayout>
  );
}
