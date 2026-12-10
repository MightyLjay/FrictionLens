# Assumptions

These are decisions made without asking, as spec §1 and §14 require. This list was compiled at the phase 9 handoff from the code and the build notes. Add each new decision here as you make it.

## Product and AI

- **Name.** The product is still called **FrictionLens**, the spec's placeholder name.
- **Models.** All three are env settings:
  - `AGENT_MODEL=claude-sonnet-5-5` browses as the persona.
  - `FAST_MODEL=claude-haiku-5-5` merges and classifies findings.
  - `REPORT_MODEL=claude-sonnet-5-5` writes executive summaries.
- **Effort.** `AGENT_EFFORT=low` is the default. It keeps a run near the $0.25 that the plan limits assume.
- **Refusal fallbacks.** Every Anthropic call sends the `server-side-fallback-2026-07-01` beta with `fallbacks: "default"`, so the API can answer a refused request with a fallback model. Models without fallback support run alone. A refusal that still comes back raises `LlmRefusalError` and is recorded instead of crashing the worker.
- **Credentials.** The worker uses `ANTHROPIC_API_KEY`. When that is empty, it uses an `ant auth login` profile. Without either, runs show "AI not configured".
- **Replay provider.** `LLM_PROVIDER=replay` plays back recorded responses. It is meant only for tests and the demo seed.
- **Cost guardrails.** A run stops at `MAX_RUN_COST_USD` (default 0.75) or `MAX_RUN_MINUTES` (default 10).

## Infrastructure

- **Queue.** The spec names BullMQ on Redis.
  - Redis stays the production default (`QUEUE_BACKEND=redis`).
  - `QUEUE_BACKEND=postgres` runs the same queues in Postgres, for machines without Redis or Docker.
- **Storage.**
  - S3-compatible: MinIO locally, R2 or S3 in production.
  - `STORAGE_DRIVER=local` keeps files under `.local/storage`, for machines without MinIO.
  - Run media (screenshots, video, traces, PDFs) is never public. Pages get signed `/api/media/...` links that expire.
- **Postgres without Docker.** `pnpm services` runs Postgres from the embedded-postgres binaries. On Windows, deep folders break `initdb`, so:
  - the binaries are copied once to `%TEMP%\fl-pgsql-<version>`;
  - the data folder moves to `~/.frictionlens` when its own path would be too long.
- **Email.** Without `RESEND_API_KEY`, emails are written to `.local/mailbox` and the console, and the dev mailbox page shows them.
- **Configuration.** Every app reads the one `.env` at the repo root.

## Security

- **Private targets.** `.env.example` sets `ALLOW_PRIVATE_TARGETS=true` so local runs can reach `localhost`. Production must set it to `false` (SSRF protection).
- **Encryption.** Saved test logins, Slack webhook URLs and outgoing-webhook secrets are encrypted with AES-256-GCM (`ENCRYPTION_KEY`).
- **Hashed secrets.** API keys and invitation tokens are stored as hashes and shown only once.
- **Allowlist header.** `X-FrictionLens-Token` is sent only to the verified site's own host, never to third-party domains.
- **Saved secrets in recordings.**
  - Recorded steps store placeholders instead of saved passwords and card details.
  - The replay masks anything typed into password or card fields.

## API, webhooks and CI

- **Plan.** The REST API is a Growth-and-up feature. Keys on lower plans get `403 plan_upgrade_required`.
- **Rate limit.** 60 requests per minute per key. Over the limit, the API answers `429` with `Retry-After`.
- **Findings list.** Cursor pagination with `limit` between 1 and 200 (default 50), newest `lastSeenAt` first.
- **Webhook signature.**
  - `X-FrictionLens-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<body>">`.
  - Every delivery also carries `X-FrictionLens-Event` and `X-FrictionLens-Delivery`.
  - Each delivery gets 4 attempts.
- **Limits per organization.** 20 API keys and 10 webhooks. Each site holds up to 10 saved logins.
- **GitHub Action.**
  - `api-url` is required and has no hosted default, because each install runs on its own domain.
  - `fail-on` defaults to `CRITICAL`.
  - It polls every 15 s and times out after 30 minutes.

## Members

- Invitations expire after 7 days, and a pending invitation counts against the seat limit.
- To accept, the user must be signed in with the invited email address.
- Only owners can make or remove owners. An organization always keeps at least one owner.

## Plans and billing

