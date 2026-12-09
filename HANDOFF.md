# Handoff: resume here

Last updated **2026-12-09**, at the end of the first build session. Read this first when you pick the project up again.

| File | What it holds |
| --- | --- |
| [docs/SPEC.md](docs/SPEC.md) | The full build spec. §13 lists the phases, §14 is the definition of done. |
| [PROGRESS.md](PROGRESS.md) | What is built, phase by phase, and what was actually verified. |
| [ASSUMPTIONS.md](ASSUMPTIONS.md) | Every decision made without asking. Keep adding to it. |

## Status

- Phases 0–8 are built.
- Phase 9 (marketing and onboarding) has started. Phase 10 (hardening, tests, README, DEPLOY.md) has not.
- The code typechecks (`db`, `shared`, `web`, `worker`).
- There are no automated tests yet.
- Nothing has run against a real Anthropic key or Stripe test keys.

## Next steps, in order

### 1. Onboarding wizard at `/onboarding` (fixes a 404 for every new account)

Three places already send users to `/onboarding`, which does not exist yet, so every new account currently hits a 404:

- Sign-up: `apps/web/src/app/(auth)/auth-card.tsx`
- `requireTenant()`: `apps/web/src/lib/session.ts`
- The empty dashboard: `apps/web/src/app/app/page.tsx`

What the spec asks for (§8 and §6):

- A 4-step wizard: add the site URL → verify ownership (copy-paste instructions for all 3 methods and a "Check now" button) → choose journeys and personas → run the first test and watch it live.
- Default personas: Jordan, Margaret, Priya and Sam.
- Default journeys: "Sign up" and "Reach checkout" for e-commerce sites; "Sign up" and "Log in" for SaaS sites.

Plan:

- **Page.** Create `apps/web/src/app/onboarding/page.tsx` with `?step=1..4&siteId=&batchId=`.
  - Signed in only: `requireUser('/onboarding')`.
  - It does not need the `/app` shell.
- **Organization.** If the user has none yet (`getTenant()` returns null), create one with `createOrganization()` (`packages/db/src/services/organizations.ts`) and set `ORG_COOKIE`.
- **Step 1.** Reuse `NewSiteForm` (`components/site/new-site-form.tsx`, with its demo-shop shortcut via `demoShopUrl`). Its action should redirect to `?step=2&siteId=…`, not to `/app/sites/[id]/verify`.
- **Step 2.** Reuse `VerificationPanel` (`components/site/verification-panel.tsx`) with `checkVerificationAction`. Once the site is verified, go on to step 3.
- **Step 3.** Reuse `RunPicker` (`components/site/run-tests-dialog.tsx`) with hidden fields `trigger=ONBOARDING` and `next=onboarding`. `runTestsNowAction` in `app/app/sites/actions.ts` already redirects to `/onboarding?step=4&siteId=…&batchId=…`.
- **Step 4.** Show the batch's runs live (`AutoRefresh` from `components/client.tsx` plus a run list or `ResultsMatrix`). Link each run to `/app/runs/[runId]`, then offer "Go to dashboard".
- **Done when** a new visitor gets from `/` to a first live run in under 5 minutes (the phase 9 acceptance). The demo shop shortcut makes this possible without owning a site.

### 2. Landing page at `/` (currently a 404)

File: `apps/web/src/app/(marketing)/page.tsx`. The marketing layout already links to `#how-it-works`, `#personas` and `#faq`.

The spec (§8) asks for: a headline, an animated replay from the demo shop, persona cards, how it works in 3 steps, the sample report, pricing, an FAQ and a call to action.

Design worked out in the last session:

- **`apps/web/src/lib/marketing.ts` → `loadHeroReplay()`.**
  1. Find the demo organization: the membership of `DEMO_OWNER_EMAIL`.
  2. Pick its finished run with the highest `maxConfusion`. Prefer a desktop persona, because phone screenshots crop badly at hero size.
  3. Call the existing `loadReplay()` from `lib/replay.ts`. It already signs screenshot URLs, masks secrets and writes the action captions.
  4. Keep up to 8 screenshot steps, spread evenly, always including the first and the last.
  5. Return `null` if the demo seed has not run. The local database already has 19 demo runs with 160 screenshots.
- **`apps/web/src/components/marketing/hero-replay.tsx`** (client component).
  - What it shows:
    - A browser-style frame showing the page path.
    - `HighlightedScreenshot`, which outlines the element the persona clicked.
    - The persona's thought as a quote, the action caption and `ConfusionBadge`.
    - Step buttons at least 24 px tall, and a play/pause button.
  - Playback:
    - Moves to the next step every ~4 s and pauses on hover or focus.
    - Starts paused when the visitor prefers reduced motion. Read the preference with `useSyncExternalStore`, with a server snapshot of "reduced".
  - Animation: the progress bar uses the `fl-progress` keyframes and the frames fade in with `animate-fade-in`. Both are already in `globals.css`.
