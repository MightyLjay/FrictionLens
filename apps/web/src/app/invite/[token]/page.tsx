import type { Metadata } from 'next';
import Link from 'next/link';
import { previewInvitation } from '@fl/db/services';
import { SubmitButton } from '@/components/client';
import { Logo, Notice } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSessionUser } from '@/lib/session';
import { acceptInvitationAction, switchAccountAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Accept invitation', robots: { index: false }, referrer: 'no-referrer' };

const ROLE_TEXT = { OWNER: 'an owner', ADMIN: 'an admin', MEMBER: 'a member' } as const;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invitation, user] = await Promise.all([previewInvitation(token), getSessionUser()]);
  const back = `/invite/${encodeURIComponent(token)}`;
  const emailMatches = !!invitation && !!user?.email && user.email.toLowerCase() === invitation.email.toLowerCase();

  let body;
  if (!invitation) {
    body = (
      <Notice tone="danger" title="This invitation link is not valid.">
        It may have been copied incompletely, or replaced by a newer invitation. Ask the person who invited you to send it again.
      </Notice>
    );
  } else if (invitation.state === 'used') {
    body = (
      <Notice tone="info" title="This invitation has already been used.">
        {user ? (
          <Link href="/app" className="font-medium underline">
            Go to your dashboard
          </Link>
        ) : (
          <Link href="/login" className="font-medium underline">
            Sign in
          </Link>
        )}
      </Notice>
    );
  } else if (invitation.state === 'expired') {
    body = (
      <Notice tone="warning" title="This invitation has expired.">
        Invitations work for 7 days. Ask someone at {invitation.organizationName} to send a new one.
      </Notice>
    );
  } else if (!user) {
    body = (
      <div className="grid gap-3">
        <p className="text-sm">
          Sign in or create an account with <strong>{invitation.email}</strong> to accept.
        </p>
        <Button asChild>
          <Link href={`/login?callbackUrl=${encodeURIComponent(back)}`}>Sign in as {invitation.email}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/signup?callbackUrl=${encodeURIComponent(back)}`}>Create an account</Link>
        </Button>
      </div>
    );
  } else if (!emailMatches) {
    body = (
      <div className="grid gap-3">
        <Notice tone="warning" title={`You are signed in as ${user.email}.`}>
          This invitation is for {invitation.email}. Sign in with that address to accept it.
        </Notice>
        <form action={switchAccountAction.bind(null, token)}>
          <SubmitButton variant="outline" className="w-full">
            Sign out and switch account
          </SubmitButton>
        </form>
      </div>
    );
  } else {
    body = (
      <ActionForm action={acceptInvitationAction.bind(null, token)}>
        <SubmitButton pendingText="Joining…">Join {invitation.organizationName}</SubmitButton>
      </ActionForm>
    );
  }

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex justify-center" aria-label="FrictionLens home">
          <Logo />
        </Link>
        <Card>
          <CardHeader>
            <CardTitle as="h1" className="text-xl">
              {invitation ? `Join ${invitation.organizationName}` : 'Invitation'}
            </CardTitle>
            {invitation && invitation.state === 'valid' ? (
              <CardDescription>
                You were invited as {ROLE_TEXT[invitation.role]} to see test results, replays and reports for this team on FrictionLens.
              </CardDescription>
            ) : null}
          </CardHeader>
          <CardContent>{body}</CardContent>
        </Card>
      </div>
    </main>
  );
}
