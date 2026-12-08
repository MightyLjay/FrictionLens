// "Test the success criteria on a URL" from the journey editor: the web app never runs a
// browser, so it queues this job and polls for the result.
import { getBrowser } from '@fl/agent';
import { prisma } from '@fl/db';
import { BOT_UA_SUFFIX, elementSelectors, evaluateCriterion, USER_AGENTS, type PageSnapshot } from '@fl/shared';
import { assertSafeTarget, isVerifiedHost, type CriteriaCheckJobData, type CriteriaCheckResult } from '@fl/shared/server';

function failure(url: string, error: string): CriteriaCheckResult {
  return { matched: false, matchedRule: null, results: [], finalUrl: url, error };
}

export async function checkCriteriaOnUrl(data: CriteriaCheckJobData): Promise<CriteriaCheckResult> {
  const site = await prisma.site.findFirst({ where: { id: data.siteId, organizationId: data.organizationId } });
  if (!site) return failure(data.url, 'Site not found.');
  if (!site.verifiedAt) return failure(data.url, 'Verify that you own this site first.');
  let url: URL;
  try {
    url = await assertSafeTarget(data.url);
  } catch (err) {
    return failure(data.url, (err as Error).message);
  }
  if (!isVerifiedHost(url.hostname, site)) return failure(data.url, 'The URL must be on the verified site.');

  const browser = await getBrowser();
  const context = await browser.newContext({
    userAgent: `${USER_AGENTS.desktopChrome} ${BOT_UA_SUFFIX}`,
    viewport: { width: 1366, height: 900 },
    acceptDownloads: false,
  });
  try {
    const page = await context.newPage();
    try {
      await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30_000 });
    } catch (err) {
      return failure(url.toString(), `Could not load the page: ${(err as Error).message.split('\n')[0]}`);
    }
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    const finalUrl = page.url();
    if (!isVerifiedHost(new URL(finalUrl).hostname, site)) return failure(finalUrl, 'The page redirected away from the verified site.');

    const visibleText = await page.evaluate(() => document.body?.innerText ?? '');
    const visibleSelectors: Record<string, boolean> = {};
    for (const selector of elementSelectors(data.successCriteria)) {
      visibleSelectors[selector] = await page
        .locator(selector)
        .first()
        .isVisible()
        .catch(() => false);
    }
    const snapshot: PageSnapshot = { url: finalUrl, visibleText, visibleSelectors };
    const results = data.successCriteria.map((rule) => ({ type: rule.type, value: rule.value, matched: evaluateCriterion(rule, snapshot) }));
    const first = results.findIndex((r) => r.matched);
    return { matched: first >= 0, matchedRule: first >= 0 ? first : null, results, finalUrl };
  } finally {
    await context.close().catch(() => undefined);
  }
}
