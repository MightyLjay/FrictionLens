// Site ownership verification (section 6): DNS TXT, a meta tag or a file under /.well-known.
import { resolveTxt } from 'node:dns/promises';
import { isIP } from 'node:net';
import { BOT_UA_SUFFIX } from '../personas';
import { assertSafeTarget, hostMatchesPattern } from './url-safety';

export const VERIFY_TXT_PREFIX = 'frictionlens-verify=';
export const VERIFY_META_NAME = 'frictionlens-verify';
export const VERIFY_FILE_PATH = '/.well-known/frictionlens.txt';
export const REVERIFY_AFTER_DAYS = 30;

export type VerificationMethodName = 'DNS_TXT' | 'META_TAG' | 'FILE';

export function verificationInstructions(baseUrl: string, token: string) {
  const u = new URL(baseUrl);
  return {
    dns: { name: u.hostname, type: 'TXT' as const, value: `${VERIFY_TXT_PREFIX}${token}` },
    meta: `<meta name="${VERIFY_META_NAME}" content="${token}">`,
    file: { url: `${u.origin}${VERIFY_FILE_PATH}`, content: token },
  };
}

function attribute(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i');
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
}

/** All content values of <meta name="..."> tags with the given name. */
export function extractMetaContents(html: string, name: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    if (attribute(tag, 'name')?.trim().toLowerCase() === name.toLowerCase()) {
      const content = attribute(tag, 'content');
      if (content) out.push(content.trim());
    }
  }
  return out;
}

export interface VerificationResult {
  ok: boolean;
  method?: VerificationMethodName;
  /** One line per method tried, for the "why did it fail" message. */
  details: string[];
}

export interface VerificationDeps {
  fetch?: typeof fetch;
  resolveTxt?: (host: string) => Promise<string[][]>;
  allowPrivate?: boolean;
}

async function fetchText(url: string, deps: VerificationDeps, maxBytes = 1_000_000): Promise<{ status: number; text: string }> {
  const doFetch = deps.fetch ?? fetch;
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    await assertSafeTarget(current, { allowPrivate: deps.allowPrivate });
    const res = await doFetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { 'user-agent': `Mozilla/5.0 (compatible; ${BOT_UA_SUFFIX})`, accept: 'text/html,text/plain;q=0.9,*/*;q=0.5' },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const next = new URL(res.headers.get('location')!, current);
      // Only the site itself may serve the proof: follow redirects within the same host
      // (and its www twin), never to another domain.
      const sameSite = (h: string) => h.toLowerCase().replace(/^www\./, '');
      if (sameSite(next.hostname) !== sameSite(new URL(url).hostname)) {
        throw new Error(`redirected to another domain (${next.hostname})`);
      }
      current = next.toString();
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, text: buf.subarray(0, maxBytes).toString('utf8') };
  }
  throw new Error('Too many redirects');
}

/**
 * Checks the three methods in order (DNS, meta tag, file) and returns the first that works.
 * `tokens` lists the accepted token values (the site's own token, plus the public demo-shop token
 * when the site is the bundled demo shop).
 */
export async function checkSiteVerification(
  opts: { baseUrl: string; tokens: string[]; wildcard?: string | null },
  deps: VerificationDeps = {},
): Promise<VerificationResult> {
  const details: string[] = [];
  const tokens = opts.tokens.filter(Boolean);
  const base = new URL(opts.baseUrl);

  // 1. DNS TXT on the host, or on the wildcard's parent domain.
  // An IP address has no DNS records to check (and looking one up only waits for a timeout).
  const dnsHosts = isIP(base.hostname.replace(/^\[|\]$/g, '')) ? [] : [base.hostname];
  // The wildcard only counts when it covers the site's own host: proof on attacker.com must not
  // verify a site on victim.com.
  if (opts.wildcard?.startsWith('*.') && hostMatchesPattern(base.hostname, opts.wildcard)) dnsHosts.unshift(opts.wildcard.slice(2));
  const lookupTxt = deps.resolveTxt ?? resolveTxt;
  for (const host of dnsHosts) {
    try {
      const records = (await lookupTxt(host)).map((chunks) => chunks.join('').trim());
      if (records.some((r) => tokens.some((t) => r === `${VERIFY_TXT_PREFIX}${t}`))) {
        return { ok: true, method: 'DNS_TXT', details: [`Found the TXT record on ${host}.`] };
      }
      details.push(`DNS: no TXT record "${VERIFY_TXT_PREFIX}…" with your token on ${host}.`);
    } catch {
      details.push(`DNS: no TXT records found on ${host}.`);
    }
  }

  // 2. Meta tag on the home page.
  try {
    const { status, text } = await fetchText(base.toString(), deps);
    const contents = extractMetaContents(text, VERIFY_META_NAME);
    if (contents.some((c) => tokens.includes(c))) {
      return { ok: true, method: 'META_TAG', details: ['Found the meta tag on your home page.'] };
    }
    details.push(
      contents.length
        ? 'Meta tag: found a frictionlens-verify meta tag, but the token does not match.'
        : `Meta tag: not found on ${base.toString()} (HTTP ${status}).`,
    );
  } catch (err) {
    details.push(`Meta tag: could not load ${base.toString()} (${(err as Error).message}).`);
  }

  // 3. File under /.well-known.
  const fileUrl = `${base.origin}${VERIFY_FILE_PATH}`;
  try {
    const { status, text } = await fetchText(fileUrl, deps, 10_000);
    if (status === 200 && tokens.some((t) => text.split(/\s+/).includes(t))) {
      return { ok: true, method: 'FILE', details: [`Found the token in ${VERIFY_FILE_PATH}.`] };
    }
    details.push(`File: ${fileUrl} returned HTTP ${status}${status === 200 ? ' without your token' : ''}.`);
  } catch (err) {
    details.push(`File: could not load ${fileUrl} (${(err as Error).message}).`);
  }

  return { ok: false, details };
}

/** Is the site's origin the bundled demo shop (which accepts the public demo token)? */
export function isDemoShopUrl(baseUrl: string): boolean {
  const demo = process.env.DEMO_SHOP_URL?.trim();
  if (!demo) return false;
  try {
    return new URL(baseUrl).origin === new URL(demo).origin;
  } catch {
    return false;
  }
}

export function acceptedVerificationTokens(site: { baseUrl: string; verificationToken: string }): string[] {
  const tokens = [site.verificationToken];
  if (isDemoShopUrl(site.baseUrl)) tokens.push(process.env.DEMO_SHOP_VERIFY_TOKEN?.trim() || 'demo-shop-public-token');
  return tokens;
}

export function needsReverification(verifiedAt: Date | null, now = new Date()): boolean {
  if (!verifiedAt) return true;
  return now.getTime() - verifiedAt.getTime() > REVERIFY_AFTER_DAYS * 24 * 3600 * 1000;
}
