import { existsSync } from 'node:fs';
import path from 'node:path';

let cachedRoot: string | null = null;

/** The monorepo root (the folder with pnpm-workspace.yaml), so every app resolves .local/ the same way. */
export function repoRoot(): string {
  if (cachedRoot) return cachedRoot;
  let dir = process.cwd();
  for (let i = 0; i < 10; i++) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
      cachedRoot = dir;
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  cachedRoot = process.cwd();
  return cachedRoot;
}

export function fromRepoRoot(...segments: string[]): string {
  const first = segments[0];
  if (first && path.isAbsolute(first)) return path.resolve(...segments);
  return path.resolve(repoRoot(), ...segments);
}