- **Limits and prices** live in `packages/shared/src/plans.ts`:

  | Plan | Price per month | Runs per month |
  |---|---|---|
  | Free | $0 | 8 |
  | Starter | $49 | 60 |
  | Growth | $199 | 250 |
  | Agency | $499 | 750 |

  These assume about $0.25 per run and a gross margin of at least 70%. The annual price is 10× the monthly price (two months free).
- **Free personas.** The Free plan gets four built-in personas: Jordan, Margaret, Priya and Sam. These are the same four the onboarding wizard preselects.
- **Stripe status mapping.**
  - `active` → ACTIVE, `trialing` → TRIALING.
  - `past_due` and `unpaid` → PAST_DUE.
  - `canceled` and `incomplete_expired` → CANCELED.
  - A deleted subscription moves the organization to Free.
- **Usage resets** when a subscription starts and at each new billing period.
- **Downgrades** switch off schedules the new plan does not include. They are not deleted.
- **Failed payments** email the organization's owners and admins.
- **Stripe prices.** `pnpm db:seed` creates the prices when `STRIPE_SECRET_KEY` is set and prints the price ids to put in `.env`.

## Branding

- White-label logos can be PNG, JPEG or WebP, up to 512 KB. The type is detected from the file's bytes, not its name.
- Logos are served publicly with `nosniff` and a sandboxing CSP.

## Onboarding

- **First organization.** A new account has no organization until it adds its first site in the wizard; that step creates one with the user as owner. Its name comes from the user's first name ("Sam's team"), else from a work email domain (`acme-widgets.com` → "Acme Widgets"), else "My team". Webmail domains such as gmail.com are never used. It can be renamed in Settings → Organization.
- **Where it lives.** `/onboarding` sits outside the `/app` shell, because that layout needs an organization. The step and its records are in the URL (`?step=1..4&siteId=&batchId=`), so a reload or a returning user resumes where they were. Steps 2–4 send the user back to an earlier step when they lack what that step needs.
- **Demo shop button.** Step 1 offers a one-click "Use the demo shop" next to the form, so someone without a site can reach a first run quickly. If the organization already has the demo shop, the button resumes with it.
- **Returning users.** Visiting `/onboarding` with sites already added lists them with a "Continue" link. At the plan's site limit it shows the limit instead of the form.
- **Default selection.** Step 3 pre-selects every journey on the site (the two templates added for its type) and the four Free-plan personas: 8 runs, exactly the Free plan's monthly allowance.
- **Step 4 run list.** It explains why a run did not succeed (abandoned, blocked, error) but not why one did: a success reason is the raw goal rule, which means nothing to a new user.
- **Finishing.** "Go to dashboard" sets `Organization.onboardedAt` and opens the site's overview.

## Marketing pages

- **Hero replay.** The landing page shows a real run of the bundled demo shop, never a mock-up. It is the demo organization's finished run with the highest peak confusion, preferring a desktop persona because phone screenshots crop badly at hero size. Screenshot URLs are signed and short-lived, so `/` renders per request.
- **No invented proof.** The marketing pages have no customer logos, testimonials or usage numbers. Every limit and price comes from `PLAN_LIMITS`, and every FAQ answer matches what the code does.
- **Pricing without Stripe.** `/pricing` still shows prices when billing is not configured, with a notice that paid plans cannot be bought on this server yet. The billing settings page keeps the technical explanation for admins.
- **Error pages.** Errors inside `/app` keep the dashboard shell, so people can move on. Server errors show only Next.js's digest as a reference, never the message.
- **Wide tables.** `Table` takes an optional `scrollLabel`. With it, the scrolling wrapper becomes a labelled, focusable region, so keyboard users can scroll a table that has no links of its own (the pricing comparison on a phone).

## Repository

- **Line endings.** Text files are stored with LF line endings (`.gitattributes`), which matches Prettier.
- **No byte-order marks.** `pnpm-workspace.yaml` must not start with a UTF-8 byte-order mark: Turborepo then misses the `packages` key and `pnpm dev` fails on Linux and macOS.
- **Author email.** Commits use the owner's GitHub noreply address, not a personal email.
- **Spec copy.** `docs/SPEC.md` is a copy of the build spec. Its author byline was replaced with a neutral source note.

## Demo

- **Demo organization.** It is called "Pinecrest Demo" and is owned by `demo-owner@frictionlens.app` (`DEMO_OWNER_EMAIL`). `/sample-report` shows its newest report.
- **Verification.** The demo shop publishes a fixed, public verification token, so any organization can verify and test it.

