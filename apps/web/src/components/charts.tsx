'use client';

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceDot } from 'recharts';

export interface TrendPoint {
  label: string;
  health: number;
  success: number;
  friction: number;
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const last = points[points.length - 1];
  return (
    <figure className="grid gap-2">
      <div className="h-56 w-full" role="img" aria-label={`Health and success rate over the last 30 days. Latest health ${last?.health ?? '–'}, success ${last?.success ?? '–'}%.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <Tooltip contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
            <Line type="monotone" dataKey="health" name="Health score" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="success" name="Success rate %" stroke="var(--success)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="friction" name="Friction score" stroke="var(--warning)" strokeWidth={2} strokeDasharray="4 3" dot={{ r: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-primary" aria-hidden /> Health score
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-success" aria-hidden /> Journey success rate (%)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-warning" aria-hidden /> Friction score (higher is worse)
        </span>
      </figcaption>
    </figure>
  );
}

/** Confusion per step; clicking a point selects that step. */
export function ConfusionChart({
  values,
  current,
  giveUpIndex,
  onSelect,
}: {
  values: number[];
  current: number;
  giveUpIndex: number | null;
  onSelect: (index: number) => void;
}) {
  const data = values.map((confusion, i) => ({ step: i + 1, confusion }));
  return (
    <div className="h-36 w-full" role="img" aria-label={`Confusion across ${values.length} steps, peak ${values.length ? Math.max(...values) : 0} out of 10.`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 8, right: 12, bottom: 0, left: -24 }}
          onClick={(e) => {
            const idx = typeof e?.activeTooltipIndex === 'number' ? e.activeTooltipIndex : Number(e?.activeTooltipIndex);
            if (Number.isFinite(idx)) onSelect(idx);
          }}
          style={{ cursor: 'pointer' }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="step" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
          <YAxis domain={[0, 10]} ticks={[0, 5, 10]} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
          <Tooltip
            formatter={(v) => [`${v}/10`, 'Confusion']}
            labelFormatter={(l) => `Step ${l}`}
            contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
          />
          <Line type="monotone" dataKey="confusion" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} isAnimationActive={false} />
          {data[current] ? <ReferenceDot x={data[current].step} y={data[current].confusion} r={6} fill="var(--primary)" stroke="var(--card)" /> : null}
          {giveUpIndex != null && data[giveUpIndex] ? (
            <ReferenceDot x={data[giveUpIndex].step} y={data[giveUpIndex].confusion} r={7} fill="var(--destructive)" stroke="var(--card)" />
          ) : null}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
