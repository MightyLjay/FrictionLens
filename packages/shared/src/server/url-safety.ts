// Target URL safety: no requests to private networks (SSRF), and the agent only
// navigates within the verified domain plus the owner's allow list.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { getPublicSuffix } from 'tldts';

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

/** Parses an IPv6 address (any notation, including a dotted IPv4 tail) into 16 bytes. */
function ipv6Bytes(ip: string): number[] | null {
  let text = ip.toLowerCase().split('%')[0]!;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail?.[1]) {
    const v4 = tail[1].split('.').map(Number);
    if (v4.some((n) => !(n >= 0 && n <= 255))) return null;
    text = `${text.slice(0, -tail[1].length)}${((v4[0]! << 8) | v4[1]!).toString(16)}:${((v4[2]! << 8) | v4[3]!).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 0) return null;
  const groups = [...head, ...Array(Math.max(0, missing)).fill('0'), ...rest];
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    bytes.push(n >> 8, n & 0xff);
  }
  return bytes.length === 16 ? bytes : null;
}

function isPrivateV6(ip: string): boolean {
  const b = ipv6Bytes(ip);
  if (!b) return true;
  const zeros = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  const v4 = (offset: number) => b.slice(offset, offset + 4).join('.');
  if (zeros(0, 15) && (b[15] === 0 || b[15] === 1)) return true; // :: and ::1
  // Addresses that embed an IPv4 address are judged by that address:
  // ::ffff:a.b.c.d (mapped), ::a.b.c.d (compatible), 64:ff9b::/96 (NAT64) and 2002::/16 (6to4).
  if (zeros(0, 10) && b[10] === 0xff && b[11] === 0xff) return isPrivateV4(v4(12));
  if (zeros(0, 12)) return isPrivateV4(v4(12));
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && zeros(4, 12)) return isPrivateV4(v4(12));
  if (b[0] === 0x20 && b[1] === 0x02) return isPrivateV4(v4(2));
  if ((b[0]! & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  if (b[0] === 0xfe && (b[1]! & 0xc0) === 0x80) return true; // fe80::/10 link local
  if (b[0] === 0xfe && (b[1]! & 0xc0) === 0xc0) return true; // fec0::/10 old site local
  if (b[0] === 0xff) return true; // multicast
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true; // documentation
  return false;
}

/** True for loopback, private, link-local, CGNAT, multicast and reserved addresses (IPv4 and IPv6). */
export function isPrivateIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '');
  const version = isIP(clean.split('%')[0]!);
  if (version === 4) return isPrivateV4(clean);
  if (version === 6) return isPrivateV6(clean);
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

/**
 * True when the domain (or the part after "*." in a pattern) is itself a public suffix, such as
 * com, co.uk, github.io or vercel.app: a name shared by many unrelated owners' sites, so no single
 * site owner can allow or verify all of it.
 */
export function isPublicSuffix(domainOrPattern: string): boolean {
  const domain = domainOrPattern.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
  if (!domain) return false;
  return getPublicSuffix(domain, { allowPrivateDomains: true }) === domain;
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
  // A wildcard on a public suffix would cover other people's sites; saved ones are ignored.
  return !!scope.verifiedWildcard && !isPublicSuffix(scope.verifiedWildcard) && hostMatchesPattern(host, scope.verifiedWildcard);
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
  return (scope.allowedDomains ?? []).some((p) => !isPublicSuffix(p) && hostMatchesPattern(url.hostname, p));
}
