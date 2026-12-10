// One browser context per run (section 5.1): persona device, network and CPU throttling,
// zoom, video and trace, the X-FrictionLens-Token header, domain restrictions, download and
// popup blocking, and at most one page load per second.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { BOT_UA_SUFFIX, NETWORK_CONDITIONS } from '@fl/shared';
import { assertSafeTarget, isNavigationAllowed, isPrivateIp, isVerifiedHost, privateTargetsAllowed, trustedOrigins, type SiteDomainScope } from '@fl/shared/server';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { FailedRequest, RunConfig } from '../types';
import { startEgressProxy, type EgressProxy } from './egress-proxy';
import { initScript, MUTATIONS_SCRIPT } from './page-scripts';

let sharedBrowser: Browser | null = null;
let launching: Promise<Browser> | null = null;
let egressProxy: EgressProxy | null = null;

function trustedHostPorts(): string[] {
  return trustedOrigins().map((origin) => {
    const u = new URL(origin);
    return `${u.hostname}:${u.port || (u.protocol === 'https:' ? 443 : 80)}`;
  });
}

/** One Chromium per worker process, shared by all runs (each run gets its own isolated context). */
export async function getBrowser(): Promise<Browser> {
  if (sharedBrowser?.isConnected()) return sharedBrowser;
  if (!launching) {
    launching = (async () => {
      // Without ALLOW_PRIVATE_TARGETS every request goes through the egress proxy, which refuses
      // private addresses (including redirect hops, which request routing never sees).
      let proxy: { server: string; bypass: string } | undefined;
      if (!privateTargetsAllowed()) {
        egressProxy ??= await startEgressProxy({ trustedHosts: trustedHostPorts() });
        // "<-loopback>" stops Chromium from sending localhost straight past the proxy.
        proxy = { server: egressProxy.url, bypass: '<-loopback>' };
      }
      return chromium.launch({
        headless: process.env.HEADFUL !== '1',
        args: ['--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check'],
        proxy,
      });
    })()
      .then((b) => {
        sharedBrowser = b;
        b.on('disconnected', () => {
          if (sharedBrowser === b) sharedBrowser = null;
        });
        return b;
      })
      .finally(() => {
        launching = null;
      });
  }
  return launching;
}

export async function closeBrowser(): Promise<void> {
  const b = sharedBrowser;
  sharedBrowser = null;
  if (b) await b.close().catch(() => undefined);
  const p = egressProxy;
  egressProxy = null;
  if (p) await p.close().catch(() => undefined);
}

export async function browserAvailable(): Promise<boolean> {
  try {
    await getBrowser();
    return true;
  } catch {
    return false;
  }
}

export interface SessionEvents {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: FailedRequest[];
  blockedNavigations: string[];
  blockedPopups: string[];
  images: { url: string; bytes: number }[];
}

function emptyEvents(): SessionEvents {
  return { consoleErrors: [], pageErrors: [], failedRequests: [], blockedNavigations: [], blockedPopups: [], images: [] };
}

const MIN_NAVIGATION_INTERVAL_MS = 1000;
/** settle(): the page counts as settled once no request is open and the DOM has not changed for this long. */
const QUIET_MS = 400;
const SETTLE_MAX_MS = 6000;
/** Requests open longer than this (streams, long polling, analytics beacons) no longer hold settle() back. */
const LONG_REQUEST_MS = 4000;
/**
 * Page loads and form submissions (any non-GET request) are what the persona is waiting for, so
 * they hold settle() back however long they take, up to this cap: on a slow-3G persona a submit
 * can take several seconds.
 */
const ACTION_SETTLE_MAX_MS = 15_000;
/** A same-host fetch this soon after a page load or submit finished is treated as part of it. */
const FOLLOW_UP_MS = 2000;

interface InflightRequest {
  started: number;
  /** A page load or a form submission, as opposed to background traffic. */
  action: boolean;
}

export class BrowserSession {
  page!: Page;
  private firstPage: Page | null = null;
  private events: SessionEvents = emptyEvents();
  private lastNavigationAt = 0;
  private readonly safeHosts = new Map<string, boolean>();
  private videoPaths: string[] = [];
  /** Requests in flight in this context, with their start time. */
  private readonly inflight = new Map<object, InflightRequest>();
  private lastActionDoneAt = 0;
  readonly scope: SiteDomainScope;
  readonly startUrl: string;

  private constructor(
    readonly context: BrowserContext,
    private readonly config: RunConfig,
  ) {
    this.scope = {
      baseUrl: config.site.verifiedUrl,
      verifiedWildcard: config.site.verifiedWildcard,
      allowedDomains: config.site.allowedDomains,
    };
    this.startUrl = new URL(config.journey.startPath || '/', config.site.baseUrl).toString();
  }

