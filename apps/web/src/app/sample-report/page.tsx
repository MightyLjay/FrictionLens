import { FileBarChart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma } from '@fl/db';
import { DEMO_OWNER_EMAIL } from '@fl/shared';
import { EmptyState } from '@/components/common';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sample report' };

/** The newest report of the bundled demo shop (created by `pnpm seed:demo`). */
export default async function SampleReportPage() {
  const report = await prisma.report.findFirst({
    where: { organization: { memberships: { some: { user: { email: DEMO_OWNER_EMAIL } } } } },
    orderBy: { createdAt: 'desc' },
    select: { shareToken: true },
  });
  if (report) redirect(`/r/${report.shareToken}`);
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-16">
      <EmptyState
        icon={FileBarChart}
        title="No sample report yet"
        action={
          <Button asChild>
            <Link href="/signup">Test your own site</Link>
          </Button>
        }
      >
        The sample report is made from the bundled demo shop. Run <code>pnpm seed:demo</code> once to create it.
      </EmptyState>
    </main>
  );
}
