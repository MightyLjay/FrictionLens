// Section 14: sign up → onboarding → verify the demo shop → run a batch with the replay model →
// watch the replay → resolve a finding → download the PDF, with axe checks along the way,
// then a second account checks that it cannot open any of it.
import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, signUp, uniqueEmail } from './helpers';

test.describe.configure({ mode: 'serial' });

const owned: { runUrl?: string; findingUrl?: string; reportUrl?: string; siteUrl?: string } = {};

async function reloadUntil(page: Page, check: () => Promise<boolean>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the page to update');
    await page.waitForTimeout(3000);
    await page.reload();
  }
}

test('a new user tests the demo shop end to end', async ({ page }) => {
  await signUp(page, uniqueEmail('owner'));
  await expectAccessible(page, 'onboarding step 1');

  // Step 1 → 2: add the bundled demo shop.
  await page.getByRole('button', { name: 'Use the demo shop' }).click();
  await expect(page).toHaveURL(/step=2/);
  await expectAccessible(page, 'onboarding step 2');

  // Step 2: the demo shop publishes the shared token, so the check passes at once.
  // A passing check moves on to step 3 by itself.
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(page).toHaveURL(/step=3/);
  const siteId = new URL(page.url()).searchParams.get('siteId');
  expect(siteId).toBeTruthy();
  owned.siteUrl = `/app/sites/${siteId}`;
  await expectAccessible(page, 'onboarding step 3');

  // Step 3: one journey, two personas (2 of the Free plan's 8 runs).
  for (const box of await page.locator('input[name="journeyIds"]').all()) await box.uncheck();
  await page.getByRole('checkbox', { name: /^Reach checkout/ }).check();
  const personas = page.locator('input[name="personaIds"]:not([disabled])');
  for (const box of await personas.all()) await box.uncheck();
  await page.getByRole('checkbox', { name: /^Margaret/ }).check();
  for (const box of await personas.all()) {
    if (!(await box.isChecked())) {
      await box.check();
      break;
    }
  }
  await page.getByRole('button', { name: 'Start 2 runs' }).click();
  await expect(page).toHaveURL(/step=4/);
  await expectAccessible(page, 'onboarding step 4');

  // Step 4: the worker runs both with the replay model; the page refreshes itself.
  await expect(page.getByRole('heading', { name: 'Your first test is done' })).toBeVisible({ timeout: 8 * 60_000 });
  await expect(page.getByText('2 of 2 runs finished')).toBeVisible();
  await reloadUntil(page, () => page.getByRole('link', { name: 'Open the report' }).isVisible(), 3 * 60_000);
  owned.reportUrl = (await page.getByRole('link', { name: 'Open the report' }).getAttribute('href')) ?? undefined;

  // Replay of the first run.
  await page.getByRole('link', { name: /Replay/ }).first().click();
  await expect(page).toHaveURL(/\/app\/runs\//);
  owned.runUrl = new URL(page.url()).pathname;
  await expect(page.getByRole('heading', { name: 'Think-aloud timeline' })).toBeVisible();
  await page.getByRole('button', { name: 'Next step' }).click();
  await expectAccessible(page, 'run replay');

  // Dashboard.
  await page.goto('/app');
  await expect(page.getByRole('main')).toBeVisible();
  await expectAccessible(page, 'dashboard');

  // Resolve a finding.
  await page.goto(`${owned.siteUrl}/findings`);
  await expectAccessible(page, 'findings');
  const findingLink = page.locator('a[href^="/app/findings/"]').first();
  await expect(findingLink).toBeVisible();
  owned.findingUrl = (await findingLink.getAttribute('href')) ?? undefined;
  await page.goto(owned.findingUrl!);
  await expectAccessible(page, 'finding');
  await page.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeVisible();

  // The report and its PDF (rendered by the worker).
  await page.goto(owned.reportUrl!);
  await expectAccessible(page, 'report');
  const pdf = page.waitForResponse((r) => (r.headers()['content-type'] ?? '').includes('application/pdf'), { timeout: 3 * 60_000 });
  const download = page.waitForEvent('download', { timeout: 3 * 60_000 }).catch(() => null);
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const response = await pdf;
  expect(response.status()).toBe(200);
  const body = await response.body().catch(async () => {
    const d = await download;
    return d ? Buffer.from(await (await import('node:fs/promises')).readFile((await d.path())!)) : Buffer.alloc(0);
  });
  expect(body.subarray(0, 5).toString()).toBe('%PDF-');
});

test('another organization cannot open any of it', async ({ browser }) => {
  test.skip(!owned.runUrl || !owned.findingUrl || !owned.reportUrl, 'needs the first test');
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page, uniqueEmail('intruder'));
  await page.getByRole('button', { name: 'Use the demo shop' }).click();
  await expect(page).toHaveURL(/step=2/);
  for (const url of [owned.runUrl!, owned.findingUrl!, owned.reportUrl!, owned.siteUrl!]) {
    const res = await page.goto(url);
    expect(res?.status(), url).toBe(404);
  }
  await context.close();
});
