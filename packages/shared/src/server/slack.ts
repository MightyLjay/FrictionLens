// Posts a message to a Slack incoming webhook. Only https://hooks.slack.com URLs are accepted.
import { assertSafeTarget } from './url-safety';

export function isSlackWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'hooks.slack.com' && u.pathname.startsWith('/');
  } catch {
    return false;
  }
}

/** Sends `text` as a bold heading followed by `lines`. Throws when Slack does not accept it. */
export async function postSlackMessage(webhookUrl: string, text: string, lines: string[] = []): Promise<void> {
  if (!isSlackWebhookUrl(webhookUrl)) throw new Error('Not a Slack incoming webhook URL.');
  await assertSafeTarget(webhookUrl, { allowPrivate: false });
  const blocks: unknown[] = [{ type: 'section', text: { type: 'mrkdwn', text: `*${text}*` } }];
  if (lines.length) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: lines.join('\n').slice(0, 2900) } });
  const res = await fetch(webhookUrl, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ text, blocks }),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 120);
    throw new Error(`Slack returned HTTP ${res.status}${detail ? ` (${detail})` : ''}`);
  }
}
