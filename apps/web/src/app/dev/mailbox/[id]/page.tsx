import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readDevMailbox } from '@fl/emails';
import { formatDateTime } from '@fl/shared';
import { emailConfigured, isProduction } from '@fl/shared/server';

export const metadata: Metadata = { title: 'Dev mailbox', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function DevMailboxMessagePage({ params }: { params: Promise<{ id: string }> }) {
  if (isProduction() || emailConfigured()) notFound();
  const message = await readDevMailbox((await params).id);
  if (!message) notFound();
  const links = [...message.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&'));
  return (
    <main id="main" className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/dev/mailbox" className="text-sm text-primary underline-offset-4 hover:underline">
        ← All emails
      </Link>
      <h1 className="mt-4 text-xl font-semibold">{message.subject}</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        to {message.to.join(', ')} · {formatDateTime(message.createdAt)}
      </p>
      {links.length ? (
        <div className="mb-4 rounded-lg border bg-card p-4">
          <h2 className="mb-2 text-sm font-semibold">Links in this email</h2>
          <ul className="grid gap-1 text-sm">
            {links.map((href) => (
              <li key={href} className="break-all">
                <a href={href} className="text-primary underline" data-testid="mail-link">
                  {href}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <iframe title="Email preview" srcDoc={message.html} sandbox="" className="h-[600px] w-full rounded-lg border bg-white" />
    </main>
  );
}
