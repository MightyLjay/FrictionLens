# Progress

One entry per build phase from [docs/SPEC.md](docs/SPEC.md) §13. **Verified** lists only what was actually run; anything not listed there has not been checked yet.

| Phase | Status |
| --- | --- |
| 0. Foundation | Done |
| 1. Auth and sites | Done |
| 2. Agent engine | Done, checked with recorded AI responses only |
| 3. Demo shop | Done, real-model acceptance not run |
| 4. Queue and runs UI | Done |
| 5. Findings | Done |
| 6. Reports | Done |
| 7. Automation | Done, end-to-end acceptance not run |
| 8. Billing | Done, not tried against Stripe |
| 9. Marketing and onboarding | **In progress** |
| 10. Hardening | Not started |

Next steps, in order: [HANDOFF.md](HANDOFF.md).

---

## Phase 0: Foundation

- pnpm 10 workspace with Turborepo.
  - Apps: `apps/web` (Next.js 16, App Router), `apps/worker` (Node, runs the browser agent), `apps/demo-shop` (Next.js 16).
  - Packages: `packages/shared` (types, Zod schemas, plans, scoring; server-only helpers in `shared/server`), `packages/db` (Prisma 7 with the pg adapter, plus services), `packages/agent` (Playwright engine), `packages/emails`.
- Prisma schema and first migration `20261208092426_init`.
- ESLint, Prettier, `.editorconfig`.
- `.env.example` with one comment per variable. Every app reads the root `.env`.
- Two ways to run the local services:
  - `docker-compose.yml` for Postgres, Redis and MinIO.
  - `pnpm services` runs Postgres without Docker (embedded-postgres binaries).
  - `pnpm bootstrap [--no-docker]` writes `.env` with fresh secrets.
- Queue and storage each have two backends:
  - Queue: `QUEUE_BACKEND=redis|postgres`.
  - Storage: `STORAGE_DRIVER=s3|local`.
- `README.md` is a skeleton, added at the handoff. The final README is phase 10 work.
- Test scripts call Vitest, but no test files exist yet. They are also phase 10 work.

## Phase 1: Auth and sites

- Auth.js v5.
  - Magic link email. Without `RESEND_API_KEY`, emails go to `.local/mailbox` and the `/dev/mailbox` page.
  - Google sign-in, hidden unless `AUTH_GOOGLE_*` is set.
- Organizations, memberships and roles (OWNER, ADMIN, MEMBER).
  - Every query is tenant-scoped (`scoped()`, `requireRole()` in `@fl/db`).
  - Audit log.
- Site CRUD and ownership verification by DNS TXT record, meta tag or `/.well-known/frictionlens.txt`. Wildcard patterns are verified by DNS TXT on the parent domain.
- Unverified sites cannot be queued from the UI or the API.

## Phase 2: Agent engine (`packages/agent`)

- Persona browser context: device, network throttling, CPU slowdown, zoom, locale and timezone, input mode.
- Element labelling, the step loop (`engine.ts`), the action executor and the `take_action` tool.
- LLM adapter: the Anthropic SDK, plus a replay provider that plays back recorded responses (tests and the demo seed only).
- Automatic checks (axe-core, console errors, failed requests, performance) and stop conditions.
- Cost cap (`MAX_RUN_COST_USD`) and time cap (`MAX_RUN_MINUTES`).
- Uploads screenshots, video and traces to storage.
- CLI: `pnpm agent:run`.
- **Verified:** runs against the demo shop with `LLM_PROVIDER=replay` (the demo seed made 19 runs with 160 screenshots).
- **Not verified:** runs with a real Anthropic key. No key was available in the build environment.

## Phase 3: Demo shop (`apps/demo-shop`, "Pinecrest")

- Catalog, product, search, cart, checkout, account, returns, shipping, terms and contact pages.
- The 8 planted flaws from spec §12, switchable with `DEMO_FLAWS` and `FLAW_*`.
- The shop publishes a public verification token, so any organization can verify and test it.
- `pnpm flaws:check` scores a batch against the flaws: at least 6 of 8 detected, and the keyboard-only persona must fail checkout because of flaw 7.
- **Not verified:** the acceptance run with the real model (needs an API key).

## Phase 4: Queue and runs UI

- Test batches.
  - Plan limits are checked when a batch is created; going over returns HTTP 402 with the plan to upgrade to.
  - At most 3 runs at once per site.
- Worker job processing, run history with filters, the results matrix on the site overview.
- Live replay viewer. It polls `/api/runs/[runId]` every 2 seconds while a run is in progress.

## Phase 5: Findings

