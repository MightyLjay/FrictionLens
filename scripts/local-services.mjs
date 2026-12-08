#!/usr/bin/env node
// Runs a local PostgreSQL server without Docker, using the PostgreSQL binaries that the
// embedded-postgres npm packages install. Data lives in .local/pg-data. It uses the user,
// password, port and database name from DATABASE_URL, so the same .env works with this or
// with `docker compose up -d`.
// Keep this running in its own terminal; Ctrl+C stops the database.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));

const url = new URL(process.env.DATABASE_URL || 'postgresql://frictionlens:frictionlens@localhost:5432/frictionlens');
const port = Number(url.port || 5432);
const user = decodeURIComponent(url.username || 'frictionlens');
const password = decodeURIComponent(url.password || 'frictionlens');
const database = url.pathname.replace(/^\//, '') || 'frictionlens';

if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
  console.error(`DATABASE_URL points at ${url.hostname}, not localhost. Nothing to start.`);
  process.exit(1);
}
if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(database)) {
  console.error(`Unsupported database name "${database}". Use letters, digits and underscores.`);
  process.exit(1);
}

const PACKAGES = {
  'win32-x64': '@embedded-postgres/windows-x64',
  'linux-x64': '@embedded-postgres/linux-x64',
  'linux-arm64': '@embedded-postgres/linux-arm64',
  'darwin-arm64': '@embedded-postgres/darwin-arm64',
  'darwin-x64': '@embedded-postgres/darwin-x64',
};
const pkg = PACKAGES[`${process.platform}-${process.arch}`];
if (!pkg) {
  console.error(`No bundled PostgreSQL for ${process.platform}-${process.arch}. Use \`docker compose up -d\` or your own PostgreSQL.`);
  process.exit(1);
}

function portInUse(p) {
  return new Promise((resolve) => {
    const socket = net.connect({ port: p, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

// Windows programs such as initdb and postgres fail on paths longer than 260 characters,
// and PostgreSQL refuses data folders reached through junctions. When the repo sits in a
// deep folder, the binaries are copied once to a short folder, and the data folder moves
// to ~/.frictionlens if its own path would be too long for the files inside it.
const LONG_PATH = 100;
const LONG_DATA_PATH = 200;

function dataPathFor(repoDataDir) {
  if (process.platform !== 'win32' || repoDataDir.length <= LONG_DATA_PATH) return repoDataDir;
  const dir = path.join(os.homedir(), '.frictionlens', `pg-data-${createHash('sha256').update(repoDataDir).digest('hex').slice(0, 8)}`);
  console.log(`This folder's path is too long for PostgreSQL on Windows; the data lives in ${dir} instead.`);
  return dir;
}

function shortBinaryDir(nativeDir, version) {
  if (process.platform !== 'win32' || nativeDir.length < LONG_PATH) return nativeDir;
  const target = path.join(os.tmpdir(), `fl-pgsql-${version}`);
  const marker = path.join(target, '.complete');
  if (!existsSync(marker)) {
    console.log('Copying the PostgreSQL binaries to a short folder (Windows path length limit) …');
    rmSync(target, { recursive: true, force: true });
    cpSync(nativeDir, target, { recursive: true });
    writeFileSync(marker, '');
  }
  return target;
}

if (await portInUse(port)) {
  console.log(`Port ${port} is already in use. If that is your PostgreSQL server, you are all set.`);
  process.exit(0);
}

let binaries;
try {
  binaries = await import(pkg);
} catch {
  console.error(`The PostgreSQL binaries (${pkg}) are not installed. Run \`pnpm install\`, or use \`docker compose up -d\`.`);
  process.exit(1);
}
const nativeDir = path.dirname(path.dirname(binaries.postgres));
const pkgVersion = JSON.parse(readFileSync(path.join(nativeDir, '..', 'package.json'), 'utf8')).version;
const binDir = path.join(shortBinaryDir(nativeDir, pkgVersion), path.basename(path.dirname(binaries.postgres)));
const exe = (name) => path.join(binDir, path.basename(binaries[name]));

const dataDir = dataPathFor(path.join(root, '.local', 'pg-data'));
mkdirSync(dataDir, { recursive: true });

if (!existsSync(path.join(dataDir, 'PG_VERSION'))) {
  console.log('Creating a new PostgreSQL data folder …');
  const pwFile = path.join(os.tmpdir(), `fl-pg-${randomBytes(6).toString('hex')}.pw`);
  writeFileSync(pwFile, `${password}\n`, { mode: 0o600 });
  let init;
  try {
    init = spawnSync(
      exe('initdb'),
      [`--pgdata=${dataDir}`, '--auth=scram-sha-256', `--username=${user}`, `--pwfile=${pwFile}`, '--encoding=UTF8', '--locale=C'],
      { encoding: 'utf8', env: { ...process.env, LC_MESSAGES: 'C' } },
    );
  } finally {
    rmSync(pwFile, { force: true });
  }
  if (init.status !== 0) {
    console.error(init.stderr || init.stdout || `initdb exited with code ${init.status}`);
    process.exit(1);
  }
}

const server = spawn(exe('postgres'), ['-D', dataDir, '-p', String(port), '-c', 'listen_addresses=localhost', '-c', 'max_connections=200'], {
  env: { ...process.env, LC_MESSAGES: 'C' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stopping = false;
const ready = new Promise((resolve, reject) => {
  const onData = (chunk) => {
    const text = chunk.toString();
    for (const line of text.split(/\r?\n/)) {
      if (/database system is ready to accept connections/.test(line)) resolve();
      else if (/\b(FATAL|PANIC|ERROR)\b/.test(line)) console.error(line.trim());
    }
  };
  server.stdout.on('data', onData);
  server.stderr.on('data', onData);
  server.once('exit', (code) => {
    if (!stopping) reject(new Error(`PostgreSQL exited with code ${code}.`));
  });
});

try {
  await ready;
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const client = new pg.Client({ host: '127.0.0.1', port, user, password, database: 'postgres' });
await client.connect();
const exists = await client.query('select 1 from pg_database where datname = $1', [database]);
if (!exists.rowCount) {
  await client.query(`create database "${database}"`);
  console.log(`Created database "${database}".`);
}
const version = await client.query('show server_version');
await client.end();

console.log(`PostgreSQL ${version.rows[0].server_version} is running on port ${port}. Press Ctrl+C to stop it.`);

async function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('Stopping PostgreSQL …');
  // pg_ctl sends a proper "fast shutdown" signal on every platform, including Windows.
  const stop = spawnSync(exe('pg_ctl'), ['stop', '-D', dataDir, '-m', 'fast', '-w'], { encoding: 'utf8' });
  if (stop.status !== 0) server.kill();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.once('exit', (code) => {
  if (!stopping) {
    console.error(`PostgreSQL stopped unexpectedly (code ${code}).`);
    process.exit(1);
  }
});
