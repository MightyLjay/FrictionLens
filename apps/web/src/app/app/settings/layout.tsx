import type { ReactNode } from 'react';
import { PageHeader } from '@/components/common';
import { SettingsNav } from '@/components/settings/settings-nav';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div>
      <PageHeader title="Settings" description="Your organization, people, billing and integrations." className="mb-4" />
      <SettingsNav />
      {children}
    </div>
  );
}
