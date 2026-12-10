# Deploying FrictionLens

FrictionLens runs as three pieces plus managed services:

| Piece | What it does | Suggested host |
| --- | --- | --- |
| `apps/web` | Dashboard, marketing pages, REST API, Stripe and auth callbacks | Vercel (or any Node 22 host running `next start`) |
| `apps/worker` | Drives Chromium for persona runs, renders PDFs, sends alerts and webhooks, runs nightly maintenance | A container host with at least 2 GB RAM: Railway, Fly.io, Render or a VM. Use `apps/worker/Dockerfile`. |
| `apps/demo-shop` (optional) | The flawed demo store new users can test | Vercel, as a second project |
| Postgres 15+ | All data | Neon, Supabase, RDS or any managed Postgres |
| Redis 7+ | Job queue (`QUEUE_BACKEND=redis`) | Upstash, Railway Redis, ElastiCache. Not needed with `QUEUE_BACKEND=postgres`. |
| S3-compatible storage | Screenshots, videos, traces, PDFs | Cloudflare R2 or AWS S3 |

The web app never runs a browser. Everything slow happens in the worker, which scales horizontally: add more worker containers to run more tests at once.

For a public portfolio demo instead of a real service, see [Live demo](#live-demo-hugging-face-spaces) (everything in one container) or the free [Recorded demo](#recorded-demo-free-github-pages) below.

## Live demo (Hugging Face Spaces)

`deploy/huggingface/` holds a one-container demo for a Hugging Face Docker Space (CPU basic: 2 vCPU, 16 GB RAM). Since late 2026, Docker Spaces need Hugging Face's paid PRO plan; any Docker host with about 2 GB of memory can run the same image. For a free option without sign-ups, see [Recorded demo](#recorded-demo-free-github-pages). The container runs PostgreSQL, the demo shop, the worker and the web app, with `DEMO_MODE=1`:

- **Try the live demo** signs a visitor in to a new throwaway account. No email, password or card.
- Visitors go through onboarding on the Free plan (8 runs, 4 personas). The demo shop is the only site they can add; any other URL is refused.
- A scripted stand-in written for the demo shop plays the AI (`LLM_PROVIDER=replay`), so runs cost nothing and need no API key.
- Sandboxes are deleted after `DEMO_SANDBOX_HOURS` (24), with their screenshots and videos. One network can start 5 sandboxes an hour, and the whole demo 200 an hour.
- On start, the container also records the sample report behind "See a sample report" (about 3 minutes).
- Nothing is kept between starts: a restart is a reset. A free Space sleeps after two days without visitors and takes a few minutes to wake.

Never set `DEMO_MODE` on a real deployment: it lets anyone create an account without an email address.

### Put it online

1. Make sure the branch the Space builds has this code. It builds `main` unless you set the `FL_REF` variable (step 4).
2. Create a free account at [huggingface.co](https://huggingface.co).
3. Create a Space at [huggingface.co/new-space](https://huggingface.co/new-space): name `frictionlens`, SDK **Docker** with the **Blank** template, hardware **CPU basic (free)**, visibility **Public**.
4. In the Space's **Files** tab, upload `deploy/huggingface/Dockerfile` and `deploy/huggingface/README.md`, replacing the README the Space started with. Optional, under **Settings → Variables and secrets**:
   - `FL_REF` (variable): a branch or tag other than `main`.
   - `LLM_PROVIDER=anthropic` (variable) with an `ANTHROPIC_API_KEY` secret: real Claude runs, billed to that key and capped by `MAX_RUN_COST_USD` per run.
5. The build takes about 10–15 minutes; follow it under **Logs**. When the Space shows **Running**, open it at `https://<your-username>-frictionlens.hf.space`. Link to that address rather than the Space page: inside Hugging Face's page frame the demo can't keep a sign-in, so its button opens a new tab there.

To deploy new commits, push them to the branch, then use **Settings → Factory rebuild**.

To try the container locally: `docker build -t frictionlens-demo deploy/huggingface`, then `docker run --rm -p 7860:7860 frictionlens-demo` and open <http://localhost:7860>.

## Recorded demo (free, GitHub Pages)

A free alternative to the live demo: one finished test of the demo shop, saved as static files and served by GitHub Pages at <https://mightyljay.github.io/FrictionLens/>. Visitors watch every persona's replay and read the full report, but can't start runs. The page is `/showcase` in the web app; `scripts/export-showcase.mjs` saves it with its scripts, styles and screenshots.

It stays current by itself: the **Recorded demo** GitHub Action (`.github/workflows/showcase.yml`) records a new test and republishes `gh-pages` whenever the app changes on `main`. You can also run it by hand from the Actions tab.

To record and publish one from your own machine instead (with Postgres running and `STORAGE_DRIVER=local`):

1. Start the demo shop (`pnpm --filter @fl/demo-shop dev`, or a production build) at `DEMO_SHOP_URL`.
2. Record a test: `pnpm seed:demo`. It uses the scripted stand-in for the AI unless you pass `--real`.
3. Build and start the web app under the Pages path. In PowerShell:

   ```powershell
   $env:NEXT_BASE_PATH = 'FrictionLens'; $env:NEXT_DIST_DIR = '.next-showcase'
   pnpm --filter @fl/web build
   pnpm --filter @fl/web exec next start --port 3220
   ```

4. In another terminal: `node scripts/export-showcase.mjs --url http://127.0.0.1:3220 --storage <your LOCAL_STORAGE_DIR> --out showcase-site`.
5. Commit the contents of `showcase-site/` as the only files on the `gh-pages` branch and push it. GitHub Pages serves that branch (**Settings → Pages → Deploy from a branch → gh-pages, / (root)**).

## Accounts and keys you need

| Service | What to create | Env vars |
| --- | --- | --- |
| **Anthropic** | An API key with access to the models in `AGENT_MODEL`, `FAST_MODEL` and `REPORT_MODEL` | `ANTHROPIC_API_KEY` (worker) |
| **Postgres** | A database and a connection string. With a pooler (Neon, Supabase), use the pooled URL with `?pgbouncer=true` for the web app and the direct URL for migrations. | `DATABASE_URL` |
| **Redis** | A Redis instance with `maxmemory-policy noeviction` (BullMQ requirement) | `REDIS_URL` |
| **R2 or S3** | A private bucket and an access key limited to it | `S3_*` |
| **Resend** | An API key and a verified sending domain | `RESEND_API_KEY`, `EMAIL_FROM` |
| **Stripe** | Products and prices (`pnpm db:seed` creates them in test mode) and a webhook endpoint | `STRIPE_*` |
| **Sentry** (optional) | One project for the server (web + worker) and, if you like, one for the browser | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` |
| **Google OAuth** (optional) | An OAuth client with redirect URI `https://<APP_URL>/api/auth/callback/google` | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` |

## Steps

1. **Provision** Postgres, Redis and the bucket. Keep the bucket private; FrictionLens serves media through signed, expiring links.

2. **Generate secrets** (once; keep them stable, changing `ENCRYPTION_KEY` makes saved test logins unreadable):

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # AUTH_SECRET
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"      # ENCRYPTION_KEY
   ```

3. **Migrate and seed** from your machine (or a CI job) with the production `DATABASE_URL`:

   ```powershell
   pnpm install
   $env:DATABASE_URL = "<direct production connection string>"
   pnpm db:migrate
   $env:STRIPE_SECRET_KEY = "<sk_live_... or sk_test_...>"
   pnpm db:seed      # personas, journey templates, Stripe products and prices; prints the price ids
   ```

   Run `pnpm db:migrate` again on every deploy that adds a migration, before the new code goes live.

4. **Deploy the web app.** On Vercel: import the repo, set the root directory to `apps/web`, keep the detected Next.js settings, and enable "Include files outside the root directory". Set the env vars from the table below. Any other host: `pnpm install && pnpm --filter @fl/web build && pnpm --filter @fl/web start`.

5. **Deploy the worker** from the repository root:

   ```powershell
   docker build -f apps/worker/Dockerfile -t frictionlens-worker .
   docker run --init --ipc=host --env-file .env.production -p 3003:3003 frictionlens-worker
   ```

   On Railway, Fly or Render, point the service at `apps/worker/Dockerfile` with the repository root as build context, give it at least 2 GB RAM per 2 concurrent runs, and use `GET /health` on `WORKER_PORT` as the health check. The worker schedules its own maintenance (retention, usage resets, stuck-run recovery), so no external cron is needed.

6. **Stripe webhook.** In the Stripe dashboard add an endpoint `https://<APP_URL>/api/stripe/webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.

7. **Resend.** Verify your sending domain (SPF and DKIM records) and set `EMAIL_FROM` to an address on it.

8. **Demo shop (optional).** Deploy `apps/demo-shop` as its own Vercel project, then set `DEMO_SHOP_URL` on the web app and the worker to its URL. Leave `DEMO_SHOP_URL` empty to hide the "Use the demo shop" option.

9. **Smoke test.** Sign up, add the demo shop (or your own staging site), verify it, run one batch, open a replay and download the PDF. `/admin` (for `ADMIN_EMAILS`) shows worker heartbeats and queue depth.

## Environment variables

Web = needed by `apps/web`; Worker = needed by `apps/worker`. Both read the same names. `.env.example` has a one-line comment for each.

### Core

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `NODE_ENV` | ✓ | ✓ | `production` (set by Vercel and by the Dockerfile) |
| `APP_URL` | ✓ | ✓ | Public URL of the web app, e.g. `https://app.example.com`. Magic links are only sent for this origin, and the worker renders PDFs from it. |
| `DATABASE_URL` | ✓ | ✓ | Postgres connection string |
| `DATABASE_POOL_SIZE` | ✓ | ✓ | Prisma connections per process; `5` on serverless web, `10` on the worker |
| `QUEUE_BACKEND` | ✓ | ✓ | `redis` (recommended) or `postgres` |
| `REDIS_URL` | ✓ | ✓ | Redis URL (`rediss://` for TLS) when `QUEUE_BACKEND=redis` |
| `QUEUE_PG_POOL_SIZE` | ✓ | ✓ | Queue connections per process when `QUEUE_BACKEND=postgres` |
| `LOG_LEVEL` | ✓ | ✓ | `info` |
| `PRISMA_LOG_QUERIES` | ✓ | ✓ | empty |

### Auth and secrets

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `AUTH_SECRET` | ✓ | ✓ | 32 random bytes, base64. Also signs media links, so web and worker must share it. |
| `AUTH_TRUST_HOST` | ✓ | | `true` outside Vercel |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | ✓ | | Google OAuth client, or empty to hide Google sign-in |
| `ADMIN_EMAILS` | ✓ | | Comma-separated emails allowed to open `/admin` |
| `ENCRYPTION_KEY` | ✓ | ✓ | 64 hex characters. Encrypts saved test logins and Slack webhook URLs. |

### Email

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `RESEND_API_KEY` | ✓ | ✓ | Resend API key. Without it, production sends no email (and sign-in by email cannot work). |
| `EMAIL_FROM` | ✓ | ✓ | e.g. `FrictionLens <noreply@yourdomain.com>` on a verified domain |

### AI

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `ANTHROPIC_API_KEY` | | ✓ | Anthropic API key |
| `LLM_PROVIDER` | | ✓ | `anthropic` (`replay` is for tests only) |
| `AGENT_MODEL` | | ✓ | `claude-sonnet-5-5` |
| `FAST_MODEL` | | ✓ | `claude-haiku-5-5` |
| `REPORT_MODEL` | | ✓ | `claude-sonnet-5-5` |
| `AGENT_EFFORT` | | ✓ | `low` |
| `MAX_RUN_COST_USD` | | ✓ | `0.75` |
| `MAX_RUN_MINUTES` | | ✓ | `10` |
| `MODEL_PRICING_JSON` | ✓ | ✓ | empty, or price overrides |

### Storage

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `STORAGE_DRIVER` | ✓ | ✓ | `s3` (`local` only works when web and worker share a disk) |
| `S3_ENDPOINT` | ✓ | ✓ | R2: `https://<account>.r2.cloudflarestorage.com`; AWS: empty |
| `S3_REGION` | ✓ | ✓ | R2: `auto`; AWS: the bucket region |
| `S3_BUCKET` | ✓ | ✓ | Bucket name |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | ✓ | ✓ | Key limited to the bucket |
| `S3_FORCE_PATH_STYLE` | ✓ | ✓ | `false` for R2 and S3 (`true` only for MinIO) |
| `LOCAL_STORAGE_DIR` | ✓ | ✓ | Unused with `s3` |

### Billing

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `STRIPE_SECRET_KEY` | ✓ | ✓ | `sk_live_...` (or `sk_test_...` for a staging deploy) |
| `STRIPE_WEBHOOK_SECRET` | ✓ | | Signing secret of the webhook endpoint |
| `STRIPE_PRICE_STARTER_MONTHLY`, `STRIPE_PRICE_STARTER_ANNUAL`, `STRIPE_PRICE_GROWTH_MONTHLY`, `STRIPE_PRICE_GROWTH_ANNUAL`, `STRIPE_PRICE_AGENCY_MONTHLY`, `STRIPE_PRICE_AGENCY_ANNUAL` | ✓ | ✓ | Price ids printed by `pnpm db:seed` |

### Errors (Sentry)

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `SENTRY_DSN` | ✓ | ✓ | Server-side DSN; empty turns Sentry off |
| `SENTRY_ENVIRONMENT` | ✓ | ✓ | e.g. `production` |
| `NEXT_PUBLIC_SENTRY_DSN` | ✓ (build time) | | Browser DSN; empty turns it off |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | ✓ (build time) | | e.g. `production` |

| `SENTRY_AUTH_TOKEN` | ✓ (build time) | | Optional. An auth token with the `project:releases` scope; with it, the web build uploads source maps so browser stack traces are readable. Keep it secret. |
| `SENTRY_ORG`, `SENTRY_PROJECT` | ✓ (build time) | | The organization slug and the browser project that receive the source maps |

With `SENTRY_AUTH_TOKEN` set, `next build` uploads the source maps after compiling and then deletes the browser ones, so they are never served. Without it the build is unchanged and browser stack traces show minified code.

### Worker

| Variable | Web | Worker | Production value |
| --- | :-: | :-: | --- |
| `WORKER_CONCURRENCY` | | ✓ | Runs at once per container; about 300 MB RAM each |
| `WORKER_PORT` | | ✓ | Health endpoint port, `3003` |
| `WORKER_PUBLIC_IPS` | ✓ | | The workers' outbound IPs, shown on the allowlist page (use a static egress IP on your host) |
| `TEST_EMAIL_DOMAIN` | | ✓ | A catch-all domain you own, for generated test identities |
| `ALLOW_PRIVATE_TARGETS` | ✓ | ✓ | **`false`.** With `false` the worker refuses private, loopback and metadata addresses, including through redirects and DNS rebinding. |
| `HEADFUL` | | ✓ | empty |
| `FL_DISABLE_AXE` | | ✓ | empty |

### Demo shop

| Variable | Web | Worker | Demo shop | Production value |
| --- | :-: | :-: | :-: | --- |
| `DEMO_SHOP_URL` | ✓ | ✓ | | URL of the deployed demo shop, or empty |
| `DEMO_SHOP_VERIFY_TOKEN` | ✓ | ✓ | ✓ | Shared token the demo shop publishes |
| `DEMO_SHOP_ACCOUNT_PASSWORD` | | ✓ | ✓ | Password of the demo shop's pre-made account; set a non-default value |
| `DEMO_FLAWS`, `FLAW_*` | | | ✓ | `all` |
| `DEMO_MODE` | ✓ | ✓ | | Empty. `1` only for the public live demo (see above). |
| `DEMO_SANDBOX_HOURS` | ✓ | ✓ | | How long live-demo sandboxes last (default 24) |

## Security notes for production

- Keep `ALLOW_PRIVATE_TARGETS=false`. Also give the worker a network that cannot reach your own internal services (a separate VPC or project, or an egress firewall). The in-process guard is the first line, not the only one.
- Run the worker from a static egress IP and list it in `WORKER_PUBLIC_IPS`, so site owners can allowlist it.
- The `/dev/mailbox` pages only work outside production and only when `RESEND_API_KEY` is empty. Do not run a public staging deploy without a Resend key.
- Rate limits use the database, so they hold across several web instances.
- Back up Postgres daily; media can be regenerated by re-running tests.
