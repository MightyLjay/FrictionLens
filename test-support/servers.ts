// Starts the demo shop (and, for the end-to-end test, the web app) on their own ports and build
// folders, so tests never collide with a `pnpm dev` that is already running.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { REPO_ROOT } from './env';

export interface StartedServer {
  url: string;
  stop(): Promise<void>;
}

const NEXT_BIN = path.join(REPO_ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

function killTree(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}

export async function waitForUrl(url: string, timeoutMs: number, child?: ChildProcess, log?: () => string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) throw new Error(`Server exited (code ${child.exitCode}) before ${url} answered.\n${log?.() ?? ''}`);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out after ${timeoutMs / 1000}s waiting for ${url}.\n${log?.() ?? ''}`);
}

/** `next dev` for one app, in `.next-test` (or `distDir`), with extra environment variables. */
export async function startNextApp(opts: {
  app: 'demo-shop' | 'web';
  port: number;
  env?: Record<string, string>;
  healthPath: string;
  distDir?: string;
  timeoutMs?: number;
}): Promise<StartedServer> {
  const url = `http://localhost:${opts.port}`;
  let output = '';
  const child = spawn(process.execPath, [NEXT_BIN, 'dev', '--port', String(opts.port)], {
    cwd: path.join(REPO_ROOT, 'apps', opts.app),
    env: { ...process.env, NEXT_DIST_DIR: opts.distDir ?? '.next-test', NEXT_TELEMETRY_DISABLED: '1', ...opts.env },
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const collect = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-8000);
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  try {
    await waitForUrl(`${url}${opts.healthPath}`, opts.timeoutMs ?? 180_000, child, () => output);
  } catch (err) {
    killTree(child);
    throw err;
  }
  return {
    url,
    stop: async () => {
      killTree(child);
    },
  };
}

/** The demo shop for agent tests: FL_TEST_DEMO_SHOP_URL if set, else a fresh server on port 3112. */
export async function startDemoShop(port = 3112): Promise<StartedServer> {
  const external = process.env.FL_TEST_DEMO_SHOP_URL;
  if (external) return { url: external.replace(/\/+$/, ''), stop: async () => undefined };
  return startNextApp({ app: 'demo-shop', port, healthPath: '/api/health', env: { DEMO_FLAWS: 'all' } });
}