  static async open(config: RunConfig): Promise<BrowserSession> {
    const { persona } = config;
    const device = persona.deviceProfile;
    await mkdir(config.workDir, { recursive: true });
    const browser = await getBrowser();
    const videoScale = Math.min(1, 1280 / device.viewport.width);
    const context = await browser.newContext({
      viewport: device.viewport,
      userAgent: `${device.userAgent} ${BOT_UA_SUFFIX}`,
      isMobile: device.isMobile,
      hasTouch: device.hasTouch,
      deviceScaleFactor: device.deviceScaleFactor,
      locale: persona.locale,
      timezoneId: persona.timezone,
      acceptDownloads: false,
      serviceWorkers: 'block',
      colorScheme: 'light',
      recordVideo: config.recordVideo
        ? {
            dir: path.join(config.workDir, 'video'),
            size: {
              width: Math.round(device.viewport.width * videoScale),
              height: Math.round(device.viewport.height * videoScale),
            },
          }
        : undefined,
    });
    const session = new BrowserSession(context, config);
    await session.setup();
    return session;
  }

  private async setup(): Promise<void> {
    const { context, config } = this;
    await context.addInitScript({ content: initScript(config.persona.zoomPercent) });
    if (config.recordTrace) await context.tracing.start({ screenshots: true, snapshots: true, sources: false });

    const siteHost = new URL(config.site.verifiedUrl).hostname;
    const token = config.site.allowlistToken;
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = request.url();
      let parsed: URL | null = null;
      try {
        parsed = new URL(url);
      } catch {
        // data:, blob: and similar
      }
      const isMainFrameNavigation = request.isNavigationRequest() && request.frame().parentFrame() === null;
      if (isMainFrameNavigation && parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
        if (!isNavigationAllowed(url, this.scope)) {
          this.events.blockedNavigations.push(url);
          return route.abort('blockedbyclient');
        }
        if (!(await this.hostIsSafe(parsed))) {
          this.events.blockedNavigations.push(url);
          return route.abort('blockedbyclient');
        }
        const wait = this.lastNavigationAt + MIN_NAVIGATION_INTERVAL_MS - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        this.lastNavigationAt = Date.now();
      } else if (parsed && !config.allowPrivateTargets && isPrivateLiteral(parsed.hostname) && !trustedOrigins().includes(parsed.origin)) {
        // Subresources on private addresses are blocked, except the configured demo shop's own
        // (on the live demo it runs at 127.0.0.1, and its pages need their CSS and scripts).
        return route.abort('blockedbyclient');
      }
      if (token && parsed && (parsed.hostname === siteHost || isVerifiedHost(parsed.hostname, this.scope))) {
        return route.continue({ headers: { ...request.headers(), 'x-frictionlens-token': token } });
      }
      return route.continue();
    });

    // Track open requests so settle() also waits for client-side navigations and form posts,
    // which load-state waits do not see once the document has loaded.
    context.on('request', (request) => {
      const type = request.resourceType();
      let mainFrameLoad = false;
      try {
        mainFrameLoad = type === 'document' && request.frame().parentFrame() === null;
      } catch {
        // service-worker requests have no frame
      }
      const now = Date.now();
      const submit = request.method() !== 'GET' && type !== 'ping' && type !== 'eventsource' && type !== 'websocket';
      // After a submit or a link click, a client-rendered app fetches the next view: Next.js marks
      // those fetches with an RSC header, and other apps fetch from their own host right after.
      let followUp = false;
      if (type === 'fetch' || type === 'xhr') {
        let sameHost = false;
        try {
          sameHost = new URL(request.url()).hostname === siteHost;
        } catch {
          // not a URL with a host
        }
        const afterAction = [...this.inflight.values()].some((r) => r.action) || now - this.lastActionDoneAt < FOLLOW_UP_MS;
        followUp = request.headers()['rsc'] === '1' || (sameHost && afterAction);
      }
      this.inflight.set(request, { started: now, action: mainFrameLoad || submit || followUp });
    });
    const done = (request: object) => {
      if (this.inflight.get(request)?.action) this.lastActionDoneAt = Date.now();
      this.inflight.delete(request);
    };
    context.on('requestfinished', done);
    context.on('requestfailed', done);

    context.on('page', (p) => {
      if (!this.page || p === this.page) return;
      void this.handlePopup(p);
    });

    const page = await context.newPage();
    this.firstPage = page;
    await this.attachPage(page);
  }

  private async hostIsSafe(url: URL): Promise<boolean> {
    if (this.config.allowPrivateTargets) return true;
    const cached = this.safeHosts.get(url.hostname);
    if (cached !== undefined) return cached;
    let ok = true;
    try {
      await assertSafeTarget(url.toString(), { allowPrivate: false });
    } catch {
      ok = false;
    }
    this.safeHosts.set(url.hostname, ok);
    return ok;
  }

  private async attachPage(page: Page): Promise<void> {
    this.page = page;
    const { persona } = this.config;
    page.on('console', (msg) => {
      if (msg.type() === 'error') this.events.consoleErrors.push(msg.text().slice(0, 500));
    });
    page.on('pageerror', (err) => {
      this.events.pageErrors.push(`${err.name}: ${err.message}`.slice(0, 500));
    });
    page.on('response', (response) => {
      const request = response.request();
      const status = response.status();
      const type = request.resourceType();
      if (status >= 400) {
        this.events.failedRequests.push({ url: response.url().slice(0, 500), status, method: request.method(), resourceType: type });
      }
      if (type === 'image') {
        const length = Number(response.headers()['content-length'] || 0);
        if (length > 0) this.events.images.push({ url: response.url(), bytes: length });
      }
    });
    page.on('requestfailed', (request) => {
      const failure = request.failure()?.errorText ?? '';
      if (failure.includes('ERR_BLOCKED_BY_CLIENT') || failure.includes('ERR_ABORTED')) return;
      if (request.resourceType() === 'document' || request.resourceType() === 'script' || request.resourceType() === 'fetch' || request.resourceType() === 'xhr') {
        this.events.failedRequests.push({ url: request.url().slice(0, 500), status: 0, method: request.method(), resourceType: request.resourceType() });
      }
    });
    // Request routing only sees the first URL of a redirect chain. A redirect that lands the
    // page outside the verified domain is caught here: the page goes back and the URL is
    // reported as a blocked navigation.
    page.on('framenavigated', (frame) => {
      if (frame !== page.mainFrame()) return;
      const url = frame.url();
      if (!url || url === 'about:blank' || isNavigationAllowed(url, this.scope)) return;
      this.events.blockedNavigations.push(url);
      void page
        .goBack({ timeout: 10_000 })
        .then((r) => (r && isNavigationAllowed(page.url(), this.scope) ? r : page.goto('about:blank')))
        .catch(() => page.goto('about:blank').catch(() => undefined));
    });
    page.on('download', (download) => {
      void download.cancel().catch(() => undefined);
    });
    const video = page.video();
    if (video) {
      void video
        .path()
        .then((p) => this.videoPaths.push(p))
        .catch(() => undefined);
    }
    const cdp = await this.context.newCDPSession(page);
    const net = NETWORK_CONDITIONS[persona.network];
    if (net) {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: net.latencyMs,
        downloadThroughput: (net.downloadKbps * 1000) / 8,
        uploadThroughput: (net.uploadKbps * 1000) / 8,
      });
    }
    if (persona.cpuSlowdown > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: persona.cpuSlowdown });
  }

  private async handlePopup(popup: Page): Promise<void> {
    try {
      await popup.waitForLoadState('domcontentloaded', { timeout: 8000 });
    } catch {
      // keep going with whatever loaded
    }
    const url = popup.url();
    if (url && url !== 'about:blank' && isNavigationAllowed(url, this.scope)) {
      // The persona continues in the new tab, like a real visitor would.
      await this.attachPage(popup);
      await popup.bringToFront().catch(() => undefined);
    } else {
      this.events.blockedPopups.push(url || 'about:blank');
      await popup.close().catch(() => undefined);
    }
  }

  async gotoStart(): Promise<void> {
    await this.page.goto(this.startUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  }

  /** Waits for the network to go quiet, at most 5 seconds (section 5.2). */
  async settle(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => undefined);
    await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
    // After a click, a single-page app may still be fetching and rendering the next view even
    // though the document's load states fired long ago. Wait until no request is open and the
    // DOM and URL have stopped changing.
    const started = Date.now();
    let last = await this.quietSignature();
    let quietSince = started;
    for (;;) {
      await new Promise((r) => setTimeout(r, 100));
      const now = Date.now();
      const open = [...this.inflight.values()];
      const waitingForAction = open.some((r) => r.action);
      if (now - started >= (waitingForAction ? ACTION_SETTLE_MAX_MS : SETTLE_MAX_MS)) return;
      const busy = waitingForAction || open.some((r) => now - r.started < LONG_REQUEST_MS);
      const sig = await this.quietSignature();
      if (busy || sig !== last) {
        last = sig;
        quietSince = now;
        continue;
      }
      if (now - quietSince >= QUIET_MS) return;
    }
  }

  private async quietSignature(): Promise<string> {
    const page = this.page;
    const mutations = await page.evaluate(`(${MUTATIONS_SCRIPT})()`).catch(() => -1);
    return `${page.url()}|${String(mutations)}`;
  }

  /** Events since the previous call. */
  drainEvents(): SessionEvents {
    const out = this.events;
    this.events = emptyEvents();
    return out;
  }

  async close(): Promise<{ videoPath: string | null; tracePath: string | null }> {
    let tracePath: string | null = null;
    if (this.config.recordTrace) {
      tracePath = path.join(this.config.workDir, 'trace.zip');
      try {
        await this.context.tracing.stop({ path: tracePath });
      } catch {
        tracePath = null;
      }
    }
    const firstVideo = this.firstPage?.video();
    await this.context.close().catch(() => undefined);
    let videoPath: string | null = null;
    if (firstVideo) {
      try {
        videoPath = await firstVideo.path();
      } catch {
        videoPath = this.videoPaths[0] ?? null;
      }
    }
    return { videoPath, tracePath };
  }
}

function isPrivateLiteral(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h === 'metadata.google.internal') return true;
  return /^[\d.]+$/.test(h) || h.includes(':') ? isPrivateIp(h) : false;
}
