// Local development only: emails written by @fl/emails when RESEND_API_KEY is empty.
import { Inbox } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listDevMailbox } from '@fl/emails';
import { formatDateTime } from '@fl/shared';
import { emailConfigured, isProduction } from '@fl/shared/server';
import { EmptyState, PageHeader } from '@/components/common';
import { AutoRefresh } from '@/components/client';

export const metadata: Metadata = { title: 'Dev mailbox', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function DevMailboxPage() {
  if (isProduction() || emailConfigured()) notFound();
  const messages = await listDevMailbox(50);
  return (
    <main id="main" className="mx-auto max-w-3xl px-4 py-10">
      <AutoRefresh active intervalMs={3000} />
      <PageHeader title="Dev mailbox" description="Emails the app would have sent. Only shown in development without RESEND_API_KEY." />
      {messages.length === 0 ? (
        <EmptyState icon={Inbox} title="No emails yet">
          Request a sign-in link and it will appear here.
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {messages.map((m) => (
            <li key={m.id}>
              <Link href={`/dev/mailbox/${m.id}`} className="flex flex-col gap-0.5 px-4 py-3 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between">
                <span className="font-medium">{m.subject}</span>
                <span className="text-xs text-muted-foreground">
                  to {m.to.join(', ')} · {formatDateTime(m.createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
