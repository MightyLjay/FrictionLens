// Target URL safety: no requests to private networks (SSRF), and the agent only
// navigates within the verified domain plus the owner's allow list.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export class UnsafeTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeTargetError';
  }
}

function isPrivateV4(ip: string): boolean {
  const [a = 0, b = 0, c = 0] = ip.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** True for loopback, private, link-local, CGNAT, multicast and reserved addresses. */
export function isPrivateIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateV4(ip);
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped?.[1]) return isPrivateV4(mapped[1]);
    if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true; // fc00::/7 unique local
    if (/^fe[89ab][0-9a-f]:/.test(lower)) return true; // fe80::/10 link local
    if (lower.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

export function privateTargetsAllowed(): boolean {
  return ['1', 'true', 'yes', 'on'].includes((process.env.ALLOW_PRIVATE_TARGETS ?? '').trim().toLowerCase());
}

/** Origins that are always allowed even when private targets are blocked (the configured demo shop). */
export function trustedOrigins(): string[] {
  const out: string[] = [];
  const demo = process.env.DEMO_SHOP_URL?.trim();
  if (demo) {
    try {
      out.push(new URL(demo).origin);
    } catch {
      // ignore an invalid DEMO_SHOP_URL; env validation reports it
    }
  }
  return out;
}

/**
 * Throws UnsafeTargetError unless the URL is http(s), has no embedded credentials and
 * (unless ALLOW_PRIVATE_TARGETS) resolves only to public addresses.
 */
export async function assertSafeTarget(
  rawUrl: string,
  opts: { allowPrivate?: boolean; resolve?: (host: string) => Promise<string[]> } = {},
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeTargetError('That is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeTargetError('Only http and https URLs can be tested.');
  }
  if (url.username || url.password) {
    throw new UnsafeTargetError('URLs with a username or password are not allowed. Save test logins under Settings instead.');
  }
  if (trustedOrigins().includes(url.origin)) return url;
  if (opts.allowPrivate ?? privateTargetsAllowed()) return url;

  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new UnsafeTargetError(`${host} is a private address and cannot be tested.`);
  }
  const resolve =
    opts.resolve ??
    (async (h: string) => (await lookup(h, { all: true, verbatim: true })).map((a) => a.address));
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : await resolve(host);
  } catch {
    throw new UnsafeTargetError(`Could not resolve ${host}. Check the domain name.`);
  }
  if (!addresses.length) throw new UnsafeTargetError(`Could not resolve ${host}. Check the domain name.`);
  if (addresses.some(isPrivateIp)) {
    throw new UnsafeTargetError(`${host} resolves to a private network address and cannot be tested.`);
  }
  return url;
}

/** Matches "example.com" exactly or "*.example.com" for any subdomain (and the base domain). */
export function hostMatchesPattern(host: string, pattern: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  const p = pattern.toLowerCase().trim().replace(/\.$/, '');
  if (!p) return false;
  if (p.startsWith('*.')) {
    const base = p.slice(2);
    return h === base || h.endsWith(`.${base}`);
  }
  return h === p;
}

function stripWww(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

export interface SiteDomainScope {
  baseUrl: string;
  verifiedWildcard?: string | null;
  allowedDomains?: string[] | null;
}

/** Is the host part of the verified site (the site host, its www twin, or the verified wildcard)? */
export function isVerifiedHost(host: string, scope: SiteDomainScope): boolean {
  let siteHost: string;
  try {
    siteHost = new URL(scope.baseUrl).hostname;
  } catch {
    return false;
  }
  if (stripWww(host) === stripWww(siteHost)) return true;
  return !!scope.verifiedWildcard && hostMatchesPattern(host, scope.verifiedWildcard);
}

/** May the agent navigate the top-level page to this URL? */
export function isNavigationAllowed(rawUrl: string, scope: SiteDomainScope): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (rawUrl === 'about:blank') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (isVerifiedHost(url.hostname, scope)) return true;
  return (scope.allowedDomains ?? []).some((p) => hostMatchesPattern(url.hostname, p));
}
