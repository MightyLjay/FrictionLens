import { cn } from '@/lib/utils';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function pct(value: number, total: number): string {
  return `${Math.min(100, Math.max(0, (value / total) * 100))}%`;
}

/** Reads a stored bounding box (Json column) defensively. */
export function asBox(v: unknown): Box | null {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  const n = (k: string) => (typeof b[k] === 'number' ? (b[k] as number) : NaN);
  const out = { x: n('x'), y: n('y'), width: n('width'), height: n('height') };
  return Object.values(out).every(Number.isFinite) ? out : null;
}

export function asViewport(v: unknown): { width: number; height: number } | null {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  return typeof b.width === 'number' && typeof b.height === 'number' && b.width > 0 && b.height > 0 ? { width: b.width, height: b.height } : null;
}

/**
 * A step screenshot with the element the persona acted on (or the finding points at)
 * outlined. The box is in viewport pixels, so it is placed in percentages and scales
 * with the image.
 */
export function HighlightedScreenshot({
  src,
  alt,
  box,
  viewport,
  marker,
  tone = 'primary',
  className,
}: {
  src: string | null;
  alt: string;
  box?: Box | null;
  viewport?: { width: number; height: number } | null;
  marker?: number | string;
  tone?: 'primary' | 'critical';
  className?: string;
}) {
  if (!src) {
    return <div className={cn('flex aspect-video items-center justify-center rounded-md border bg-muted text-sm text-muted-foreground', className)}>No screenshot</div>;
  }
  const ring = tone === 'critical' ? 'border-sev-critical' : 'border-primary';
  const dot = tone === 'critical' ? 'bg-sev-critical text-white' : 'bg-primary text-primary-foreground';
  return (
    <div className={cn('relative overflow-hidden rounded-md border bg-muted', className)}>
      {/* Signed, short-lived URLs from our own media route; the image optimizer adds nothing here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="block h-auto w-full" loading="lazy" />
      {box && viewport ? (
        <div
          className={cn('pointer-events-none absolute rounded-sm border-2 shadow-[0_0_0_9999px_rgba(15,23,42,0.18)]', ring)}
          style={{ left: pct(box.x, viewport.width), top: pct(box.y, viewport.height), width: pct(box.width, viewport.width), height: pct(box.height, viewport.height) }}
          aria-hidden
        >
          {marker != null ? (
            <span className={cn('absolute -top-3 -left-3 flex size-6 items-center justify-center rounded-full text-xs font-bold shadow', dot)}>{marker}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