## Phase 10: errors, limits, security and tests

- **Sentry only with a DSN.** Web (server, edge and browser) and worker load Sentry only when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` is set, so a fresh install has no Sentry code running. Tracing is off (`tracesSampleRate: 0`): errors only, no performance data. No `withSentryConfig`, so no source maps are uploaded and the build needs no Sentry token. `SENTRY_ENVIRONMENT` names the environment (defaults to `NODE_ENV`).
- **Rate limits** (Postgres fixed windows, so they hold across web instances): magic-link emails 5 per 15 minutes per address and 30 per hour per IP; invitations 30 per hour per organization and 20 per hour per user; invitation acceptance 10 per 10 minutes per user; webhook and Slack test sends 10 per 10 minutes per organization; adding sites 20 per hour; ownership checks 20 per 10 minutes per organization; the REST API 60 per minute per key (unchanged). The numbers stop abuse without getting in the way of a person clicking around.
- **Magic links only for APP_URL.** The sign-in email is refused when the link's origin is not `APP_URL`, so a forged `Host` header cannot make FrictionLens email a link to another domain.
- **Retention in batches.** Retention deletes media and step rows 500 runs at a time until nothing is left, so a large backlog cannot time out one job.
- **SSRF through redirects.** Playwright's request routing only sees the first URL of a redirect chain. When `ALLOW_PRIVATE_TARGETS` is off, Chromium therefore sends all traffic through a small in-process proxy (`packages/agent/src/browser/egress-proxy.ts`) that resolves each host itself, refuses private, loopback, link-local and metadata addresses (IPv4 and IPv6, including mapped and NAT64 forms) and connects to the address it checked. The bundled demo shop is the only trusted exception. A main-frame navigation outside the verified domain is also reverted after the fact.
- **Verification re-checked at run time.** A queued run whose site lost its verification is refused and its run refunded, instead of running against a site nobody vouches for any more.
- **Wildcard verification.** A DNS proof for `*.example.com` only counts when it actually covers the site's host, and the HTTP proof only follows same-site redirects.
- **Prompt injection.** Page text reaches the model only inside a `<page_content>` block, flattened to single lines with any `page_content` tags removed, under a line that says it is data, never instructions.
- **Payment iframes.** Typing is refused when focus is inside any iframe, because card fields from payment providers live in iframes the agent cannot inspect.
- **Known limitations, not fixed.** (1) The `X-FrictionLens-Token` header is added to requests for the verified hosts, and a test confirmed it follows a redirect to another host: Playwright applies header overrides to the whole redirect chain, and route handlers never see the redirected request. Stopping it would mean fetching pages outside the browser, which skips the slow-network emulation and breaks streaming responses, so the token is treated as an identifier: the allowlist page tells owners to use it only to skip bot checks and rate limits, never sign-in, and to regenerate it if it leaks. (2) Fixed, see "Wildcards and public suffixes" below. (3) The model chooses its tool freely (`tool_choice: auto`); invalid answers are retried and counted. These are listed in DEPLOY.md.
- **axe in legacy mode.** `@axe-core/playwright` normally opens a blank page in the same browser context to combine frame results. The session closes unexpected pages as popups, which made axe fail silently. Legacy mode runs inside the page itself.
- **Waiting for the page to settle.** After each action the engine now waits until no request is open and the DOM and URL have been still for 400 ms (at most 6 s). Load-state waits alone missed client-side navigations, so the next step read the old page and clicked a stale button.

## Tests

- **Separate test database.** Tests use `TEST_DATABASE_URL`, or `DATABASE_URL` with `_test` added to the database name, created and migrated on first use. They never touch the development database.
- **Skipping without Postgres.** Database suites skip with a warning when Postgres is unreachable, so `pnpm test` still runs the rest on a machine without it. `FL_REQUIRE_DB=1` or `CI` turns that into a failure.
- **Test servers beside dev servers.** `NEXT_DIST_DIR` gives a test server its own build folder (`.next-test`, `.next-e2e`), because Next.js 16 locks `.next` while `next dev` runs. The agent test uses a demo shop on port 3112; the e2e test uses ports 3100–3103.
- **Replay model in tests.** The agent integration test and the e2e test use `LLM_PROVIDER=replay`, whose policy is written for the demo shop's planted flaws. Real-model behaviour needs an Anthropic key and is checked by hand (see HANDOFF.md).
- **Unique run ids in the agent test.** The test identity is derived from the run id, and the demo shop remembers accounts until it restarts, so each test run uses a fresh id.
- **e2e mailbox.** The e2e web app has no Resend key, so it reads the magic link from the dev mailbox file for the test's unique address.

## Live demo (`DEMO_MODE`)

- **Host: one Hugging Face Space.** The worker needs Chromium and 1–2 GB of RAM, which free web hosts don't give a background process. A free Docker Space (2 vCPU, 16 GB) fits the web app, worker, demo shop and PostgreSQL in one container, with no credit card. The trade-offs, accepted for a portfolio demo: no persistent data (a restart resets it) and a cold start after two idle days.
- **The Space builds from GitHub.** Only `deploy/huggingface/Dockerfile` and its README live in the Space; the build clones this repository (`FL_REF`, default `main`). The project README stays free of Hugging Face's front matter, and updating the demo is a rebuild.
- **Sign-in without email.** "Try the live demo" creates a visitor at `visitors.frictionlens.invalid` (a reserved domain, so no email can go out) and a database session for it directly, then sets the Auth.js session cookie. The cookie's secure prefix is decided from `APP_URL` (`useSecureCookies`) so this cookie and Auth.js always agree. Headers show "Demo visitor" instead of the made-up address.
- **Free plan, demo shop only.** Sandboxes get the Free plan's 8 runs and 4 personas, which bounds each visitor's Chromium time. `createSite` refuses any site but `DEMO_SHOP_URL` in demo mode (and every site if that is unset), so the demo can't be pointed at other people's sites, and onboarding shows only the demo shop. The sample report shows all six personas.
- **Scripted AI by default.** `LLM_PROVIDER=replay` uses the scripted policy written for the demo shop, not recorded model output. It keeps the demo free and needs no key, and the banner says the AI is a scripted stand-in. A real model can be switched on with a Space secret.
- **Limits and cleanup.** 5 sandboxes per IP per hour and 200 overall; a worker job every 15 minutes deletes visitors older than `DEMO_SANDBOX_HOURS` with their organizations' runs, data and media. Organizations with a member who isn't a visitor are kept.
- **Framing.** Hugging Face shows a Space inside a frame on huggingface.co, so demo mode replaces `X-Frame-Options: SAMEORIGIN` with `frame-ancestors 'self' https://huggingface.co`. Browsers drop the sign-in cookie in that cross-site frame, so the demo button opens a new tab there; the portfolio links to the Space's own `*.hf.space` address.
- **Ownership checks skip DNS for IP addresses.** The demo shop runs at `127.0.0.1` inside the container; looking up a TXT record for an IP address only waited ~20 seconds for a timeout. IP hosts now go straight to the meta tag and file checks.
- **The demo shop's own files load when private addresses are blocked.** The agent's browser blocks requests to private addresses, but the configured demo shop (`DEMO_SHOP_URL`) is trusted for page loads; its CSS, scripts and images are now trusted the same way, so a demo shop at `127.0.0.1` renders normally.

