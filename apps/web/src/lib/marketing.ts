import { prisma } from '@fl/db';
import { DEMO_OWNER_EMAIL, type DeviceProfile } from '@fl/shared';
import { loadReplay, type ReplayPayload, type ReplayStep } from './replay';

/** How many frames the landing-page replay shows. */
const HERO_FRAMES = 8;

export interface HeroReplay {
  persona: ReplayPayload['persona'];
  journey: ReplayPayload['journey'];
  site: ReplayPayload['site'];
  outcome: string;
  steps: Pick<ReplayStep, 'index' | 'url' | 'screenshotUrl' | 'thought' | 'confusion' | 'summary' | 'targetBox' | 'viewport'>[];
}

/** Up to `count` items spread evenly, always keeping the first and the last. */
export function spreadEvenly<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  if (count <= 1) return items.slice(0, count);
  const out: T[] = [];
  for (let i = 0; i < count; i++) out.push(items[Math.round((i * (items.length - 1)) / (count - 1))]!);
  return out;
}

/**
 * The most confusing finished run of the bundled demo shop, for the landing page.
 * Returns null when `pnpm seed:demo` has not run.
 */
export async function loadHeroReplay(): Promise<HeroReplay | null> {
  const membership = await prisma.membership.findFirst({
    where: { user: { email: DEMO_OWNER_EMAIL } },
    orderBy: { createdAt: 'asc' },
    select: { organizationId: true },
  });
  if (!membership) return null;
  const candidates = await prisma.run.findMany({
    where: {
      organizationId: membership.organizationId,
      status: { in: ['COMPLETED', 'ABANDONED', 'BLOCKED'] },
      maxConfusion: { not: null },
      steps: { some: { screenshotUrl: { not: null } } },
    },
    orderBy: [{ maxConfusion: 'desc' }, { stepsCount: 'desc' }, { createdAt: 'desc' }],
    take: 30,
    select: { id: true, persona: { select: { deviceProfile: true } } },
  });
  if (!candidates.length) return null;
  // Phone screenshots crop badly at hero size, so a desktop persona wins a tie-ish race.
  const desktop = candidates.find((r) => !(r.persona.deviceProfile as unknown as DeviceProfile | null)?.isMobile);
  const replay = await loadReplay(membership, (desktop ?? candidates[0]!).id);
  if (!replay) return null;
  const shots = replay.steps.filter((s) => s.screenshotUrl && !s.system);
  if (!shots.length) return null;
  // Always show the most confusing moment: it is the point of the demo.
  const frames = spreadEvenly(shots, HERO_FRAMES);
  const peak = shots.reduce((a, b) => (b.confusion > a.confusion ? b : a));
  if (!frames.includes(peak) && frames.length > 2) {
    let nearest = 1;
    for (let i = 1; i < frames.length - 1; i++) if (Math.abs(frames[i]!.index - peak.index) < Math.abs(frames[nearest]!.index - peak.index)) nearest = i;
    frames[nearest] = peak;
  }
  return {
    persona: replay.persona,
    journey: replay.journey,
    site: replay.site,
    outcome: replay.run.statusLabel,
    steps: frames.map((s) => ({
      index: s.index,
      url: s.url,
      screenshotUrl: s.screenshotUrl,
      thought: s.thought,
      confusion: s.confusion,
      summary: s.summary,
      targetBox: s.targetBox,
      viewport: s.viewport,
    })),
  };
}
