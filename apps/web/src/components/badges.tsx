import { Bot, Cpu } from 'lucide-react';
import {
  CATEGORY_LABELS,
  FINDING_STATUS_LABELS,
  RUN_STATUS_LABELS,
  SEVERITY_LABELS,
  confusionBand,
  type FindingCategory,
  type FindingSource,
  type FindingStatus,
  type RunStatus,
  type Severity,
} from '@fl/shared';
import { Badge, type BadgeTone } from '@/components/ui/badge';

const SEVERITY_TONE: Record<Severity, BadgeTone> = { CRITICAL: 'critical', HIGH: 'high', MEDIUM: 'medium', LOW: 'low' };

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={SEVERITY_TONE[severity]}>{SEVERITY_LABELS[severity]}</Badge>;
}

const RUN_TONE: Record<RunStatus, BadgeTone> = {
  QUEUED: 'neutral',
  RUNNING: 'accent',
  COMPLETED: 'success',
  ABANDONED: 'warning',
  BLOCKED: 'danger',
  ERROR: 'danger',
  CANCELED: 'neutral',
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  return (
    <Badge tone={RUN_TONE[status]}>
      {status === 'RUNNING' ? <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden /> : null}
      {RUN_STATUS_LABELS[status]}
    </Badge>
  );
}

const FINDING_STATUS_TONE: Record<FindingStatus, BadgeTone> = { OPEN: 'accent', RESOLVED: 'success', IGNORED: 'neutral' };

export function FindingStatusBadge({ status, regressed }: { status: FindingStatus; regressed?: boolean }) {
  return (
    <span className="inline-flex gap-1">
      <Badge tone={FINDING_STATUS_TONE[status]}>{FINDING_STATUS_LABELS[status]}</Badge>
      {regressed ? <Badge tone="critical">Regressed</Badge> : null}
    </span>
  );
}

export function CategoryBadge({ category }: { category: FindingCategory }) {
  return <Badge>{CATEGORY_LABELS[category]}</Badge>;
}

export function SourceBadge({ source }: { source: FindingSource }) {
  return source === 'AI' ? (
    <Badge tone="accent" title="Written by the AI persona; check it against the replay">
      <Bot aria-hidden /> AI-generated
    </Badge>
  ) : (
    <Badge title="Found by an automatic check (axe-core, performance or network)">
      <Cpu aria-hidden /> Automatic check
    </Badge>
  );
}

export function ConfusionBadge({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value == null) return <Badge className={className}>–</Badge>;
  const band = confusionBand(value);
  const tone: BadgeTone = band === 'high' ? 'critical' : band === 'medium' ? 'warning' : 'success';
  const rounded = Math.round(value * 10) / 10;
  return (
    <Badge tone={tone} className={className} title={`Confusion ${rounded} out of 10`}>
      <span className="sr-only">Confusion </span>
      {rounded}/10
    </Badge>
  );
}
