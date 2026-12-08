// Sends email through Resend. Without RESEND_API_KEY, development writes each email to the
// dev mailbox (.local/mailbox, shown at /dev/mailbox in the web app) and production logs a
// warning instead of failing.
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { render } from '@react-email/render';
import { createLogger, emailConfigured, env, fromRepoRoot, isProduction } from '@fl/shared/server';
import type { ReactElement } from 'react';
import { Resend } from 'resend';

const log = createLogger('emails');

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  react: ReactElement;
}

export type SendEmailResult = { delivered: 'resend'; id: string | null } | { delivered: 'dev-mailbox'; id: string } | { delivered: 'skipped' };

export interface DevMailboxMessage {
  id: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  createdAt: string;
}

function mailboxDir(): string {
  return fromRepoRoot('.local', 'mailbox');
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const to = Array.isArray(input.to) ? input.to : [input.to];
  if (!to.length) return { delivered: 'skipped' };
  const html = await render(input.react);
  const text = await render(input.react, { plainText: true });

  if (emailConfigured()) {
    const resend = new Resend(env().RESEND_API_KEY);
    const { data, error } = await resend.emails.send({ from: env().EMAIL_FROM, to, subject: input.subject, html, text });
    if (error) throw new Error(`Resend could not send "${input.subject}": ${error.message}`);
    return { delivered: 'resend', id: data?.id ?? null };
  }

  if (isProduction()) {
    log.warn({ subject: input.subject, recipients: to.length }, 'email not sent: RESEND_API_KEY is not configured');
    return { delivered: 'skipped' };
  }

  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}`;
  const message: DevMailboxMessage = { id, to, subject: input.subject, html, text, createdAt: new Date().toISOString() };
  await mkdir(mailboxDir(), { recursive: true });
  await writeFile(path.join(mailboxDir(), `${id}.json`), JSON.stringify(message));
  log.info({ subject: input.subject, to, mailbox: `/dev/mailbox/${id}` }, 'email written to the dev mailbox (RESEND_API_KEY is empty)');
  return { delivered: 'dev-mailbox', id };
}

/** Newest first. Development only. */
export async function listDevMailbox(limit = 50): Promise<DevMailboxMessage[]> {
  let files: string[];
  try {
    files = (await readdir(mailboxDir())).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  files.sort().reverse();
  const out: DevMailboxMessage[] = [];
  for (const f of files.slice(0, limit)) {
    try {
      out.push(JSON.parse(await readFile(path.join(mailboxDir(), f), 'utf8')) as DevMailboxMessage);
    } catch {
      // skip unreadable files
    }
  }
  return out;
}

export async function readDevMailbox(id: string): Promise<DevMailboxMessage | null> {
  if (!/^[\w-]+$/.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(mailboxDir(), `${id}.json`), 'utf8')) as DevMailboxMessage;
  } catch {
    return null;
  }
}
