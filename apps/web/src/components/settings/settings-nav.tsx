'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export const SETTINGS_SECTIONS = [
  { slug: 'organization', label: 'Organization' },
  { slug: 'members', label: 'Members' },
  { slug: 'billing', label: 'Billing' },
  { slug: 'api-keys', label: 'API keys' },
  { slug: 'webhooks', label: 'Webhooks' },
  { slug: 'slack', label: 'Slack' },
  { slug: 'credentials', label: 'Test credentials' },
  { slug: 'allowlist', label: 'Allowlist' },
  { slug: 'retention', label: 'Data retention' },
  { slug: 'audit-log', label: 'Audit log' },
] as const;

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings sections" className="-mx-4 mb-6 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1">
        {SETTINGS_SECTIONS.map((s) => {
          const href = `/app/settings/${s.slug}`;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={s.slug}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-block border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
