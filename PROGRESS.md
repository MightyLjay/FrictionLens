# Progress

One entry per build phase from [docs/SPEC.md](docs/SPEC.md) §13. **Verified** lists only what was actually run; anything not listed there has not been checked yet.

| Phase | Status |
| --- | --- |
| 0. Foundation | Done |
| 1. Auth and sites | Done |
| 2. Agent engine | Done, checked with the scripted replay model only |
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

## Phase 9: Marketing and onboarding (done)

- **Done:**
  - Marketing layout (header, footer, mobile menu) and the `/docs/api` page.
  - `/sample-report`.
  - Shared plan copy in `apps/web/src/lib/plans.ts`, used by billing settings and later by `/` and `/pricing`.
  - Fade and progress animations in `globals.css`. They switch off for people who prefer reduced motion.
  - **Onboarding wizard `/onboarding`** (`apps/web/src/app/onboarding/`). Four steps: add the site (or "Use the demo shop" in one click) → verify ownership → pick journeys and personas → watch the runs live, then "Go to dashboard". It creates the organization for a new account, resumes from the URL, and guards each step. New accounts no longer land on a 404.
  - **Landing page `/`.** It has a headline, an animated replay of a real demo-shop run, how it works in three steps, cards for the six built-in personas, the sample report, a pricing teaser, an FAQ and a call to action. The replay (`lib/marketing.ts`, `components/marketing/hero-replay.tsx`) picks the demo organization's most confusing finished run, preferring a desktop persona, and shows up to 8 frames that always include the most confusing moment. It advances every 4 s, pauses on hover or focus, and starts paused for people who prefer reduced motion. Without demo data it shows how to create it.
  - **Pricing page `/pricing`.** A monthly/annual switch (`?interval=year`), four plan cards, a comparison table and a short FAQ, all from `PLAN_LIMITS`. Buttons go to `/signup` when signed out and to billing settings when signed in. Without Stripe keys it says paid plans cannot be bought yet.
  - **Error pages.** `not-found.tsx`, `error.tsx` and `global-error.tsx` at the root, plus `not-found.tsx` and `error.tsx` inside `/app`, which keep the sidebar. Server errors show their digest as a reference.
- **Verified (2026-12-09, onboarding):**
  - Web typecheck and web lint (`eslint src --max-warnings=0`) are clean.
  - In a real browser against the local app, with the worker on `LLM_PROVIDER=replay`: a brand-new email signed up, landed on `/onboarding`, used the demo shop, verified it, and started 8 runs. The first runs were live 10 seconds after following the sign-up link; all 8 finished after 2 min 14 s, and "Go to dashboard" opened the site overview.
  - axe-core found no serious or critical violations on any of the four steps. Step 1 does not scroll sideways at 375 px.
  - A second new account: `/app` and later steps redirect to step 1 until a site exists; an invalid URL shows a field error; a typed URL goes on to step 2; step 4 before verifying goes back to step 2; returning to `/onboarding` offers "Continue" and shows the Free plan's 1-site limit.
- **Verified (2026-12-09, landing, pricing and error pages, and a full QA pass):**
  - `pnpm typecheck` and `pnpm lint` pass for every package. `pnpm test` fails because no tests exist yet (phase 10).
  - Landing page → "Test your site free" → sign-up link → `/onboarding` → demo shop → step 2, in a browser. Together with the onboarding check above, this covers the phase 9 acceptance path.
  - `/`, `/pricing` (both intervals), a 404, a thrown server error, and a 404 and an error inside `/app`: no axe serious or critical violations in light, dark or iPhone 13 emulation, no sideways scrolling at 390 px, and no React warnings.
  - Every dashboard feature was exercised in a browser, and the REST API was exercised with a real key, including tenant isolation. The list is under "The third session (full QA pass)" in [HANDOFF.md](HANDOFF.md). Bugs found were fixed: contrast, narrow-screen overflow, accessible names and the theme-script warning.

## Phase 10: Hardening, tests and deployment (done)

- **Done:**
  - **Sentry** for web (server, edge, browser and error pages) and worker, active only when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are set.
  - **Rate limits** on magic-link emails (per address and per IP), invitations, invitation acceptance, webhook and Slack test sends, adding sites and ownership checks.
  - **Retention** deletes media and step data in batches until none is left; a test confirms files leave storage after 30 days on Free and 90 on Growth.
  - **Security review against §7.** Fixes:
    - an egress proxy that stops SSRF through redirects and DNS rebinding;
    - full IPv6 private-range checks;
    - wildcard DNS proofs must cover the site;
    - verification redirects stay on the same site;
    - runs re-check verification before starting;
    - magic links only for `APP_URL`;
    - page text fenced as data in the prompt;
    - no typing into payment iframes.
    Remaining known limitations are in ASSUMPTIONS.md and DEPLOY.md.
  - **Agent fix:** the engine now waits for client-side navigations to settle, so it no longer reads a stale page after clicking (it looped on "Add to cart"). axe runs in legacy mode so it no longer fails silently.
  - **Tests (§14):** 124 Vitest tests in 7 packages:
    - unit: scoring, plans, criteria, schemas, fingerprints, webhook signing, crypto, URL safety, demo flaws, logo detection, billing periods;
    - database services: batch limits, dedupe and regressions, Stripe sync and webhook signatures;
    - tenant isolation in services and the REST API;
    - worker retention, webhooks and run refusal;
    - the agent against the demo shop with the replay model, the egress proxy, and prompt fencing.
  - **Playwright e2e** (`pnpm test:e2e`): sign-up → onboarding → verify the demo shop → 2 runs with the replay model → replay → resolve a finding → PDF, with axe on 9 pages. A second account then gets 404 on the first account's run, finding, report and site.
  - **README.md** (local setup in 7 commands, plus tests), **DEPLOY.md** (hosts, accounts, steps, every env var), and **`apps/worker/Dockerfile`** on `mcr.microsoft.com/playwright:v1.65.2-noble`.
