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

Source maps are not uploaded (no `withSentryConfig`), so browser stack traces show minified code. Add the Sentry build plugin with `SENTRY_AUTH_TOKEN` if you want readable ones.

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

## Security notes for production

- Keep `ALLOW_PRIVATE_TARGETS=false`. Also give the worker a network that cannot reach your own internal services (a separate VPC or project, or an egress firewall). The in-process guard is the first line, not the only one.
- Run the worker from a static egress IP and list it in `WORKER_PUBLIC_IPS`, so site owners can allowlist it.
- The `/dev/mailbox` pages only work outside production and only when `RESEND_API_KEY` is empty. Do not run a public staging deploy without a Resend key.
- Rate limits use the database, so they hold across several web instances.
- Back up Postgres daily; media can be regenerated by re-running tests.
