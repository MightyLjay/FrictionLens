'use client';

import { Building2, FlaskConical, Globe, LogOut, Menu, Settings, Shield, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Logo } from '@/components/common';
import { ThemeToggle } from '@/components/client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ShellOrg {
  id: string;
  name: string;
}

const NAV = [
  { href: '/app', label: 'Sites', icon: Globe, exact: false, match: ['/app/sites', '/app/runs', '/app/findings', '/app/reports'] },
  { href: '/app/personas', label: 'Personas', icon: Users, exact: false, match: [] },
  { href: '/app/settings', label: 'Settings', icon: Settings, exact: false, match: [] },
];

function isActive(pathname: string, href: string, match: string[]): boolean {
  if (href === '/app') return pathname === '/app' || match.some((m) => pathname.startsWith(m));
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  banners,
  orgs,
  currentOrgId,
  userEmail,
  isAdmin,
  switchOrg,
  signOut,
}: {
  children: ReactNode;
  banners: ReactNode;
  orgs: ShellOrg[];
  currentOrgId: string;
  userEmail: string;
  isAdmin: boolean;
  switchOrg: (formData: FormData) => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = orgs.find((o) => o.id === currentOrgId);

  const nav = (
    <nav aria-label="Main" className="grid gap-1">
      {NAV.map(({ href, label, icon: Icon, match }) => {
        const active = isActive(pathname, href, match);
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
      {isAdmin ? (
        <Link
          href="/admin"
          onClick={() => setOpen(false)}
          className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Shield className="size-4" aria-hidden /> Admin
        </Link>
      ) : null}
    </nav>
  );

  const orgSwitcher =
    orgs.length > 1 ? (
      <form action={switchOrg} className="grid gap-1">
        <label htmlFor="org-switch" className="text-xs font-medium text-muted-foreground">
          Organization
        </label>
        <div className="flex gap-1">
          <select id="org-switch" name="organizationId" defaultValue={currentOrgId} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-sm">
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" variant="outline">
            Switch
          </Button>
        </div>
      </form>
    ) : (
      <p className="flex items-center gap-2 text-sm font-medium">
        <Building2 className="size-4 text-muted-foreground" aria-hidden />
        <span className="truncate">{current?.name}</span>
      </p>
    );

  const footer = (
    <div className="grid gap-2 border-t pt-3">
      <p className="truncate text-xs text-muted-foreground" title={userEmail}>
        {userEmail}
      </p>
      <div className="flex items-center gap-1">
        <ThemeToggle />
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm">
            <LogOut aria-hidden /> Sign out
          </Button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-card px-3 py-4 lg:flex">
        <Link href="/app" className="px-2" aria-label="FrictionLens home">
          <Logo />
        </Link>
        <div className="px-2">{orgSwitcher}</div>
        <div className="flex-1">{nav}</div>
        <div className="px-2">{footer}</div>
      </aside>

      <header className="sticky top-0 z-40 flex items-center justify-between border-b bg-card px-4 py-2 lg:hidden">
        <Link href="/app" aria-label="FrictionLens home">
          <Logo />
        </Link>
        <Button variant="ghost" size="icon" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((v) => !v)}>
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </Button>
      </header>
      {open ? (
        <div id="mobile-nav" className="grid gap-4 border-b bg-card px-4 py-4 lg:hidden">
          {orgSwitcher}
          {nav}
          {footer}
        </div>
      ) : null}

      <div className="min-w-0">
        {banners}
        <main id="main" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="mx-auto flex max-w-7xl items-center gap-2 px-4 pb-6 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <FlaskConical className="size-3" aria-hidden /> FrictionLens personas are AI simulations; confirm important findings with real users.
        </footer>
      </div>
    </div>
  );
}
