// Scoring functions for sites, batches and reports (section 9 of the build prompt).
import type { RunStatus, Severity } from './enums';

export interface RunForScoring {
  status: RunStatus;
  durationMs?: number | null;
  journeyId?: string;
  lastStepPath?: string | null;
  /** Confusion score (0-10) of every step in the run. */
  stepConfusions?: number[];
}

/** completed ÷ (completed + abandoned + blocked). Returns 0..1, or null when nothing finished. */
export function journeySuccessRate(runs: Pick<RunForScoring, 'status'>[]): number | null {
  let completed = 0;
  let counted = 0;
  for (const r of runs) {
    if (r.status === 'COMPLETED') completed++;
    if (r.status === 'COMPLETED' || r.status === 'ABANDONED' || r.status === 'BLOCKED') counted++;
  }
  return counted === 0 ? null : completed / counted;
}

/** Average step confusion across all runs × 10, on 0..100 (higher is worse). */
export function frictionScore(runs: Pick<RunForScoring, 'stepConfusions'>[]): number {
  let sum = 0;
  let count = 0;
  for (const r of runs) {
    for (const c of r.stepConfusions ?? []) {
      sum += clamp(c, 0, 10);
      count++;
    }
  }
  return count === 0 ? 0 : round1((sum / count) * 10);
}

export interface OpenFindingCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export function countBySeverity(findings: { severity: Severity }[]): OpenFindingCounts {
  const out: OpenFindingCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) {
    if (f.severity === 'CRITICAL') out.critical++;
    else if (f.severity === 'HIGH') out.high++;
    else if (f.severity === 'MEDIUM') out.medium++;
    else out.low++;
  }
  return out;
}

/**
 * 0.5 × success rate × 100 + 0.5 × max(0, 100 − (25·critical + 10·high + 3·medium + 1·low)).
 * Counts open findings only. A batch with no finished runs uses a success rate of 0.
 */
export function healthScore(successRate: number | null, open: OpenFindingCounts): number {
  const penalty = 25 * open.critical + 10 * open.high + 3 * open.medium + 1 * open.low;
  const findingsPart = Math.max(0, 100 - penalty);
  return round1(0.5 * (successRate ?? 0) * 100 + 0.5 * findingsPart);
}

/** Median duration of completed runs, grouped by journey. */
export function timeToGoalByJourney(runs: RunForScoring[]): Record<string, number> {
  const byJourney = new Map<string, number[]>();
  for (const r of runs) {
    if (r.status !== 'COMPLETED' || r.durationMs == null || !r.journeyId) continue;
    const list = byJourney.get(r.journeyId) ?? [];
    list.push(r.durationMs);
    byJourney.set(r.journeyId, list);
  }
  const out: Record<string, number> = {};
  for (const [journeyId, durations] of byJourney) out[journeyId] = median(durations);
  return out;
}

/** Page path of the last step of each abandoned run, grouped and counted (most common first). */
export function dropOffPoints(runs: RunForScoring[]): { path: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of runs) {
    if (r.status !== 'ABANDONED' || !r.lastStepPath) continue;
    counts.set(r.lastStepPath, (counts.get(r.lastStepPath) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
}

export const REVENUE_AT_RISK_DAMPENING = 0.3;

export interface RevenueInputs {
  monthlyVisitors: number | null | undefined;
  /** Conversion rate in percent, e.g. 2.5 for 2.5%. */
  conversionRatePercent: number | null | undefined;
  averageOrderValue: number | null | undefined;
}

/**
 * monthly visitors × conversion rate × average order value × share of personas that
 * abandoned the purchase journey × 0.3. Returns null unless the owner entered all three numbers.
 */
export function revenueAtRisk(inputs: RevenueInputs, abandonedShare: number): number | null {
  const { monthlyVisitors, conversionRatePercent, averageOrderValue } = inputs;
  if (monthlyVisitors == null || conversionRatePercent == null || averageOrderValue == null) return null;
  if (monthlyVisitors <= 0 || conversionRatePercent <= 0 || averageOrderValue <= 0) return null;
  const value =
    monthlyVisitors *
    (conversionRatePercent / 100) *
    averageOrderValue *
    clamp(abandonedShare, 0, 1) *
    REVENUE_AT_RISK_DAMPENING;
  return Math.round(value);
}

export const REVENUE_AT_RISK_FORMULA =
  'monthly visitors × conversion rate × average order value × share of personas that abandoned the purchase journey × 0.3';

/** Share of purchase-journey runs (COMPLETED/ABANDONED/BLOCKED) that did not complete. */
export function abandonedShare(purchaseRuns: Pick<RunForScoring, 'status'>[]): number {
  const rate = journeySuccessRate(purchaseRuns);
  return rate == null ? 0 : 1 - rate;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Color band for a 0-10 confusion score. */
export function confusionBand(confusion: number): 'low' | 'medium' | 'high' {
  if (confusion >= 7) return 'high';
  if (confusion >= 4) return 'medium';
  return 'low';
}

/** Color band for a 0-100 health score (higher is better). */
export function healthBand(score: number): 'good' | 'fair' | 'poor' {
  if (score >= 75) return 'good';
  if (score >= 50) return 'fair';
  return 'poor';
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
