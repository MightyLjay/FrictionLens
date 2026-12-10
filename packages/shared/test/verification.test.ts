// Ownership verification (section 7): DNS TXT, meta tag or /.well-known file.
import { describe, expect, it } from 'vitest';
import { checkSiteVerification } from '../src/server/verification';

const TOKEN = 'tok-123';

function fakeFetch(pages: Record<string, string>) {
  return (async (url: string | URL | Request) => {
    const body = pages[String(url)];
    return new Response(body ?? 'not found', { status: body === undefined ? 404 : 200 });
  }) as typeof fetch;
}

describe('checkSiteVerification', () => {
  it('accepts the DNS TXT record on the site host', async () => {
    const result = await checkSiteVerification(
      { baseUrl: 'https://shop.example.com/', tokens: [TOKEN] },
      { resolveTxt: async () => [[`frictionlens-verify=${TOKEN}`]], fetch: fakeFetch({}) },
    );
    expect(result).toMatchObject({ ok: true, method: 'DNS_TXT' });
  });

  it('skips the DNS lookup for an IP address and checks the file instead', async () => {
    let lookups = 0;
    const result = await checkSiteVerification(
      { baseUrl: 'http://127.0.0.1:3002/', tokens: [TOKEN] },
      {
        allowPrivate: true,
        resolveTxt: async () => {
          lookups++;
          return [];
        },
        fetch: fakeFetch({ 'http://127.0.0.1:3002/': '<html></html>', 'http://127.0.0.1:3002/.well-known/frictionlens.txt': `${TOKEN}\n` }),
      },
    );
    expect(lookups).toBe(0);
    expect(result).toMatchObject({ ok: true, method: 'FILE' });
  });

  it('fails with a reason for each method when no proof is found', async () => {
    const result = await checkSiteVerification(
      { baseUrl: 'https://shop.example.com/', tokens: [TOKEN] },
      { resolveTxt: async () => [], fetch: fakeFetch({ 'https://shop.example.com/': '<html></html>' }) },
    );
    expect(result.ok).toBe(false);
    expect(result.details.join(' ')).toMatch(/DNS.*Meta tag.*File/s);
  });
});

describe('wildcard verification', () => {
  const page = fakeFetch({ 'https://pr-1.preview.example.com/': `<meta name="frictionlens-verify" content="${TOKEN}">` });

  it('needs the TXT record on the parent domain: a meta tag on one address is not enough', async () => {
    const result = await checkSiteVerification(
      { baseUrl: 'https://pr-1.preview.example.com/', tokens: [TOKEN], wildcard: '*.preview.example.com' },
      { resolveTxt: async () => [], fetch: page },
    );
    expect(result.ok).toBe(false);
    expect(result.details.join(' ')).toMatch(/preview\.example\.com/);
  });

  it('passes with the TXT record on the parent domain', async () => {
    const asked: string[] = [];
    const result = await checkSiteVerification(
      { baseUrl: 'https://pr-1.preview.example.com/', tokens: [TOKEN], wildcard: '*.preview.example.com' },
      {
        resolveTxt: async (host) => {
          asked.push(host);
          return host === 'preview.example.com' ? [[`frictionlens-verify=${TOKEN}`]] : [];
        },
        fetch: page,
      },
    );
    expect(result).toMatchObject({ ok: true, method: 'DNS_TXT' });
    expect(asked).toEqual(['preview.example.com']);
  });

  it('refuses a wildcard on a public suffix or one that does not cover the site', async () => {
    let lookups = 0;
    const deps = {
      resolveTxt: async () => {
        lookups++;
        return [[`frictionlens-verify=${TOKEN}`]];
      },
      fetch: page,
    };
    const suffix = await checkSiteVerification({ baseUrl: 'https://alice.github.io/', tokens: [TOKEN], wildcard: '*.github.io' }, deps);
    const elsewhere = await checkSiteVerification({ baseUrl: 'https://pr-1.preview.example.com/', tokens: [TOKEN], wildcard: '*.attacker.com' }, deps);
    expect(suffix.ok).toBe(false);
    expect(elsewhere.ok).toBe(false);
    expect(lookups).toBe(0);
  });
});