- **Verified (2026-12-10):**
  - `pnpm typecheck` and `pnpm lint` are clean. These now also cover `e2e/` and `test-support/`.
  - `pnpm test`: 124 passed. The database suites ran against a separate test Postgres with `FL_REQUIRE_DB=1`.
  - `pnpm test:e2e`: 2 passed in 2.6 minutes.
  - The agent integration test sees all 8 planted flaws across its five persona runs.
- **Not verified:**
  - The Docker image: no Docker on the build machine.
  - Sentry, Resend, Stripe checkout and real-model runs: no keys.
  - All listed in HANDOFF.md.

## Live demo for the portfolio (2026-12-10)

- **Done:**
  - `DEMO_MODE`: "Try the live demo" signs a visitor in to a throwaway account (no email), onboarding offers only the demo shop, and the server refuses any other site.
  - A banner on every page says it's a demo. "Upgrade" prompts become sandbox wording. Visitors show as "Demo visitor".
  - A worker job deletes sandboxes after 24 hours with their media; sandbox starts are limited per network and overall.
  - `deploy/huggingface/`: a Dockerfile (Playwright image plus PostgreSQL, cloned from GitHub) and a start script that runs everything on port 7860 and records the sample report.
  - In demo mode the app may be framed by huggingface.co; inside that frame the demo button opens a new tab.
  - Ownership checks skip the DNS lookup for IP-address sites; it only waited ~20 seconds for a timeout.
  - **Agent fix:** with private addresses blocked, the browser also blocked the trusted demo shop's own CSS and scripts (only its page loads were let through), so screenshots were unstyled. Local runs hid this because `.env` allows private targets. A test now checks the page's styles and scripts load.
  - Docs: DEPLOY.md "Live demo", README, ASSUMPTIONS.md.
- **Verified:** production builds of the web app and demo shop with `DEMO_MODE=1`, Postgres queue, local storage and the replay model, on a throwaway database. A visitor went from the landing page through sign-in, demo shop, ownership check and 8 runs to the dashboard; the sample report built in under 3 minutes. New tests: sandbox creation, the demo-shop-only rule, cleanup, the verification checks, and the agent loading the demo shop at 127.0.0.1. `pnpm typecheck`, `pnpm lint` and `pnpm test` (132 tests, `FL_REQUIRE_DB=1`) pass.
- **Not verified:** the Docker image and the Space itself (no Docker here).

## Recorded demo on GitHub Pages (2026-12-10)

- **Why:** Hugging Face now charges for Docker Spaces, and no free host gives the full app the ~2 GB its test browser needs. A static copy of one real test is free and never sleeps.
- **Done:**
  - `/showcase`: an intro, a grid of all 18 runs (6 personas × 3 journeys) with a replay player opening on the most confusing run, and the full report.
  - `scripts/export-showcase.mjs` saves it as static files. `NEXT_BASE_PATH` builds the app under the GitHub Pages path.
  - DEPLOY.md, "Recorded demo".
  - Wording fix: the replay model is a scripted stand-in written for the demo shop, not recorded AI output. The banner and docs now say so.
- **Verified:** a fresh recording (15 of 18 runs completed; Alex, the keyboard-only persona, gives up on all three) exported to 11 MB. Served under `/FrictionLens/` like GitHub Pages: the page hydrates, the run grid switches replays, all 140 screenshots load, no console errors or failed requests, axe finds nothing in light or dark, and nothing scrolls sideways at phone width.

## CI and a verification fix (2026-12-10)

- **CI:** `.github/workflows/ci.yml` runs typecheck, lint and every Vitest suite against a real Postgres, the Playwright journey, and on pushes builds both Docker images and boots the live demo until its worker records the sample report. Failures post their output as annotations.
- **What CI found and what changed:**
  - Playwright's image has no corepack: both images install pnpm with npm. The worker image also copies every workspace manifest so the frozen lockfile matches.
  - The e2e setup now seeds the built-in personas; a fresh database had none.
  - On a slow machine, Priya (slow 3G) read the page while her sign-up was still going through. `settle()` now waits up to 15 s for page loads, form submissions and the page fetch that follows them (Next.js RSC requests, or same-host fetches right after).
- **Security:** a verified wildcard needed only a meta tag or file on the site's own address, so `*.github.io` could be claimed from one GitHub Pages site. Wildcards now need the DNS record on their parent domain, and public suffixes are refused as wildcards or allowed domains (`tldts`). See ASSUMPTIONS.md, "Wildcards and public suffixes".
- **Verified:** CI run 48484347202 passed all three jobs: checks and tests, e2e, and the Docker images with the demo booting.

## Recorded demo upkeep, report headings and Sentry source maps (2026-12-10)

- **Recorded demo re-records itself:** `.github/workflows/showcase.yml` runs on app changes on `main` (or by hand): it records a test with the scripted AI, builds the app under the Pages path, exports `/showcase` and force-pushes it to `gh-pages`.
- **Report headings:** `ReportView` takes a `headingOffset`. The recorded demo nests the report under its own "The report" heading (offset 2), so the page has one h1 and no skipped levels; the standalone report is unchanged.
- **Sentry source maps:** with `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` at build time, `next.config.ts` wraps the config in `withSentryConfig` (from `@sentry/nextjs/config`): source maps are uploaded after the build and the browser ones deleted. Without a token nothing changes. Checked locally with a dummy token and an unreachable `SENTRY_URL`: the upload was attempted, failed as expected, and the build still passed. `instrumentation-client.ts` now exports `onRouterTransitionStart` for navigation traces.

