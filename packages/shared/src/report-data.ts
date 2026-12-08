// The snapshot stored in Report.data (section 9): everything the report page and the PDF
// show, frozen at the time the batch finished.
import type { FindingCategory, FindingSource, RunStatus, Severity } from './enums';
import type { OpenFindingCounts } from './scoring';

export interface ReportBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ReportPersona {
  id: string;
  slug: string;
  name: string;
  age: number;
  summary: string;
  device: string;
  inputMode: string;
}

export interface ReportJourney {
  id: string;
  name: string;
  goal: string;
}

export interface ReportCell {
  personaId: string;
  journeyId: string;
  runId: string;
  status: RunStatus;
  avgConfusion: number | null;
  maxConfusion: number | null;
  outcomeReason: string | null;
  durationMs: number | null;
  steps: number;
}

export interface ReportFinding {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  category: FindingCategory;
  source: FindingSource;
  suggestedFix: string;
  pageUrl: string;
  personasAffected: string[];
  occurrences: number;
  regressed: boolean;
  /** Storage key of the screenshot of the step that produced it, if any. */
  screenshotKey: string | null;
  targetBox: ReportBox | null;
  viewport: { width: number; height: number } | null;
  /** The persona's think-aloud at that step. */
  quote: string | null;
  quotePersona: string | null;
  runId: string | null;
  stepIndex: number | null;
}

export interface ReportChange {
  id: string;
  title: string;
  severity: Severity;
  category: FindingCategory;
}

export interface ReportData {
  version: 1;
  site: { id: string; name: string; baseUrl: string; currency: string };
  batch: {
    id: string;
    createdAt: string;
    finishedAt: string | null;
    triggeredBy: string;
    commitSha: string | null;
    targetUrl: string;
  };
  counts: {
    runs: number;
    completed: number;
    abandoned: number;
    blocked: number;
    errored: number;
    canceled: number;
    openFindings: OpenFindingCounts;
  };
  revenue: {
    estimate: number | null;
    formula: string;
    monthlyVisitors: number | null;
    conversionRatePercent: number | null;
    averageOrderValue: number | null;
    abandonedShare: number | null;
  };
  personas: ReportPersona[];
  journeys: ReportJourney[];
  cells: ReportCell[];
  topFindings: ReportFinding[];
  changes: { new: ReportChange[]; regressed: ReportChange[]; resolved: ReportChange[]; previousReportId: string | null };
  timeToGoal: { journeyId: string; journeyName: string; medianMs: number }[];
  dropOffs: { path: string; count: number }[];
  pagesVisited: string[];
  summarySource: 'ai' | 'template';
  /** Organization branding at the time of the report. */
  branding: { watermark: boolean; whiteLabel: boolean; organizationName: string };
}
