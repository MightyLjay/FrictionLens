# Handoff: resume here

Last updated **2026-12-09**, after the second build session (onboarding wizard). Read this first when you pick the project up again.

| File | What it holds |
| --- | --- |
| [docs/SPEC.md](docs/SPEC.md) | The full build spec. §13 lists the phases, §14 is the definition of done. |
| [PROGRESS.md](PROGRESS.md) | What is built, phase by phase, and what was actually verified. |
| [ASSUMPTIONS.md](ASSUMPTIONS.md) | Every decision made without asking. Keep adding to it. |

## Status

- Phases 0–8 are built.
- Phase 9 (marketing and onboarding) is built: the onboarding wizard, the landing page `/`, the pricing page `/pricing` and the error pages.
- Phase 10 (hardening, tests, README, DEPLOY.md) has not started.
- `pnpm typecheck` and `pnpm lint` pass for every package.
- There are no automated tests yet.
- Nothing has run against a real Anthropic key or Stripe test keys.

## Next steps, in order

### 1. Sentry

- **Web:** `@sentry/nextjs` is already a dependency of `apps/web`. Add the instrumentation files and start Sentry only when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are set.
- **Worker:** add `@sentry/node` the same way.
- Check the Next.js docs for the current instrumentation file names.

### 2. Phase 10: hardening

- **Rate limits** on public forms: magic-link requests, sign-up and invitations. The API already uses a `rateLimit()` helper.
- **Retention.** Confirm `apps/worker/src/maintenance.ts` deletes media after 90 days (30 on Free).
- **Security review** against spec §7: ownership checks, staying on the verified domain, no real payments, prompt-injection boundaries, tenant scoping.
- **Accessibility pass:** axe-core on every dashboard page, and every page at 375 px wide.
- **Tests** (spec §14). None exist yet:
  - Vitest unit tests: scoring, plan limits, fingerprinting and deduplication, success-criteria matching, Zod schemas, webhook signing, the demo flaw matcher, logo type detection, billing period logic.
  - An agent integration test against the demo shop with `LLM_PROVIDER=replay`.
  - Tenant isolation through pages and the API.
  - Playwright end-to-end: sign-up → onboarding → verify the demo shop → batch with the mocked LLM → replay → resolve a finding → PDF, with axe checks. The root `test:e2e` script already points at `e2e/playwright.config.ts`; create it.
- **README.md** that gets the app running locally in 10 commands or fewer (the commands below are a good start).
- **DEPLOY.md** with production steps and every env var.
- **Worker `Dockerfile`** on Playwright's official base image.
- **Health endpoints** already exist: `/api/health` on the web app and `/health` on the worker (port 3003).
- **Finish** with `pnpm typecheck`, `pnpm lint` and `pnpm test`, then go through the §14 checklist.

### 3. Acceptance runs that need keys

These could not be run in the build session:

- **AI (phases 2, 3 and 7).** Sign in with `ant auth login` or set `ANTHROPIC_API_KEY`. Run `pnpm seed:demo --real` and then `pnpm flaws:check`. The goal is at least 6 of 8 flaws found, and the keyboard-only persona failing checkout.
- **Stripe (phase 8).** Put test keys in `.env` and run `pnpm db:seed` to create the prices. Forward webhooks with the Stripe CLI to `localhost:3000/api/stripe/webhook`, upgrade in `/app/settings/billing`, and check that the run limit changes.
- **API and webhooks (phase 7).** Mostly checked locally in the third session (see "Where the last session stopped"). Still to check: that a signed `batch.completed` webhook arrives when an API-started batch finishes.

## Running it locally

You need:

- Node 22.12 or newer (24 recommended).
- pnpm 10.34.9: run `corepack enable` and the `packageManager` field picks the right version.
- Either Docker, or the no-Docker path below.

Without Docker (what the build session used, on Windows 11 with 4 GB of RAM):

```powershell
pnpm install
pnpm bootstrap --no-docker   # writes .env with fresh secrets; queues in Postgres, files on disk
pnpm services                # keep running in its own terminal: local Postgres
pnpm db:migrate
pnpm db:seed                 # built-in personas and journeys (and Stripe prices when keys are set)
pnpm browsers:install        # Chromium for the worker
pnpm dev                     # web on :3000, demo shop on :3002, worker health on :3003
pnpm seed:demo               # optional: the sample organization and sample report
```

With Docker, run `pnpm bootstrap` and `docker compose up -d` instead of the bootstrap and `pnpm services` lines above.

AI runs need credentials: `ant auth login` (or set `ANTHROPIC_API_KEY` in `.env`). Without them, the app works and runs show "AI not configured".

### Left on the build machine, outside the repo

These are safe to delete when you are done on that machine:

