'use client';

import { Mail } from 'lucide-react';
import { useActionState } from 'react';
import { SubmitButton } from '@/components/client';
import { Field, FormMessage, Input } from '@/components/ui/field';
import { requestMagicLink, signInWithGoogle } from './actions';

export function SignInForm({ callbackUrl, google, submitLabel }: { callbackUrl: string; google: boolean; submitLabel: string }) {
  const [state, action] = useActionState(requestMagicLink, null);
  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-3" noValidate>
        <input type="hidden" name="callbackUrl" value={callbackUrl} />
        <Field id="email" label="Work email" error={state?.fieldErrors?.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@company.com"
            aria-invalid={!!state?.fieldErrors?.email}
            aria-describedby={state?.fieldErrors?.email ? 'email-error' : undefined}
          />
        </Field>
        <FormMessage state={state?.fieldErrors ? null : state} />
        <SubmitButton pendingText="Sending link…" className="w-full">
          <Mail aria-hidden /> {submitLabel}
        </SubmitButton>
      </form>
      {google ? (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <form action={signInWithGoogle}>
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <SubmitButton variant="outline" className="w-full" pendingText="Opening Google…">
              <svg viewBox="0 0 24 24" aria-hidden className="size-4">
                <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
                <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.8 0-5.2-1.9-6.1-4.5H2.2v2.9A11 11 0 0 0 12 23z" />
                <path fill="#FBBC05" d="M5.9 14.1a6.6 6.6 0 0 1 0-4.2V7H2.2a11 11 0 0 0 0 9.9l3.7-2.8z" />
                <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.2 7l3.7 2.9C6.8 7.3 9.2 5.4 12 5.4z" />
              </svg>
              Continue with Google
            </SubmitButton>
          </form>
        </>
      ) : null}
    </div>
  );
}
