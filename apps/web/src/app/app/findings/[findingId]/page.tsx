import { CheckCircle2, EyeOff, Lightbulb, PlayCircle, RotateCcw } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma, scoped } from '@fl/db';
import { FINDING_STATUS_LABELS, displayPath, formatDateTime, formatRelative, type FindingStatus } from '@fl/shared';
import { signedMediaPath } from '@fl/shared/server';
import { CategoryBadge, FindingStatusBadge, RunStatusBadge, SeverityBadge, SourceBadge } from '@/components/badges';
import { PersonaAvatar } from '@/components/common';
import { EvidenceDetails, parseEvidence } from '@/components/findings/evidence';
import { HighlightedScreenshot, asBox, asViewport } from '@/components/screenshot';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { personaColor } from '@/lib/personas';
import { requireTenant } from '@/lib/session';
import { setFindingStatusAction } from '../actions';

export const metadata: Metadata = { title: 'Finding' };

const STATUS_ACTIONS: { status: FindingStatus; label: string; icon: typeof CheckCircle2; variant: 'default' | 'outline' | 'ghost' }[] = [
  { status: 'RESOLVED', label: 'Mark resolved', icon: CheckCircle2, variant: 'default' },
  { status: 'IGNORED', label: 'Ignore', icon: EyeOff, variant: 'outline' },
  { status: 'OPEN', label: 'Reopen', icon: RotateCcw, variant: 'outline' },
];

interface HistoryEntry {
  at: Date;
  text: string;
  tone: 'neutral' | 'success' | 'critical' | 'accent';
}