## Recorded demo (GitHub Pages)

- **A saved test instead of a hosted app.** The full app needs a server with a browser and about 2 GB of memory, which no free host offers without a card. The portfolio links to a static copy of one real test instead, and says it is a saved copy.
- **Built from the real app.** `/showcase` reuses the landing page's replay player and the public report view, so the copy looks exactly like the product. The export saves the server-rendered page plus the build's static files, so the page still hydrates and the run picker works without a server.
- **Base path.** GitHub Pages serves a project site under `/FrictionLens/`, so the export build sets Next.js's `basePath`; media URLs, which the app writes without it, are rewritten by the export script.
- **Opens on the most confusing run.** The replay starts on the run with the highest confusion score, as the landing page's hero replay does.

## Wildcards and public suffixes

- **A wildcard is proved only by DNS.** A verified wildcard such as `*.preview.example.com` vouches for every address under it, so only the TXT record on `preview.example.com` proves it. Before, a meta tag or file on the site's own address also passed, so the owner of `alice.github.io` could set `*.github.io`, verify with a meta tag and then point tests at `bob.github.io`. Sites with a wildcard now verify by DNS only; ones verified the old way fail their monthly re-check until the record is added.
- **Public suffixes are refused.** `com`, `co.uk`, `github.io`, `vercel.app` and similar names are shared by many owners (the public suffix list, via `tldts`, including its private section). Site settings refuse them as allowed domains or wildcards, and the agent ignores any already saved.

