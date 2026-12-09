import { describe, expect, it } from 'vitest';
import {
  abandonedShare,
  countBySeverity,
  dropOffPoints,
  frictionScore,
  healthBand,
  healthScore,
  journeySuccessRate,
  median,
  revenueAtRisk,
  timeToGoalByJourney,
} from '../src/scoring';

describe('journeySuccessRate', () => {
  it('divides completed runs by completed + abandoned + blocked', () => {
    expect(journeySuccessRate([{ status: 'COMPLETED' }, { status: 'ABANDONED' }, { status: 'BLOCKED' }, { status: 'COMPLETED' }])).toBe(0.5);
  });

  it('ignores errors, cancellations and unfinished runs', () => {
    expect(journeySuccessRate([{ status: 'COMPLETED' }, { status: 'ERROR' }, { status: 'CANCELED' }, { status: 'RUNNING' }])).toBe(1);
  });

  it('is null when no run finished', () => {
    expect(journeySuccessRate([])).toBeNull();
    expect(journeySuccessRate([{ status: 'ERROR' }])).toBeNull();
  });
});

describe('frictionScore', () => {
  it('is the average step confusion times 10', () => {
    expect(frictionScore([{ stepConfusions: [2, 4] }, { stepConfusions: [6] }])).toBe(40);
  });

  it('clamps out-of-range confusion and handles no steps', () => {
    expect(frictionScore([{ stepConfusions: [15, -3] }])).toBe(50);
    expect(frictionScore([])).toBe(0);
  });
});

describe('healthScore', () => {
  it('weights success rate and open findings equally', () => {
    // 0.5 × 80 + 0.5 × (100 − 25 − 10 − 3 − 1) = 40 + 30.5
    expect(healthScore(0.8, { critical: 1, high: 1, medium: 1, low: 1 })).toBe(70.5);
  });

  it('never lets the findings part go below zero', () => {
    expect(healthScore(1, { critical: 10, high: 0, medium: 0, low: 0 })).toBe(50);
  });

  it('treats a batch with no finished runs as 0% success', () => {
    expect(healthScore(null, { critical: 0, high: 0, medium: 0, low: 0 })).toBe(50);
  });

  it('bands scores', () => {
    expect(healthBand(75)).toBe('good');
    expect(healthBand(50)).toBe('fair');
    expect(healthBand(49.9)).toBe('poor');
  });
});

describe('countBySeverity', () => {
  it('counts each severity', () => {
    expect(countBySeverity([{ severity: 'CRITICAL' }, { severity: 'HIGH' }, { severity: 'HIGH' }, { severity: 'LOW' }])).toEqual({
      critical: 1,
      high: 2,
      medium: 0,
      low: 1,
    });
  });
});

describe('revenueAtRisk', () => {
  const inputs = { monthlyVisitors: 10_000, conversionRatePercent: 2, averageOrderValue: 50 };

  it('applies the documented formula with the 0.3 dampening', () => {
    // 10000 × 0.02 × 50 × 0.5 × 0.3
    expect(revenueAtRisk(inputs, 0.5)).toBe(1500);
  });

  it('is null unless all three numbers are entered and positive', () => {
    expect(revenueAtRisk({ ...inputs, averageOrderValue: null }, 0.5)).toBeNull();
    expect(revenueAtRisk({ ...inputs, monthlyVisitors: 0 }, 0.5)).toBeNull();
  });

  it('uses the abandoned share of purchase runs', () => {
    expect(abandonedShare([{ status: 'COMPLETED' }, { status: 'ABANDONED' }, { status: 'ABANDONED' }, { status: 'BLOCKED' }])).toBe(0.75);
    expect(abandonedShare([])).toBe(0);
  });
});

describe('time to goal and drop-off points', () => {
  it('takes the median duration of completed runs per journey', () => {
    const runs = [
      { status: 'COMPLETED' as const, durationMs: 10, journeyId: 'a' },
      { status: 'COMPLETED' as const, durationMs: 30, journeyId: 'a' },
      { status: 'ABANDONED' as const, durationMs: 99, journeyId: 'a' },
      { status: 'COMPLETED' as const, durationMs: 5, journeyId: 'b' },
    ];
    expect(timeToGoalByJourney(runs)).toEqual({ a: 20, b: 5 });
    expect(median([3, 1, 2])).toBe(2);
    expect(median([])).toBe(0);
  });

  it('groups abandoned runs by their last page, most common first', () => {
    const runs = [
      { status: 'ABANDONED' as const, lastStepPath: '/checkout/review' },
      { status: 'ABANDONED' as const, lastStepPath: '/cart' },
      { status: 'ABANDONED' as const, lastStepPath: '/checkout/review' },
      { status: 'COMPLETED' as const, lastStepPath: '/cart' },
    ];
    expect(dropOffPoints(runs)).toEqual([
      { path: '/checkout/review', count: 2 },
      { path: '/cart', count: 1 },
    ]);
  });
});
