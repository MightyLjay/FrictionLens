import type { Metadata } from 'next';
import Link from 'next/link';
import { appUrl } from '@fl/shared/server';
import { CopyButton } from '@/components/client';
import { Badge } from '@/components/ui/badge';
import { EXAMPLE_BATCH, EXAMPLE_FINDING } from '@/lib/openapi';

export const metadata: Metadata = {
  title: 'API reference',
  description: 'Start FrictionLens test batches from CI, read results and triage findings with the REST API and signed webhooks.',
};

function Code({ children }: { children: string }) {
  return (
    <div className="relative">
      <pre tabIndex={0} className="overflow-x-auto rounded-lg border bg-muted p-4 pr-24 font-mono text-xs leading-relaxed">{children}</pre>
      <div className="absolute top-2 right-2">
        <CopyButton value={children} />
      </div>
    </div>
  );
}

function Endpoint({ method, path, id, children }: { method: string; path: string; id: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-20 gap-3 border-t pt-8">
      <h3 id={`${id}-title`} className="flex flex-wrap items-center gap-2 font-mono text-base font-semibold">
        <Badge tone={method === 'GET' ? 'success' : method === 'POST' ? 'accent' : 'warning'}>{method}</Badge>
        {path}
      </h3>
      {children}
    </section>
  );
}

