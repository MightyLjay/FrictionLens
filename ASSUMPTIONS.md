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

## Repository

- **Line endings.** Text files are stored with LF line endings (`.gitattributes`), which matches Prettier.
- **Author email.** Commits use the owner's GitHub noreply address, not a personal email.
- **Spec copy.** `docs/SPEC.md` is a copy of the build spec. Its author byline was replaced with a neutral source note.

## Demo

- **Demo organization.** It is called "Pinecrest Demo" and is owned by `demo-owner@frictionlens.app` (`DEMO_OWNER_EMAIL`). `/sample-report` shows its newest report.
- **Verification.** The demo shop publishes a fixed, public verification token, so any organization can verify and test it.
