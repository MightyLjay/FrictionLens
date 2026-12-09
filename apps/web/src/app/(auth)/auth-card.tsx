import Link from 'next/link';
import { redirect } from 'next/navigation';
import { demoMode, emailConfigured, env, googleAuthConfigured, isProduction } from '@fl/shared/server';
import { Logo, Notice } from '@/components/common';
import { DemoStart } from '@/components/demo-start';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { safeRedirect } from '@/lib/actions';
import { getSessionUser } from '@/lib/session';
import { startDemoAction } from './actions';
import { SignInForm } from './sign-in-form';

const ERRORS: Record<string, string> = {
  Verification: 'That sign-in link has expired or was already used. Request a new one.',
  EmailSignInError: 'We could not send the sign-in email. Please try again in a minute.',
  OAuthAccountNotLinked: 'This email is already linked to another sign-in method. Use the method you signed up with.',
  AccessDenied: 'Access was denied.',
  Configuration: 'Sign-in is not configured correctly on the server.',
  DemoBusy: 'Too many demo sandboxes were started from your network in the last hour. Please try again later.',
};

export async function AuthCard({
  mode,
  searchParams,
}: {
  mode: 'login' | 'signup';
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const callbackUrl = safeRedirect(typeof searchParams.callbackUrl === 'string' ? searchParams.callbackUrl : undefined, mode === 'signup' ? '/onboarding' : '/app');
  if (await getSessionUser()) redirect(callbackUrl);
  const errorKey = typeof searchParams.error === 'string' ? searchParams.error : null;
  const error = errorKey ? (ERRORS[errorKey] ?? 'Sign-in failed. Please try again.') : null;
  const demo = demoMode();
  // The live demo usually has no email service; its visitors sign in with the demo button instead.
  const emailForm = !demo || emailConfigured();
  const emailMissing = isProduction() && !emailConfigured() && !demo;

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-6 flex justify-center" aria-label="FrictionLens home">
          <Logo />
        </Link>
        <Card>
          <CardHeader>
            <CardTitle as="h1" className="text-xl">
              {demo ? 'Try the live demo' : mode === 'signup' ? 'Create your account' : 'Sign in'}
            </CardTitle>
            <CardDescription>
              {demo
                ? `Get a private sandbox on the Free plan, with Pinecrest, a demo shop with eight planted problems, to test. No email or card needed. The sandbox is deleted after ${env().DEMO_SANDBOX_HOURS} hours.`
                : mode === 'signup'
                  ? 'Free plan: 1 site and 8 test runs a month. No card needed.'
                  : 'We will email you a link that signs you in. No password needed.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {error ? <Notice tone="danger">{error}</Notice> : null}
            {emailMissing ? (
              <Notice tone="warning" title="Email sign-in is not configured">
                Set RESEND_API_KEY on the server to send sign-in links.
              </Notice>
            ) : null}
            {demo ? <DemoStart action={startDemoAction} /> : null}
            {emailForm ? (
              <SignInForm callbackUrl={callbackUrl} google={googleAuthConfigured()} submitLabel={mode === 'signup' ? 'Email me a sign-up link' : 'Email me a sign-in link'} />
            ) : null}
            {!isProduction() && !emailConfigured() && !demo ? (
              <p className="text-xs text-muted-foreground">
                Local development: emails go to the <Link href="/dev/mailbox" className="underline">dev mailbox</Link>.
              </p>
            ) : null}
          </CardContent>
        </Card>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {demo ? (
            <>
              Rather see results first? <Link href="/sample-report" className="font-medium text-primary underline-offset-4 hover:underline">Open the sample report</Link>
            </>
          ) : mode === 'signup' ? (
            <>
              Already have an account? <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">Sign in</Link>
            </>
          ) : (
            <>
              New to FrictionLens? <Link href="/signup" className="font-medium text-primary underline-offset-4 hover:underline">Create an account</Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