- **Fallback** when there is no demo data: an empty state that points to `pnpm seed:demo`, using the same wording as `/sample-report`.
- **Hero copy.** Keep it true to the built-in personas. Suggested headline: "Find where customers get stuck, before they leave." Then name three personas: a 72-year-old with low vision, a keyboard-only user, and a shopper on a budget phone over slow 3G.
- **Persona cards.** Build them from `BUILT_IN_PERSONAS` with `PersonaAvatar`, the tagline, `describeDevice`, `NETWORK_LABELS`, `INPUT_MODE_LABELS` and the traits. Mark the four Free-plan personas.
- **Pricing teaser.** Use `PLAN_LIMITS`, plus `planFeatures()` and `PLAN_BLURBS` from `lib/plans.ts`, and link to `/pricing`.
- **FAQ** in `<details>` elements. All answers are in the spec:
  - Are the personas real people?
  - Will it buy things or overload my site? It stops before payment, uses test cards only on STAGING sites, runs at most 3 at once per site and 1 page load per second, and identifies itself as `FrictionLensBot`.
  - Why do I have to verify my site?
  - What about CAPTCHAs? They are never bypassed: the run ends BLOCKED and the owner is told how to allowlist the tester.
  - What is a run? One persona trying one journey.
  - How accurate is "revenue at risk"? It is an estimate, and the formula is shown.
  - How long is data kept? 90 days (30 on Free), and saved logins are encrypted.
  - Can I run it in CI? Yes, on Growth and up: GitHub Action, API and webhooks.
- **No made-up numbers, customer logos or testimonials.**

### 3. Pricing page at `/pricing`

File: `apps/web/src/app/(marketing)/pricing/page.tsx`.

- Content:
  - A monthly/annual switch (`?interval=year`).
  - Four plan cards from `PLAN_LIMITS` and `planFeatures()`.
  - A comparison table and a short FAQ about runs.
- Buttons: signed-out visitors go to `/signup`; signed-in users go to `/app/settings/billing`, which already has the Stripe Checkout buttons.
- Without Stripe keys, say that billing is not configured, as the billing page does.

### 4. Error pages

Add:

- `apps/web/src/app/not-found.tsx`
- `error.tsx` (client component)
- `global-error.tsx`
- `app/app/error.tsx` inside the dashboard shell

Next.js 16.5 is newer than most references. Check the bundled docs in `node_modules/next/dist/docs/` first (`apps/web/AGENTS.md`, which `next dev` generates, says the same).

### 5. Sentry

- **Web:** `@sentry/nextjs` is already a dependency of `apps/web`. Add the instrumentation files and start Sentry only when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are set.
- **Worker:** add `@sentry/node` the same way.
- Check the Next.js docs for the current instrumentation file names.

### 6. Phase 10: hardening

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

### 7. Acceptance runs that need keys

These could not be run in the build session:

- **AI (phases 2, 3 and 7).** Sign in with `ant auth login` or set `ANTHROPIC_API_KEY`. Run `pnpm seed:demo --real` and then `pnpm flaws:check`. The goal is at least 6 of 8 flaws found, and the keyboard-only persona failing checkout.
- **Stripe (phase 8).** Put test keys in `.env` and run `pnpm db:seed` to create the prices. Forward webhooks with the Stripe CLI to `localhost:3000/api/stripe/webhook`, upgrade in `/app/settings/billing`, and check that the run limit changes.
- **API and webhooks (phase 7).** Create an API key and a webhook to an endpoint you control. Then `POST /api/v1/sites/{siteId}/batches` and check that a signed webhook arrives when the batch finishes.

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

- **Files touched last:**
  - `apps/web/src/lib/plans.ts` (new: shared plan copy).
  - `apps/web/src/app/app/settings/billing/page.tsx` (now uses it).
  - `apps/web/src/app/globals.css` (animations and reduced motion).
  - These docs.
- **Checks:** the web typecheck was clean after those changes. The lint result is in [PROGRESS.md](PROGRESS.md) under phase 9.
- **`apps/web/AGENTS.md`** was generated by `next dev` (Next.js 16.5 writes it for coding agents). It is committed on purpose.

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

> Continue building FrictionLens in this repo. Read HANDOFF.md first, then PROGRESS.md, ASSUMPTIONS.md and docs/SPEC.md. Start at "Next steps, in order", step 1 (the onboarding wizard), and work down the list. Follow the spec's working rules in §1: don't ask questions, log every decision in ASSUMPTIONS.md, add a PROGRESS.md entry when a phase is done, and run typecheck, lint and tests after each phase. Update HANDOFF.md before you stop.