export default async function FindingPage({ params }: { params: Promise<{ findingId: string }> }) {
  const { ctx } = await requireTenant();
  const { findingId } = await params;
  const finding = await prisma.finding.findFirst({
    where: scoped(ctx, { id: findingId }),
    include: {
      site: { select: { id: true, name: true } },
      occurrenceList: {
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: {
          run: {
            select: {
              id: true,
              status: true,
              createdAt: true,
              persona: { select: { name: true, slug: true, isBuiltIn: true } },
              journey: { select: { name: true } },
            },
          },
          step: { select: { index: true, url: true, pageTitle: true, screenshotUrl: true, targetBox: true, viewport: true, thought: true } },
        },
      },
    },
  });
  if (!finding) notFound();

  const audit = await prisma.auditLog.findMany({
    where: scoped(ctx, { targetType: 'Finding', targetId: finding.id }),
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  const evidence = parseEvidence(finding.evidence);
  const occurrences = finding.occurrenceList;
  const original = occurrences.at(-1) ?? null;

  // Up to three screenshots: where it was first recorded, then the latest sightings by other personas.
  const shots: { key: string; src: string; alt: string; caption: string; box: ReturnType<typeof asBox>; viewport: ReturnType<typeof asViewport>; tone: 'critical' | 'primary'; runId: string; stepIndex: number }[] = [];
  const seenPersonas = new Set<string>();
  const ordered = original ? [original, ...occurrences.filter((o) => o.id !== original.id)] : occurrences;
  for (const o of ordered) {
    if (shots.length >= 3) break;
    if (!o.step?.screenshotUrl || seenPersonas.has(o.personaSlug)) continue;
    seenPersonas.add(o.personaSlug);
    // The offending element's box was measured in one viewport; only reuse it on screenshots of that size.
    const stepViewport = asViewport(o.step.viewport);
    const evidenceFits = Boolean(
      evidence.box && evidence.viewport && stepViewport && evidence.viewport.width === stepViewport.width && evidence.viewport.height === stepViewport.height,
    );
    shots.push({
      key: o.id,
      src: signedMediaPath(o.step.screenshotUrl),
      alt: `${o.run.persona.name}'s screen at step ${o.step.index + 1} on ${displayPath(o.step.url)}`,
      caption: `${o.run.persona.name} · step ${o.step.index + 1} · ${formatDateTime(o.createdAt)}`,
      box: evidenceFits ? evidence.box : finding.source === 'AI' ? asBox(o.step.targetBox) : null,
      viewport: evidenceFits ? evidence.viewport : stepViewport,
      tone: evidenceFits ? 'critical' : 'primary',
      runId: o.run.id,
      stepIndex: o.step.index,
    });
  }

  const quotes = [...new Map(occurrences.filter((o) => o.step?.thought && finding.source === 'AI').map((o) => [o.run.persona.name, o.step!.thought])).entries()].slice(0, 3);
  if (!quotes.length && evidence.quote) quotes.push([original?.run.persona.name ?? 'Persona', evidence.quote]);

  const history: HistoryEntry[] = [
    { at: finding.firstSeenAt, text: `First detected${original ? ` by ${original.run.persona.name}` : ''}`, tone: 'accent' },
    ...occurrences
      .filter((o) => o.wasRegression)
      .map((o): HistoryEntry => ({ at: o.createdAt, text: `Detected again after it was resolved (${o.run.persona.name}): marked regressed`, tone: 'critical' })),
    ...audit.map((a): HistoryEntry => {
      const status = (a.metadata as { status?: FindingStatus } | null)?.status;
      const who = a.user?.name || a.user?.email || (a.userId ? 'A former member' : 'API');
      return {
        at: a.createdAt,
        text: `${who} marked it ${status ? FINDING_STATUS_LABELS[status].toLowerCase() : a.action.replace(/^finding\./, '')}`,
        tone: status === 'RESOLVED' ? 'success' : 'neutral',
      };
    }),
  ];
  history.sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Link href="/app" className="hover:text-foreground">
          Sites
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/app/sites/${finding.site.id}`} className="hover:text-foreground">
          {finding.site.name}
        </Link>
        <span aria-hidden>/</span>
        <Link href={`/app/sites/${finding.site.id}/findings`} className="hover:text-foreground">
          Findings
        </Link>
      </nav>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <SeverityBadge severity={finding.severity} />
            <FindingStatusBadge status={finding.status} regressed={finding.regressed} />
            <CategoryBadge category={finding.category} />
            <SourceBadge source={finding.source} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight break-words">{finding.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            On <span className="font-medium text-foreground">{displayPath(finding.pageUrl)}</span> · seen {finding.occurrences}× by {finding.personasAffected.length} persona
            {finding.personasAffected.length === 1 ? '' : 's'} · last seen {formatRelative(finding.lastSeenAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {STATUS_ACTIONS.filter((a) => a.status !== finding.status).map((a) => (
            <form key={a.status} action={setFindingStatusAction.bind(null, finding.id, a.status)}>
              <Button type="submit" variant={a.variant} size="sm">
                <a.icon aria-hidden /> {a.label}
              </Button>
            </form>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle as="h2">What happened</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <p className="text-sm leading-relaxed whitespace-pre-line">{finding.description}</p>
              {quotes.map(([name, quote]) => (
                <blockquote key={name} className="rounded-lg border-l-4 border-primary bg-muted/60 px-4 py-3 text-sm italic">
                  “{quote}”<footer className="mt-1 text-xs not-italic text-muted-foreground">— {name}</footer>
                </blockquote>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2">Evidence</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5">
              {shots.length === 0 ? <p className="text-sm text-muted-foreground">No screenshot was saved for this finding.</p> : null}
              {shots.map((s) => (
                <figure key={s.key} className="grid gap-2">
                  <HighlightedScreenshot src={s.src} alt={s.alt} box={s.box} viewport={s.viewport} tone={s.tone} marker={s.box ? '!' : undefined} />
                  <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {s.caption}
                      {s.box ? (s.tone === 'critical' ? ' · the outlined element is the problem' : ' · outlined: the element the persona was using') : ''}
                    </span>
                    <Link href={`/app/runs/${s.runId}?step=${s.stepIndex}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                      <PlayCircle className="size-3.5" aria-hidden /> Open in replay
                    </Link>
                  </figcaption>
                </figure>
              ))}
              <EvidenceDetails evidence={evidence} />
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card className="border-primary/30">
            <CardHeader>
              <CardTitle as="h2" className="flex items-center gap-2">
                <Lightbulb className="size-4 text-primary" aria-hidden /> Suggested fix
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed whitespace-pre-line">{finding.suggestedFix}</p>
              {finding.source === 'AI' ? (
                <p className="mt-3 text-xs text-muted-foreground">Written by the AI persona. Check it against the replay before you act on it.</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2">Status history</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="grid gap-3 border-l pl-4">
                {history.map((h, i) => (
                  <li key={i} className="relative text-sm">
                    <span
                      aria-hidden
                      className={`absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full ${
                        h.tone === 'success' ? 'bg-success' : h.tone === 'critical' ? 'bg-sev-critical' : h.tone === 'accent' ? 'bg-primary' : 'bg-muted-foreground'
                      }`}
                    />
                    <p>{h.text}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(h.at)}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>

      <section aria-labelledby="occurrences" className="mt-6">
        <h2 id="occurrences" className="mb-3 text-lg font-semibold">
          Every run where it occurred <Badge className="ml-1 align-middle">{occurrences.length}</Badge>
        </h2>
        <div className="rounded-lg border bg-card">
          <Table>
            <THead>
              <tr>
                <TH>Persona</TH>
                <TH>Journey</TH>
                <TH>Outcome</TH>
                <TH>Step</TH>
                <TH>When</TH>
                <TH>
                  <span className="sr-only">Replay</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {occurrences.map((o) => (
                <TR key={o.id}>
                  <TD>
                    <span className="flex items-center gap-2 font-medium">
                      <PersonaAvatar name={o.run.persona.name} color={personaColor(o.run.persona)} size="sm" />
                      {o.run.persona.name}
                    </span>
                  </TD>
                  <TD>{o.run.journey.name}</TD>
                  <TD>
                    <span className="flex flex-wrap gap-1">
                      <RunStatusBadge status={o.run.status} />
                      {o.wasRegression ? <Badge tone="critical">Regression</Badge> : null}
                    </span>
                  </TD>
                  <TD className="tabular-nums">{o.step ? o.step.index + 1 : '—'}</TD>
                  <TD className="text-xs whitespace-nowrap text-muted-foreground">{formatDateTime(o.createdAt)}</TD>
                  <TD>
                    <Link href={`/app/runs/${o.run.id}${o.step ? `?step=${o.step.index}` : ''}`} className="text-sm font-medium text-primary hover:underline">
                      Replay
                    </Link>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </section>
    </>
  );
}
