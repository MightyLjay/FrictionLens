'use client';

import { CheckCircle2, FileText, Globe, Code2, ShieldCheck } from 'lucide-react';
import { useActionState } from 'react';
import { CopyButton, SubmitButton } from '@/components/client';
import { Notice } from '@/components/common';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ActionState } from '@/lib/actions';

export interface VerificationInfo {
  dns: { name: string; type: 'TXT'; value: string };
  meta: string;
  file: { url: string; content: string };
}

function Code({ children }: { children: string }) {
  return <code className="block overflow-x-auto rounded-md border bg-muted px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">{children}</code>;
}

export function VerificationPanel({
  instructions,
  verified,
  lastError,
  isDemoShop,
  check,
}: {
  instructions: VerificationInfo;
  verified: boolean;
  lastError: string | null;
  isDemoShop: boolean;
  check: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [state, action] = useActionState(check, null);
  const details = (state?.data?.details as string[] | undefined) ?? (lastError && !verified ? lastError.split('\n') : []);
  const isVerified = state?.ok ?? verified;

  return (
    <div className="grid gap-4">
      {isVerified ? (
        <Notice tone="success" title="Ownership verified">
          FrictionLens re-checks every 30 days. Keep the token in place.
        </Notice>
      ) : (
        <Notice tone="info" title="Prove that you own this site">
          Add the token using any one of the three methods below, then press “Check now”. Unverified sites cannot be tested.
        </Notice>
      )}
      {isDemoShop && !isVerified ? (
        <Notice tone="info" title="This is the bundled demo shop">
          It already publishes a shared verification token, so “Check now” passes right away.
        </Notice>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle as="h3" className="flex items-center gap-2">
              <Code2 className="size-4" aria-hidden /> Meta tag
            </CardTitle>
            <CardDescription>Paste into the &lt;head&gt; of your home page.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Code>{instructions.meta}</Code>
            <div>
              <CopyButton value={instructions.meta} label="Copy tag" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle as="h3" className="flex items-center gap-2">
              <FileText className="size-4" aria-hidden /> File
            </CardTitle>
            <CardDescription>Serve a plain-text file containing only the token at:</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Code>{instructions.file.url}</Code>
            <p className="text-xs text-muted-foreground">Contents:</p>
            <Code>{instructions.file.content}</Code>
            <div>
              <CopyButton value={instructions.file.content} label="Copy token" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle as="h3" className="flex items-center gap-2">
              <Globe className="size-4" aria-hidden /> DNS TXT record
            </CardTitle>
            <CardDescription>Add at your DNS provider. Use the parent domain to cover a wildcard such as preview deploys.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p>
              <span className="text-muted-foreground">Host:</span> <span className="font-mono text-xs">{instructions.dns.name}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Type:</span> TXT
            </p>
            <Code>{instructions.dns.value}</Code>
            <div>
              <CopyButton value={instructions.dns.value} label="Copy value" />
            </div>
          </CardContent>
        </Card>
      </div>

      <form action={action} className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Checking…">
          {isVerified ? <CheckCircle2 aria-hidden /> : <ShieldCheck aria-hidden />} {isVerified ? 'Check again' : 'Check now'}
        </SubmitButton>
        {state?.message ? (
          <p role="status" className="text-sm font-medium text-success">
            {state.message}
          </p>
        ) : null}
        {state?.error && !details.length ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {state.error}
          </p>
        ) : null}
      </form>
      {!isVerified && details.length ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium">{state?.error ?? 'The last check did not find the token.'}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
