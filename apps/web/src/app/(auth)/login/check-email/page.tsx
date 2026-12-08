import { MailCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { emailConfigured, isProduction } from '@fl/shared/server';
import { Logo } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Check your email' };

export default function CheckEmailPage() {
  const devMailbox = !isProduction() && !emailConfigured();
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-6 flex justify-center" aria-label="FrictionLens home">
          <Logo />
        </Link>
        <Card>
          <CardContent className="grid justify-items-center gap-3 p-6 text-center">
            <MailCheck className="size-10 text-primary" aria-hidden />
            <h1 className="text-xl font-semibold">Check your email</h1>
            <p className="text-sm text-muted-foreground">
              We sent you a sign-in link. It works once and expires in an hour. You can close this tab.
            </p>
            {devMailbox ? (
              <Button asChild>
                <Link href="/dev/mailbox">Open the dev mailbox</Link>
              </Button>
            ) : null}
            <Link href="/login" className="text-sm text-primary underline-offset-4 hover:underline">
              Use a different email
            </Link>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
