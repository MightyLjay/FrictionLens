import type { Metadata } from 'next';
import { hasRole } from '@fl/db';
import { BOT_UA_SUFFIX } from '@fl/shared';
import { env } from '@fl/shared/server';
import { ConfirmSubmit, CopyButton } from '@/components/client';
import { ActionForm } from '@/components/settings/action-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireTenant } from '@/lib/session';
import { regenerateAllowlistAction } from '../actions';

export const metadata: Metadata = { title: 'Allowlist' };

function CodeLine({ value, label }: { value: string; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 rounded bg-muted px-2 py-1 font-mono text-xs break-all">{value}</code>
      <CopyButton value={value} label={label} />
    </div>
  );
}

export default async function AllowlistPage() {
  const { org, ctx } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const ips = (env().WORKER_PUBLIC_IPS ?? '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
  const cloudflareRule = `(http.request.headers["x-frictionlens-token"][0] eq "${org.allowlistToken}")`;

  return (
    <div className="grid gap-6 lg:max-w-3xl">
      <p className="text-sm text-muted-foreground">
        FrictionLens never solves CAPTCHAs or works around bot protection. If a persona hits a bot wall, the run ends as <strong>Blocked</strong> and you get a finding
        explaining how to let the tester through. Use any of the three signals below in your firewall, CDN or bot-protection rules.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>1. Request header</CardTitle>
          <CardDescription>
            Every request the tester makes to your site&apos;s own domain includes this header. It is unique to {org.name}; keep it private. If your site redirects the
            tester to another domain, the browser sends the header there too, so use it to skip bot checks and rate limits, never to skip sign-in, and regenerate it if
            it leaks.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <CodeLine value={`X-FrictionLens-Token: ${org.allowlistToken}`} label="Copy header" />
          <details className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Example: Cloudflare WAF custom rule</summary>
            <p className="mt-2 text-muted-foreground">
              Security → WAF → Custom rules → Create rule. Use “Edit expression”, paste this, and choose the action <strong>Skip</strong> (all remaining custom rules, rate
              limiting and Super Bot Fight Mode).
            </p>
            <div className="mt-2">
              <CodeLine value={cloudflareRule} label="Copy rule" />
            </div>
          </details>
          {admin ? (
            <ActionForm action={regenerateAllowlistAction} inline className="max-w-2xl">
              <ConfirmSubmit
                size="sm"
                variant="outline"
                message="Create a new token? Your current allowlist rules stop matching until you update them."
              >
                Regenerate token
              </ConfirmSubmit>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. User agent</CardTitle>
          <CardDescription>The tester&apos;s browser keeps its normal user agent for the persona&apos;s device and appends this tag, so it shows up clearly in your logs.</CardDescription>
        </CardHeader>
        <CardContent>
          <CodeLine value={BOT_UA_SUFFIX} />
          <p className="mt-2 text-xs text-muted-foreground">Anyone can send a user agent, so allowlist on the header or IP addresses rather than this alone.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. IP addresses</CardTitle>
          <CardDescription>The public addresses the test workers connect from.</CardDescription>
        </CardHeader>
        <CardContent>
          {ips.length ? (
            <ul className="grid gap-2">
              {ips.map((ip) => (
                <li key={ip}>
                  <CodeLine value={ip} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No fixed worker addresses are published for this installation (the operator can list them in WORKER_PUBLIC_IPS). Use the header instead.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
