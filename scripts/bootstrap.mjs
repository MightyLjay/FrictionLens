#!/usr/bin/env node
// Creates .env from .env.example and fills in fresh secrets. Running it again only
// fills values that are still empty; it never overwrites what you have set.
//
//   pnpm bootstrap              # for Docker (Postgres + Redis + MinIO from docker-compose.yml)
//   pnpm bootstrap --no-docker  # Postgres via `pnpm services`, queues in Postgres, files on disk
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const examplePath = path.join(root, '.env.example');
const envPath = path.join(root, '.env');
const noDocker = process.argv.includes('--no-docker');

const fresh = !existsSync(envPath);
let text = readFileSync(fresh ? examplePath : envPath, 'utf8');

const generated = {
  AUTH_SECRET: () => randomBytes(32).toString('base64url'),
  ENCRYPTION_KEY: () => randomBytes(32).toString('hex'),
};
const overrides = noDocker ? { QUEUE_BACKEND: 'postgres', STORAGE_DRIVER: 'local' } : {};

const changed = [];
function setValue(key, value, { onlyIfEmpty }) {
  const re = new RegExp(`^${key}=(.*)$`, 'm');
  const match = re.exec(text);
  if (match) {
    if (onlyIfEmpty && match[1].trim() !== '') return;
    if (match[1] === value) return;
    text = text.replace(re, `${key}=${value}`);
  } else {
    text = `${text.replace(/\s*$/, '\n')}${key}=${value}\n`;
  }
  changed.push(key);
}

for (const [key, make] of Object.entries(generated)) setValue(key, make(), { onlyIfEmpty: true });
for (const [key, value] of Object.entries(overrides)) setValue(key, value, { onlyIfEmpty: false });

writeFileSync(envPath, text);
console.log(fresh ? 'Created .env from .env.example.' : 'Updated .env.');
if (changed.length) console.log(`Set: ${changed.join(', ')}`);
if (noDocker) {
  console.log('No-Docker mode: run `pnpm services` in another terminal to start PostgreSQL.');
} else {
  console.log('Next: `docker compose up -d` to start PostgreSQL, Redis and MinIO.');
}
console.log('AI provider: set ANTHROPIC_API_KEY in .env, or sign in once with `ant auth login`.');
