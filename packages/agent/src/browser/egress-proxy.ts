// SSRF guard for the browser (section 7). When private targets are not allowed, Chromium sends
// every request through this local proxy: page loads, each hop of a redirect chain, iframes,
// images, fetches and websockets. The proxy resolves the host itself, refuses private, loopback,
// link-local and metadata addresses, and connects to the address it checked, so DNS rebinding
// between the check and the connection cannot slip through. Playwright's request routing only
// sees the first URL of a redirect chain, so it cannot do this job alone.
import { lookup } from 'node:dns/promises';
import http, { type IncomingMessage } from 'node:http';
import net, { type Socket } from 'node:net';
import { isPrivateIp } from '@fl/shared/server';

export interface EgressProxyOptions {
  /** "host:port" pairs that are always allowed, even on private addresses (the bundled demo shop). */
  trustedHosts?: string[];
  /** DNS lookup; returns every address of the host. */
  resolve?: (host: string) => Promise<string[]>;
  /** Called for each refused request, for logging. */
  onBlocked?: (target: string, reason: string) => void;
}

export interface EgressProxy {
  /** e.g. http://127.0.0.1:53124 */
  url: string;
  close(): Promise<void>;
}

class BlockedTargetError extends Error {}

const defaultResolve = async (host: string) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

function splitHostPort(value: string, defaultPort: number): { host: string; port: number } {
  const m = /^\[([^\]]+)\](?::(\d+))?$/.exec(value) ?? /^([^:]+)(?::(\d+))?$/.exec(value);
  if (!m?.[1]) throw new BlockedTargetError(`Invalid target ${value}`);
  return { host: m[1].toLowerCase(), port: m[2] ? Number(m[2]) : defaultPort };
}

export async function startEgressProxy(opts: EgressProxyOptions = {}): Promise<EgressProxy> {
  const resolve = opts.resolve ?? defaultResolve;
  const trusted = new Set((opts.trustedHosts ?? []).map((h) => h.toLowerCase()));

  /** The address to connect to, after the safety check. Throws BlockedTargetError when refused. */
  async function safeAddress(host: string, port: number): Promise<string> {
    if (trusted.has(`${host}:${port}`)) return host;
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
      throw new BlockedTargetError(`${host} is a private address`);
    }
    let addresses: string[];
    if (net.isIP(host)) addresses = [host];
    else {
      try {
        addresses = await resolve(host);
      } catch {
        throw new BlockedTargetError(`could not resolve ${host}`);
      }
    }
    if (!addresses.length) throw new BlockedTargetError(`could not resolve ${host}`);
    if (addresses.some((a) => isPrivateIp(a))) throw new BlockedTargetError(`${host} resolves to a private address`);
    return addresses[0]!;
  }

  function refuse(socket: Socket, target: string, err: unknown): void {
    const reason = err instanceof BlockedTargetError ? err.message : 'connection failed';
    if (err instanceof BlockedTargetError) opts.onBlocked?.(target, reason);
    const status = err instanceof BlockedTargetError ? '403 Forbidden' : '502 Bad Gateway';
    socket.end(`HTTP/1.1 ${status}\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nFrictionLens blocked this request: ${reason}\n`);
  }

  function rawHeaders(req: IncomingMessage, path: string): string {
    const lines = [`${req.method} ${path} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i]!;
      if (/^proxy-/i.test(name)) continue;
      lines.push(`${name}: ${req.rawHeaders[i + 1]}`);
    }
    return `${lines.join('\r\n')}\r\n\r\n`;
  }

  const server = http.createServer(async (req, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '');
      if (url.protocol !== 'http:') throw new BlockedTargetError('only http is proxied without CONNECT');
    } catch {
      res.writeHead(400).end();
      return;
    }
    const port = url.port ? Number(url.port) : 80;
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    let address: string;
    try {
      address = await safeAddress(host, port);
    } catch (err) {
      const reason = err instanceof BlockedTargetError ? err.message : 'connection failed';
      opts.onBlocked?.(url.toString(), reason);
      res.writeHead(403, { 'content-type': 'text/plain' }).end(`FrictionLens blocked this request: ${reason}\n`);
      return;
    }
    const headers = { ...req.headers };
    for (const name of Object.keys(headers)) if (name.startsWith('proxy-')) delete headers[name];
    const upstream = http.request(
      { host: address, port, method: req.method, path: `${url.pathname}${url.search}`, headers, setHost: false },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.rawHeaders);
        up.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502).end();
      else res.destroy();
    });
    req.pipe(upstream);
  });

  // HTTPS and wss: a TCP tunnel to the checked address.
  server.on('connect', async (req: IncomingMessage, client: Socket, head: Buffer) => {
    const target = req.url ?? '';
    client.on('error', () => undefined);
    try {
      const { host, port } = splitHostPort(target, 443);
      const address = await safeAddress(host, port);
      const upstream = net.connect(port, address, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    } catch (err) {
      refuse(client, target, err);
    }
  });

  // Plain ws:// upgrades.
  server.on('upgrade', async (req: IncomingMessage, client: Socket, head: Buffer) => {
    client.on('error', () => undefined);
    try {
      const url = new URL(req.url ?? '');
      const port = url.port ? Number(url.port) : 80;
      const address = await safeAddress(url.hostname.replace(/^\[|\]$/g, '').toLowerCase(), port);
      const upstream = net.connect(port, address, () => {
        upstream.write(rawHeaders(req, `${url.pathname}${url.search}`));
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    } catch (err) {
      refuse(client, req.url ?? '', err);
    }
  });

  server.on('clientError', (_err, socket) => socket.destroy());
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const { port } = server.address() as net.AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolveClose) => {
        server.closeAllConnections();
        server.close(() => resolveClose());
      }),
  };
}