export default function ApiDocsPage() {
  const base = appUrl('/api/v1');
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[13rem_1fr]">
      <aside className="hidden lg:block">
        <nav aria-label="On this page" className="sticky top-20 grid gap-1 text-sm">
          {[
            ['#auth', 'Authentication'],
            ['#errors', 'Errors and limits'],
            ['#create-batch', 'Start a batch'],
            ['#get-batch', 'Get a batch'],
            ['#list-findings', 'List findings'],
            ['#update-finding', 'Update a finding'],
            ['#webhooks', 'Webhooks'],
            ['#github-action', 'GitHub Action'],
          ].map(([href, label]) => (
            <a key={href} href={href} className="rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              {label}
            </a>
          ))}
        </nav>
      </aside>

      <article className="grid min-w-0 gap-8">
        <header className="grid gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">FrictionLens API</h1>
          <p className="max-w-2xl text-muted-foreground">
            Start test batches from your deploy pipeline, wait for results, and keep findings in sync with your issue tracker. The API is included in the Growth and Agency
            plans. Base URL: <code className="rounded bg-muted px-1 font-mono text-sm">{base}</code>
          </p>
          <p className="text-sm">
            Machine-readable description:{' '}
            <Link href="/api/v1/openapi.json" className="text-primary underline underline-offset-2">
              OpenAPI 3.1 (openapi.json)
            </Link>
          </p>
        </header>

        <section id="auth" aria-labelledby="auth-title" className="grid scroll-mt-20 gap-3">
          <h2 id="auth-title" className="text-xl font-semibold">
            Authentication
          </h2>
          <p className="text-sm text-muted-foreground">
            Create a key in <strong>Settings → API keys</strong> and send it as a bearer token. Keys belong to an organization and can reach every site in it. Keep them in
            your CI secrets; the full key is shown only once.
          </p>
          <Code>{`curl ${base}/batches/BATCH_ID \\
  -H "Authorization: Bearer $FRICTIONLENS_API_KEY"`}</Code>
        </section>

        <section id="errors" aria-labelledby="errors-title" className="grid scroll-mt-20 gap-3">
          <h2 id="errors-title" className="text-xl font-semibold">
            Errors and limits
          </h2>
          <p className="text-sm text-muted-foreground">
            Each key may make 60 requests per minute. Every response carries <code className="font-mono text-xs">X-RateLimit-Limit</code>,{' '}
            <code className="font-mono text-xs">X-RateLimit-Remaining</code> and <code className="font-mono text-xs">X-RateLimit-Reset</code> (Unix time); a 429 also
            carries <code className="font-mono text-xs">Retry-After</code>. Errors share one shape:
          </p>
          <Code>{JSON.stringify({ error: { code: 'plan_limit_reached', message: 'This batch needs 8 runs but only 3 of your 250 monthly runs are left.' } }, null, 2)}</Code>
          <ul className="grid gap-1 text-sm text-muted-foreground">
            <li>
              <strong className="text-foreground">400</strong> invalid_request / invalid_json · <strong className="text-foreground">401</strong> unauthorized ·{' '}
              <strong className="text-foreground">402</strong> plan_limit_reached · <strong className="text-foreground">403</strong> forbidden / plan_upgrade_required
            </li>
            <li>
              <strong className="text-foreground">404</strong> not_found · <strong className="text-foreground">429</strong> rate_limited ·{' '}
              <strong className="text-foreground">503</strong> unavailable (the job queue is down; retry later)
            </li>
          </ul>
        </section>

        <section aria-labelledby="endpoints-title" className="grid gap-8">
          <h2 id="endpoints-title" className="text-xl font-semibold">
            Endpoints
          </h2>

          <Endpoint method="POST" path="/sites/{siteId}/batches" id="create-batch">
            <p className="text-sm text-muted-foreground">
              Queues one run per persona × journey. All fields are optional. Without <code className="font-mono text-xs">journeyIds</code> and{' '}
              <code className="font-mono text-xs">personaIds</code>, the site&apos;s on-deploy schedule decides (otherwise every journey of the site with the four default
              personas). <code className="font-mono text-xs">targetUrlOverride</code> must be on the verified domain or match its verified wildcard, for example{' '}
              <code className="font-mono text-xs">*.preview.example.com</code>. The site ID is in the dashboard URL.
            </p>
            <Code>{`curl -X POST ${base}/sites/SITE_ID/batches \\
  -H "Authorization: Bearer $FRICTIONLENS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"targetUrlOverride":"https://pr-42.preview.example.com","commitSha":"a1b2c3d"}'`}</Code>
            <p className="text-sm text-muted-foreground">Responds 201 with the batch (same shape as below, status QUEUED).</p>
          </Endpoint>

          <Endpoint method="GET" path="/batches/{batchId}" id="get-batch">
            <p className="text-sm text-muted-foreground">
              Poll every 10–30 seconds until <code className="font-mono text-xs">finished</code> is true. <code className="font-mono text-xs">newFindings</code> counts
              problems first seen in this batch; <code className="font-mono text-xs">report</code> is null until the report is built, shortly after the batch finishes.
            </p>
            <Code>{JSON.stringify(EXAMPLE_BATCH, null, 2)}</Code>
          </Endpoint>

          <Endpoint method="GET" path="/sites/{siteId}/findings" id="list-findings">
            <p className="text-sm text-muted-foreground">
              Filters: <code className="font-mono text-xs">status</code> (OPEN, RESOLVED, IGNORED), <code className="font-mono text-xs">severity</code>,{' '}
              <code className="font-mono text-xs">category</code>, <code className="font-mono text-xs">persona</code> (name), <code className="font-mono text-xs">page</code>{' '}
              (part of the URL), <code className="font-mono text-xs">limit</code> (1–200, default 50) and <code className="font-mono text-xs">cursor</code> (the previous
              page&apos;s <code className="font-mono text-xs">nextCursor</code>).
            </p>
            <Code>{`curl "${base}/sites/SITE_ID/findings?status=OPEN&severity=HIGH" \\
  -H "Authorization: Bearer $FRICTIONLENS_API_KEY"`}</Code>
            <Code>{JSON.stringify({ data: [EXAMPLE_FINDING], nextCursor: null }, null, 2)}</Code>
          </Endpoint>

          <Endpoint method="PATCH" path="/findings/{findingId}" id="update-finding">
            <p className="text-sm text-muted-foreground">
              Set <code className="font-mono text-xs">status</code> to OPEN, RESOLVED or IGNORED. A resolved finding that shows up again reopens as regressed; ignored
              findings stay ignored. Responds with the updated finding.
            </p>
            <Code>{`curl -X PATCH ${base}/findings/FINDING_ID \\
  -H "Authorization: Bearer $FRICTIONLENS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"RESOLVED"}'`}</Code>
          </Endpoint>
        </section>

        <section id="webhooks" aria-labelledby="webhooks-title" className="grid scroll-mt-20 gap-3 border-t pt-8">
          <h2 id="webhooks-title" className="text-xl font-semibold">
            Webhooks
          </h2>
          <p className="text-sm text-muted-foreground">
            Add endpoints in <strong>Settings → Webhooks</strong>. Events: <code className="font-mono text-xs">batch.completed</code>,{' '}
            <code className="font-mono text-xs">finding.created</code> and <code className="font-mono text-xs">finding.regressed</code>. Each POST has a JSON body{' '}
            <code className="font-mono text-xs">{'{ event, createdAt, data }'}</code> and the headers <code className="font-mono text-xs">X-FrictionLens-Event</code>,{' '}
            <code className="font-mono text-xs">X-FrictionLens-Delivery</code> (unique; use it to drop duplicates) and{' '}
            <code className="font-mono text-xs">X-FrictionLens-Signature: t=&lt;unix&gt;,v1=&lt;hex&gt;</code>, an HMAC-SHA256 of{' '}
            <code className="font-mono text-xs">{'`${t}.${rawBody}`'}</code> with your signing secret. Any 2xx response counts as delivered; otherwise we retry 3 times with
            exponential backoff.
          </p>
          <Code>{`import crypto from 'node:crypto';

export function verifyFrictionLens(secret, rawBody, header) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(\`\${parts.t}.\${rawBody}\`).digest('hex');
  return expected.length === parts.v1?.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}`}</Code>
        </section>

        <section id="github-action" aria-labelledby="gha-title" className="grid scroll-mt-20 gap-3 border-t pt-8">
          <h2 id="gha-title" className="text-xl font-semibold">
            GitHub Action
          </h2>
          <p className="text-sm text-muted-foreground">
            The repository includes a composite action at <code className="font-mono text-xs">.github/actions/frictionlens</code>. It starts a batch on your preview URL,
            waits for it, writes a summary to the job and fails the job when the batch finds a new critical problem.
          </p>
          <Code>{`- uses: ./.github/actions/frictionlens
  with:
    api-key: \${{ secrets.FRICTIONLENS_API_KEY }}
    site-id: \${{ vars.FRICTIONLENS_SITE_ID }}
    target-url: \${{ steps.deploy.outputs.preview-url }}
    api-url: ${appUrl()}`}</Code>
        </section>
      </article>
    </div>
  );
}
