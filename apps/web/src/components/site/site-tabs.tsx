'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { slug: '', label: 'Overview' },
  { slug: '/runs', label: 'Runs' },
  { slug: '/findings', label: 'Findings' },
  { slug: '/journeys', label: 'Journeys' },
  { slug: '/schedules', label: 'Schedules' },
  { slug: '/reports', label: 'Reports' },
  { slug: '/settings', label: 'Settings' },
];

export function SiteTabs({ siteId }: { siteId: string }) {
  const pathname = usePathname();
  const base = `/app/sites/${siteId}`;
  return (
    <nav aria-label="Site sections" className="-mx-4 mb-6 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1">
        {TABS.map((t) => {
          const href = `${base}${t.slug}`;
          const active = t.slug === '' ? pathname === base || pathname === `${base}/verify` : pathname.startsWith(href);
          return (
            <li key={t.slug}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-block border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
