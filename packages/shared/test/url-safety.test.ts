import { afterEach, describe, expect, it } from 'vitest';
import { assertSafeTarget, hostMatchesPattern, isNavigationAllowed, isPrivateIp, isPublicSuffix, isVerifiedHost } from '../src/server/url-safety';

const publicDns = async () => ['93.184.216.34'];

describe('SSRF protection', () => {
  const saved = process.env.DEMO_SHOP_URL;
  afterEach(() => {
    if (saved === undefined) delete process.env.DEMO_SHOP_URL;
    else process.env.DEMO_SHOP_URL = saved;
  });

  it('knows private and reserved addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111', '::ffff:8.8.8.8', '2002:0808:0808::1']) expect(isPrivateIp(ip), ip).toBe(false);
  });

  it('sees through IPv6 forms that embed a private IPv4 address', () => {
    // WHATWG URL rewrites [::ffff:169.254.169.254] to [::ffff:a9fe:a9fe].
    const host = new URL('http://[::ffff:169.254.169.254]/').hostname;
    expect(isPrivateIp(host)).toBe(true);
    for (const ip of ['::ffff:a9fe:a9fe', '::ffff:7f00:1', '::127.0.0.1', '64:ff9b::a9fe:a9fe', '2002:a9fe:a9fe::1', '0:0:0:0:0:ffff:0a00:0001', 'fec0::1', '2001:db8::1']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });

  it('blocks a webhook-style URL pointing at a mapped metadata address', async () => {
    await expect(assertSafeTarget('http://[::ffff:a9fe:a9fe]/latest', { allowPrivate: false })).rejects.toThrow(/private/);
  });

  it('blocks private targets unless allowed', async () => {
    delete process.env.DEMO_SHOP_URL;
    await expect(assertSafeTarget('http://localhost:3000', { allowPrivate: false })).rejects.toThrow(/private/);
    await expect(assertSafeTarget('http://169.254.169.254/latest/meta-data', { allowPrivate: false })).rejects.toThrow(/private/);
    await expect(assertSafeTarget('https://internal.example', { allowPrivate: false, resolve: async () => ['10.0.0.5'] })).rejects.toThrow(/private/);
    await expect(assertSafeTarget('https://mixed.example', { allowPrivate: false, resolve: async () => ['93.184.216.34', '127.0.0.1'] })).rejects.toThrow();
    await expect(assertSafeTarget('https://shop.example', { allowPrivate: false, resolve: publicDns })).resolves.toBeInstanceOf(URL);
    await expect(assertSafeTarget('http://localhost:3000', { allowPrivate: true })).resolves.toBeInstanceOf(URL);
  });

  it('rejects other schemes and embedded credentials', async () => {
    await expect(assertSafeTarget('file:///etc/passwd', { allowPrivate: true })).rejects.toThrow(/http/);
    await expect(assertSafeTarget('https://user:pw@shop.example', { allowPrivate: true })).rejects.toThrow(/password/);
    await expect(assertSafeTarget('not a url')).rejects.toThrow(/valid/);
  });

  it('always allows the configured demo shop', async () => {
    process.env.DEMO_SHOP_URL = 'http://localhost:3002';
    await expect(assertSafeTarget('http://localhost:3002/cart', { allowPrivate: false })).resolves.toBeInstanceOf(URL);
    await expect(assertSafeTarget('http://localhost:3000/', { allowPrivate: false })).rejects.toThrow();
  });
});

describe('staying on the verified domain', () => {
  const scope = { baseUrl: 'https://www.shop.example', verifiedWildcard: '*.preview.shop.example', allowedDomains: ['checkout.stripe.com', '*.paypal.com'] };

  it('allows the site, its www twin, the verified wildcard and the allow list', () => {
    expect(isNavigationAllowed('https://shop.example/cart', scope)).toBe(true);
    expect(isNavigationAllowed('https://pr-12.preview.shop.example/', scope)).toBe(true);
    expect(isNavigationAllowed('https://checkout.stripe.com/pay', scope)).toBe(true);
    expect(isNavigationAllowed('https://www.paypal.com/', scope)).toBe(true);
    expect(isNavigationAllowed('about:blank', scope)).toBe(true);
  });

  it('refuses everything else', () => {
    expect(isNavigationAllowed('https://evil.example/', scope)).toBe(false);
    expect(isNavigationAllowed('https://shop.example.evil.test/', scope)).toBe(false);
    expect(isNavigationAllowed('https://api.shop.example/', scope)).toBe(false);
    expect(isNavigationAllowed('javascript:alert(1)', scope)).toBe(false);
    expect(isNavigationAllowed('data:text/html,hi', scope)).toBe(false);
    expect(isVerifiedHost('notshop.example', scope)).toBe(false);
  });

  it('matches wildcard patterns on label boundaries', () => {
    expect(hostMatchesPattern('a.b.example.com', '*.example.com')).toBe(true);
    expect(hostMatchesPattern('example.com', '*.example.com')).toBe(true);
    expect(hostMatchesPattern('badexample.com', '*.example.com')).toBe(false);
    expect(hostMatchesPattern('example.com.', 'EXAMPLE.com')).toBe(true);
  });
});

describe('public suffixes', () => {
  it('recognises names shared by many owners, with or without "*."', () => {
    for (const d of ['com', 'co.uk', 'github.io', '*.github.io', 'vercel.app', '*.pages.dev']) expect(isPublicSuffix(d), d).toBe(true);
    for (const d of ['example.com', 'shop.example.co.uk', 'alice.github.io', '*.preview.example.com', 'checkout.stripe.com']) expect(isPublicSuffix(d), d).toBe(false);
  });

  it('never lets an allowed domain or wildcard on a public suffix widen the scope', () => {
    const scope = { baseUrl: 'https://alice.github.io/', verifiedWildcard: '*.github.io', allowedDomains: ['*.vercel.app', 'checkout.stripe.com'] };
    expect(isVerifiedHost('alice.github.io', scope)).toBe(true);
    expect(isVerifiedHost('bob.github.io', scope)).toBe(false);
    expect(isNavigationAllowed('https://bob.github.io/', scope)).toBe(false);
    expect(isNavigationAllowed('https://someone.vercel.app/', scope)).toBe(false);
    expect(isNavigationAllowed('https://checkout.stripe.com/pay', scope)).toBe(true);
  });
});