- Playwright browsers: `%LOCALAPPDATA%\ms-playwright` (about 400 MB).
- The copied Postgres binaries: `%TEMP%\fl-pgsql-18.7.0-beta.19` (about 107 MB). `pnpm services` recreates them.
- The local database, media and dev mailbox are in `.local/` inside the project. Git ignores that folder.

## Where the last session stopped

The third session (a Linux cloud container) tested every page and action in a browser, fixed what it found, and finished phase 9.

- **Built:**
  - Landing page: `apps/web/src/app/(marketing)/page.tsx`, with `lib/marketing.ts` (`loadHeroReplay()`) and `components/marketing/hero-replay.tsx`.
  - Pricing page: `apps/web/src/app/(marketing)/pricing/page.tsx`.
  - Error pages: `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx`, plus `app/app/not-found.tsx` and `app/app/error.tsx`, which keep the dashboard sidebar.
- **Fixed:**
  - Light-theme colors for destructive, high and medium severity, and success text now pass contrast.
  - Pages no longer overflow at 375–390 px. Grid children get `min-width: 0`, and scroll containers are positioned so screen-reader-only text cannot widen the page.
  - Results matrix, findings board, persona badges and scrollable code blocks now pass axe (accessible names include the visible text, list items are in lists, and scroll areas are focusable).
  - The root layout's theme script now uses `components/inline-script.tsx` (the Next.js pattern), so React no longer warns about a `<script>` tag when an error page or 404 renders.
  - Two lint errors in `packages/shared` and `packages/db`.
- **Tested in a browser and found working:**
  - Sign-up and onboarding.
  - Runs, live view, replay and retry.
  - Findings: board, bulk actions, filters and CSV export.
  - Reports: PDF and share link.
  - Journeys, personas and schedules: create, edit, archive, pause and delete.
  - Site settings.
  - Organization settings: rename and branding logo.
  - Invitations: email, then accept as a new user.
  - Member role limits, role change and removal.
  - API keys: create and revoke.
  - Webhooks: create, signed test delivery and secret rotation.
  - Test credentials (stored encrypted), allowlist token regeneration, admin page and sign-out.
- **REST API checked with a real key:**
  - 401 without a key, or with a bad or revoked key.
  - Findings list with filters and rate-limit headers.
  - PATCH a finding.
  - Start a batch and read it back.
  - 400 with field errors for bad input or bad JSON.
  - 404 for other organizations' sites, findings and batches.
- **Running it in a Linux cloud container:**
  - `pnpm services` refuses to run as root, because PostgreSQL does. Use a system PostgreSQL run as the `postgres` user instead, with the same user, password and database as `DATABASE_URL`.
  - If `pnpm browsers:install` cannot download Chromium, point `PLAYWRIGHT_BROWSERS_PATH` at a folder that links the expected revision names to an installed Chromium.
  - To watch runs without an API key, start the worker with `LLM_PROVIDER=replay`. It only knows the demo shop.
- **`apps/web/AGENTS.md` and `apps/demo-shop/AGENTS.md`** were generated by `next dev` (Next.js 16.5 writes them for coding agents). They are committed on purpose.

## Repository

The code is on GitHub at https://github.com/MightyLjay/FrictionLens. The repo is public, and the branch is `main`. On any computer, clone it and then follow "Running it locally" above:

```powershell
git clone https://github.com/MightyLjay/FrictionLens.git
```

- **Not in the repo:** `.env`, `.local/` and `node_modules/`. `pnpm install` and `pnpm bootstrap` recreate them.
- **Author email:** commits use the GitHub noreply address `99777011+MightyLjay@users.noreply.github.com`, so no personal email is in the history. Set it again in a fresh clone:

  ```powershell
  git config user.email "99777011+MightyLjay@users.noreply.github.com"
  ```

- **Git on the build computer:** it has no Git installed. The build session used a portable Git kept in its temporary tools folder, which goes away with that session. Install Git for Windows from git-scm.com first; the per-user install needs no admin rights.

## Also in this repo: the portfolio site

`portfolio/` is a separate project, not part of FrictionLens: a one-page portfolio and résumé site, still a template full of placeholders. It is stored here so it can be reached from any computer. It has its own [README](portfolio/README.md) and [HANDOFF](portfolio/HANDOFF.md), with its own prompt to paste.

## Prompt to paste next time

> Continue building FrictionLens in this repo. Read HANDOFF.md first, then PROGRESS.md, ASSUMPTIONS.md and docs/SPEC.md. Start at "Next steps, in order", step 1 (Sentry), and work down the list. Follow the spec's working rules in §1: don't ask questions, log every decision in ASSUMPTIONS.md, add a PROGRESS.md entry when a phase is done, and run typecheck, lint and tests after each phase. Update HANDOFF.md before you stop.