- Fingerprint deduplication, with merging and classification by `FAST_MODEL`.
- Findings board with filters, finding detail page, statuses.
- Regression detection: a resolved finding that comes back is marked regressed.
- CSV export.

## Phase 6: Reports

- Scoring: health score, journey success rate, friction score, and a revenue-at-risk estimate that is labelled as an estimate and shows its formula.
- AI executive summary (`REPORT_MODEL`), report page, share links (`/r/[token]`).
- PDF rendered by the worker, downloadable from the dashboard and the share page. Free reports carry a watermark.
- `/sample-report` redirects to the newest report of the demo organization (made by `pnpm seed:demo`).

## Phase 7: Automation

- Schedules (weekly, daily or on deploy, depending on the plan). Email alerts. Slack alerts (encrypted incoming-webhook URL, minimum severity, test message).
- API keys: hashed, shown once, revocable, at most 20 per organization.
- REST API v1:
  - Endpoints: start a batch, read a batch, list findings (cursor pagination), update a finding's status.
  - Rate limit: 60 requests per minute per key, with `X-RateLimit-*` headers.
  - OpenAPI 3.1 at `/api/v1/openapi.json`; docs page at `/docs/api`.
- Webhooks:
  - HMAC-signed (`X-FrictionLens-Signature: t=…,v1=…`), with test delivery, secret rotation, 4 attempts and a delivery log.
  - At most 10 per organization.
- GitHub Action in `.github/actions/frictionlens`. It starts a batch, waits for it, writes a job summary, and fails the build on new or regressed findings at or above `fail-on`.
- Settings area: organization, members and invitations (7-day links, seat limits), API keys, webhooks, Slack, saved test logins (encrypted), allowlist (header token, user agent, worker IPs), retention, audit log, and white-label branding (Agency plan).
- **Verified:** typecheck clean for `db`, `shared`, `web` and `worker`. `run.mjs` passes `node --check`.
- **Not verified:** the acceptance check, an API-started batch that completes and sends a signed webhook.

## Phase 8: Billing

- Stripe Checkout (monthly and annual), the Customer Portal, and a webhook at `/api/stripe/webhook`.
  - Subscriptions are synced to the organization's plan.
  - Usage resets each billing period.
  - A downgrade switches off schedules the new plan does not include.
  - A failed payment marks the organization past due and emails its owners and admins.
- Billing settings: plan cards, a usage meter, and a "Billing not configured" state when `STRIPE_SECRET_KEY` is empty.
- `/admin`: internal page with cost per run, margin by plan and worker health. Only `ADMIN_EMAILS` can open it.
- **Not verified:** a real test-mode checkout. No Stripe keys were available.

## Phase 9: Marketing and onboarding (in progress)

- **Done:**
  - Marketing layout (header, footer, mobile menu) and the `/docs/api` page.
  - `/sample-report`.
  - Shared plan copy in `apps/web/src/lib/plans.ts`, used by billing settings and later by `/` and `/pricing`.
  - Fade and progress animations in `globals.css`. They switch off for people who prefer reduced motion.
  - **Onboarding wizard `/onboarding`** (`apps/web/src/app/onboarding/`). Four steps: add the site (or "Use the demo shop" in one click) → verify ownership → pick journeys and personas → watch the runs live, then "Go to dashboard". It creates the organization for a new account, resumes from the URL, and guards each step. New accounts no longer land on a 404.
- **Not done:**
  - Landing page `/` (it returns 404 for now).
  - Pricing page `/pricing`.
- **Verified (2026-12-09, onboarding):**
  - Web typecheck and web lint (`eslint src --max-warnings=0`) are clean.
  - In a real browser against the local app, with the worker on `LLM_PROVIDER=replay`: a brand-new email signed up, landed on `/onboarding`, used the demo shop, verified it, and started 8 runs. The first runs were live 10 seconds after following the sign-up link; all 8 finished after 2 min 14 s, and "Go to dashboard" opened the site overview.
  - axe-core found no serious or critical violations on any of the four steps. Step 1 does not scroll sideways at 375 px.
  - A second new account: `/app` and later steps redirect to step 1 until a site exists; an invalid URL shows a field error; a typed URL goes on to step 2; step 4 before verifying goes back to step 2; returning to `/onboarding` offers "Continue" and shows the Free plan's 1-site limit.
  - Not verified: the landing-page-to-first-run path of the phase 9 acceptance, because the landing page does not exist yet.
- The plan for the remaining items is in [HANDOFF.md](HANDOFF.md).

## Phase 10: Hardening (not started)

Rate limits on auth and forms, retention jobs check, error pages, Sentry, security review, accessibility pass, seed data, README, DEPLOY.md, worker Dockerfile, and all tests from spec §14. The list is in [HANDOFF.md](HANDOFF.md).
