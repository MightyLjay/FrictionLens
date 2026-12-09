// Sign-up through the dev mailbox, and axe checks for the dashboard pages.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { REPO_ROOT } from '../test-support/env';

const MAILBOX = path.join(REPO_ROOT, '.local', 'mailbox');

/** The newest magic link sent to this address (the e2e web app has no Resend key). */
export async function magicLinkFor(email: string, timeoutMs = 60_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const files = (await readdir(MAILBOX).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort().reverse();
    for (const file of files) {
      const message = JSON.parse(await readFile(path.join(MAILBOX, file), 'utf8')) as { to: string[]; html: string };
      if (!message.to.includes(email)) continue;
      const m = /href="([^"]*\/api\/auth\/callback\/[^"]+)"/.exec(message.html);
      if (m?.[1]) return m[1].replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No sign-in email for ${email} in ${MAILBOX}`);
}

export async function signUp(page: Page, email: string): Promise<void> {
  await page.goto('/signup');
  await page.getByLabel('Work email').fill(email);
  await page.getByRole('button', { name: 'Email me a sign-up link' }).click();
  // Auth.js may leave the address on /api/auth/verify-request while showing our check-email page.
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(/\/onboarding/);
}

/** No serious or critical WCAG 2.1 A/AA violations on the current page. */
export async function expectAccessible(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')})`);
  expect(serious, `axe violations on ${label}`).toEqual([]);
}

export const uniqueEmail = (who: string) => `e2e-${who}-${Date.now().toString(36)}@example.test`;
