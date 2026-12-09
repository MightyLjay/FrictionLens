import { ExternalLink } from 'lucide-react';
import { formatNumber } from '@fl/shared';
import { asBox, asViewport, type Box } from '@/components/screenshot';

/** The evidence a finding was recorded with (see FindingEvidence in packages/agent). */
export interface Evidence {
  quote: string | null;
  selector: string | null;
  html: string | null;
  requestUrl: string | null;
  status: number | null;
  message: string | null;
  metrics: Record<string, number>;
  nodes: { selector: string; html: string }[];
  helpUrl: string | null;
  amounts: { label: string; amount: number }[];
  box: Box | null;
  viewport: { width: number; height: number } | null;
}

export function parseEvidence(raw: unknown): Evidence {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  const metrics: Record<string, number> = {};
  if (e.metrics && typeof e.metrics === 'object') {
    for (const [k, v] of Object.entries(e.metrics as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v)) metrics[k] = v;
  }
  const nodes = Array.isArray(e.nodes)
    ? e.nodes
        .filter((n): n is Record<string, unknown> => !!n && typeof n === 'object')
        .map((n) => ({ selector: String(n.selector ?? ''), html: String(n.html ?? '') }))
    : [];
  const amounts = Array.isArray(e.amounts)
    ? e.amounts
        .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && typeof (a as Record<string, unknown>).amount === 'number')
        .map((a) => ({ label: String(a.label ?? ''), amount: a.amount as number }))
    : [];
  const helpUrl = str(e.helpUrl);
  return {
    quote: str(e.quote),
    selector: str(e.selector),
    html: str(e.html),
    requestUrl: str(e.requestUrl),
    status: typeof e.status === 'number' ? e.status : null,
    message: str(e.message),
    metrics,
    nodes,
    // Only link out to http(s) documentation.
    helpUrl: helpUrl && /^https?:\/\//i.test(helpUrl) ? helpUrl : null,
    amounts,
    box: asBox(e.box),
    viewport: asViewport(e.viewport),
  };
}

const METRIC_LABELS: Record<string, (v: number) => string> = {
  lcpMs: (v) => `Largest contentful paint: ${(v / 1000).toFixed(1)} s`,
  cls: (v) => `Cumulative layout shift: ${v.toFixed(2)}`,
  bytes: (v) => `Size: ${v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)} MB` : `${Math.round(v / 1000)} KB`}`,
  overflowPx: (v) => `Horizontal overflow: ${formatNumber(Math.round(v))} px`,
};

/** Technical details behind a finding: element, request, error, measurements. */
export function EvidenceDetails({ evidence }: { evidence: Evidence }) {
  const metricLines = Object.entries(evidence.metrics).map(([k, v]) => METRIC_LABELS[k]?.(v) ?? `${k}: ${formatNumber(v)}`);
  const hasAnything =
    evidence.selector || evidence.html || evidence.requestUrl || evidence.message || metricLines.length || evidence.nodes.length || evidence.amounts.length || evidence.helpUrl;
  if (!hasAnything) return null;
  return (
    <dl className="grid gap-3 text-sm">
      {evidence.selector ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Element</dt>
          <dd>
            <code className="break-all">{evidence.selector}</code>
          </dd>
        </div>
      ) : null}
      {evidence.html ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">HTML</dt>
          <dd>
            <pre tabIndex={0} className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{evidence.html}</pre>
          </dd>
        </div>
      ) : null}
      {evidence.nodes.length > 1 ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Other elements with the same problem</dt>
          <dd>
            <ul className="mt-1 grid gap-1">
              {evidence.nodes.slice(1).map((n, i) => (
                <li key={i}>
                  <code className="text-xs break-all">{n.selector}</code>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {evidence.requestUrl ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Request</dt>
          <dd className="break-all">
            <code>{evidence.requestUrl}</code>
            {evidence.status ? <span className="ml-2 text-muted-foreground">HTTP {evidence.status}</span> : null}
          </dd>
        </div>
      ) : null}
      {evidence.message ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Message</dt>
          <dd>
            <pre tabIndex={0} className="mt-1 max-h-40 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{evidence.message}</pre>
          </dd>
        </div>
      ) : null}
      {metricLines.length ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Measured</dt>
          <dd>
            <ul className="grid gap-0.5">
              {metricLines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {evidence.amounts.length ? (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Amounts on the page</dt>
          <dd>
            <ul className="grid gap-0.5 tabular-nums">
              {evidence.amounts.map((a, i) => (
                <li key={i}>
                  {a.label}: {a.amount.toFixed(2)}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {evidence.helpUrl ? (
        <div>
          <dt className="sr-only">Reference</dt>
          <dd>
            <a href={evidence.helpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              How to fix this rule <ExternalLink className="size-3.5" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </dd>
        </div>
      ) : null}
    </dl>
  );
}
