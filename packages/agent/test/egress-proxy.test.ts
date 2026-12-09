// The browser's SSRF guard: a redirect from a trusted host to a private address is refused.
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { startEgressProxy, type EgressProxy } from '../src/browser/egress-proxy';

function listen(handler: http.RequestListener): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as AddressInfo).port }));
  });
}

let secret: { server: Server; port: number };
let site: { server: Server; port: number };
let proxy: EgressProxy;
let browser: Browser;
const blocked: string[] = [];

beforeAll(async () => {
  secret = await listen((_req, res) => res.end('internal secret'));
  site = await listen((req, res) => {
    if (req.url === '/jump') {
      res.writeHead(302, { location: `http://127.0.0.1:${secret.port}/` });
      return res.end();
    }
    res.end('public page');
  });
  proxy = await startEgressProxy({
    trustedHosts: [`127.0.0.1:${site.port}`],
    onBlocked: (target) => blocked.push(target),
  });
  browser = await chromium.launch({ proxy: { server: proxy.url, bypass: '<-loopback>' } });
});

afterAll(async () => {
  await browser?.close();
  await proxy?.close();
  secret?.server.close();
  site?.server.close();
});

describe('egress proxy', () => {
  it('lets a trusted host through', async () => {
    const page = await browser.newPage();
    const res = await page.goto(`http://127.0.0.1:${site.port}/`);
    expect(res?.status()).toBe(200);
    expect(await page.textContent('body')).toContain('public page');
    await page.close();
  });

  it('refuses a redirect to a private address', async () => {
    const page = await browser.newPage();
    const res = await page.goto(`http://127.0.0.1:${site.port}/jump`).catch(() => null);
    const body = (await page.textContent('body').catch(() => '')) ?? '';
    expect(body).not.toContain('internal secret');
    if (res) expect(res.status()).toBe(403);
    expect(blocked.some((b) => b.includes(String(secret.port)))).toBe(true);
    await page.close();
  });

  it('refuses localhost and private literals directly', async () => {
    const page = await browser.newPage();
    const res = await page.goto(`http://127.0.0.1:${secret.port}/`).catch(() => null);
    const body = (await page.textContent('body').catch(() => '')) ?? '';
    expect(body).not.toContain('internal secret');
    if (res) expect(res.status()).toBe(403);
    await page.close();
  });
});
