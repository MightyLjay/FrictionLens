// Saves the recorded demo (/showcase) as static files for GitHub Pages (DEPLOY.md, "Recorded demo").
//
// Needs the web app built and running with NEXT_BASE_PATH set to the Pages path (default
// /FrictionLens), on a database where `pnpm seed:demo` has run. Screenshots are copied
// straight from the local storage folder the seed wrote to.
//
//   node scripts/export-showcase.mjs --url http://127.0.0.1:3220 --dist apps/web/.next-showcase \
//     --storage .local/storage --out showcase-site
import { cp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:3220' },
    base: { type: 'string', default: '/FrictionLens' },
    dist: { type: 'string', default: 'apps/web/.next-showcase' },
    storage: { type: 'string', default: '.local/storage' },
    out: { type: 'string', default: 'showcase-site' },
  },
});
// Accepts "FrictionLens" or "/FrictionLens" (Git Bash rewrites a leading slash into a Windows path).
const base = `/${values.base.replace(/^\/+|\/+$/g, '')}`;
const out = path.resolve(values.out);

async function exists(p) {
  return stat(p).then(
    () => true,
    () => false,
  );
}

const res = await fetch(`${values.url}${base}/showcase`);
if (!res.ok) throw new Error(`GET ${base}/showcase returned HTTP ${res.status}. Has \`pnpm seed:demo\` run on this database?`);
let html = await res.text();
// Media URLs are app-relative (/api/media/...); Next.js only adds the base path to its own assets.
html = html.replace(/(?<![\w/])\/api\/media\//g, `${base}/api/media/`);

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'showcase'), { recursive: true });

// Screenshots: /api/media/<key>?exp=…&sig=… is served as the file <key>; static hosts ignore the query.
const keys = new Set([...html.matchAll(/\/api\/media\/(orgs\/[\w./-]+)/g)].map((m) => m[1]));
let missing = 0;
for (const key of keys) {
  const from = path.resolve(values.storage, key);
  if (!(await exists(from))) {
    missing++;
    continue;
  }
  const to = path.join(out, 'api', 'media', key);
  await mkdir(path.dirname(to), { recursive: true });
  await cp(from, to);
}
if (missing) throw new Error(`${missing} of ${keys.size} screenshots are not in ${values.storage}; use the storage folder the seed wrote to.`);

// The app's scripts, styles and fonts.
await cp(path.join(values.dist, 'static'), path.join(out, '_next', 'static'), { recursive: true });

// Anything else the page links to under the base path (icons and the like).
const others = new Set(
  [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((m) => m[1].replace(/&amp;/g, '&'))
    .filter((u) => u.startsWith(`${base}/`) && !u.startsWith(`${base}/_next/static/`) && !u.startsWith(`${base}/api/media/`) && !u.startsWith(`${base}/showcase`)),
);
for (const url of others) {
  const r = await fetch(`${values.url}${url}`);
  if (!r.ok) continue;
  const to = path.join(out, decodeURIComponent(url.slice(base.length).split('?')[0]));
  await mkdir(path.dirname(to), { recursive: true });
  await writeFile(to, Buffer.from(await r.arrayBuffer()));
}

await writeFile(path.join(out, 'showcase', 'index.html'), html);
await writeFile(
  path.join(out, 'index.html'),
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>FrictionLens recorded demo</title>' +
    '<meta http-equiv="refresh" content="0; url=showcase/"><link rel="canonical" href="showcase/">' +
    '<p><a href="showcase/">Open the FrictionLens recorded demo</a></p></html>\n',
);
// GitHub Pages runs Jekyll by default, which drops folders starting with "_" (such as _next).
await writeFile(path.join(out, '.nojekyll'), '');
console.log(`Saved ${base}/showcase with ${keys.size} screenshots and ${others.size} other files to ${out}`);
