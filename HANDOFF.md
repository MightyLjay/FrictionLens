# Handoff: resume here

Last updated **2026-12-10**, after the fourth build session (phase 10: hardening, tests and deployment docs). Read this first when you pick the project up again.

| File | What it holds |
| --- | --- |
| [docs/SPEC.md](docs/SPEC.md) | The full build spec. §13 lists the phases, §14 is the definition of done. |
| [PROGRESS.md](PROGRESS.md) | What is built, phase by phase, and what was actually verified. |
| [ASSUMPTIONS.md](ASSUMPTIONS.md) | Every decision made without asking. Keep adding to it. |
| [DEPLOY.md](DEPLOY.md) | Production setup, accounts and keys, and every env var. |

## Status

- All phases (0–10) and the live demo mode are built. The work was merged into `main` on 2026-12-10; the Hugging Face Space builds `main`.
- `pnpm typecheck`, `pnpm lint` and `pnpm test` pass. `pnpm test:e2e` passes (Playwright, sign-up to PDF). CI runs all of them on every push, and builds and boots the Docker images.
- What is left needs real accounts and keys, or Docker. See "Definition of done (spec §14)" below.
- **Recorded demo (live):** <https://mightyljay.github.io/FrictionLens/> serves a saved copy of one real test (all 18 replays and the report) from the `gh-pages` branch; the portfolio links to it. To record a new one, see DEPLOY.md → "Recorded demo".
- **Live demo mode:** `DEMO_MODE` and `deploy/huggingface/` run a one-click sandbox in one container (DEPLOY.md → "Live demo"). Hugging Face now charges for Docker Spaces, so it isn't hosted. CI builds the image, boots it and waits until its worker records the sample report.

## Definition of done (spec §14)

| Item | State |
| --- | --- |
| A new user can sign up, verify a site, run tests, watch a replay, review findings and download a PDF | **Done.** Covered by `e2e/journey.spec.ts` with the replay model. |
| Built-in personas detect at least 6 of the 8 demo shop flaws | **Done with the replay model** (the agent integration test sees all 8). **Needs keys** for the real model: `pnpm seed:demo --real`, then `pnpm flaws:check`. |
| Billing works end to end in Stripe test mode; plan limits are enforced | Plan limits: **done** (unit and DB tests, including Stripe webhook handling with signed test events). Real checkout: **needs keys** (Stripe test keys and the Stripe CLI). |
| Unverified sites cannot be tested through the UI or the API | **Done.** Tested in `packages/db` (start batch), the worker (a run whose site lost verification is refused) and the API. |
| All tests pass; typecheck and lint are clean; no TODOs in production code | **Done.** |
| The dashboard passes axe-core with no serious or critical violations | **Done** for the pages the e2e test visits: the four onboarding steps, dashboard, replay, findings, finding detail and report. |
| README runs it locally in 10 commands or fewer; DEPLOY.md covers production | **Done.** |
| ASSUMPTIONS.md lists every decision | **Done.** |
| Worker Dockerfile on Playwright's base image | **Done.** CI builds it on every push (`.github/workflows/ci.yml`). |
| Sentry | **Needs keys:** wired up, but only active when the DSN env vars are set. Not tested against a real Sentry project. |
| Email | **Needs keys:** works through the dev mailbox. Real delivery needs a Resend key and a verified domain. |

## Next steps, in order

1. **Real AI run.** Sign in with `ant auth login` or set `ANTHROPIC_API_KEY`. Run `pnpm seed:demo --real`, then `pnpm flaws:check`. Goal: at least 6 of 8 flaws found, and the keyboard-only persona failing checkout. Note the real cost per run on `/admin`.
2. **Stripe test mode.** Put test keys in `.env`, run `pnpm db:seed` to create the prices, forward webhooks with `stripe listen --forward-to localhost:3000/api/stripe/webhook`, upgrade in `/app/settings/billing`, and check that the run limit changes.
3. **Build the worker image** with Docker and run it against a local stack.
4. **Deploy** following [DEPLOY.md](DEPLOY.md). For the portfolio, the live demo on a Hugging Face Space is the quickest way (DEPLOY.md → "Live demo"); then add its `*.hf.space` address to the portfolio's FrictionLens entry as "Live demo".
5. **Optional:** to get readable browser stack traces in Sentry, set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` where the web app is built (DEPLOY.md, Sentry). Note that the allowlist header can follow cross-origin redirects (see the known limitations in ASSUMPTIONS.md).

## Tests

- `pnpm test` runs Vitest in every package: unit tests (`packages/shared`), database services, billing and tenant isolation (`packages/db`), retention, webhooks and run refusal (`apps/worker`), the REST API's tenant isolation (`apps/web`), demo shop and email templates, and the agent integration, egress proxy and prompt tests (`packages/agent`).
- `pnpm test:e2e` runs `e2e/journey.spec.ts`: it starts its own web app (:3100), demo shop (:3102) and worker (:3103) with `LLM_PROVIDER=replay`.
- Both need Postgres and use a separate `<name>_test` database (or `TEST_DATABASE_URL`). Without Postgres the database suites are skipped with a warning.
- Both can run while `pnpm dev` is running: test servers use their own ports and build folders (`NEXT_DIST_DIR`).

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

## The third session (full QA pass)

That session (a Linux cloud container) tested every page and action in a browser, fixed what it found, and finished phase 9.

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

> Continue with FrictionLens in this repo. Read HANDOFF.md first, then PROGRESS.md and ASSUMPTIONS.md. Work through "Next steps, in order" in HANDOFF.md. Follow the spec's working rules in §1: don't ask questions, log every decision in ASSUMPTIONS.md, add a PROGRESS.md entry when something is done, and keep HANDOFF.md current.
