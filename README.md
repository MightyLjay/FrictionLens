# FrictionLens

[![CI](https://github.com/MightyLjay/FrictionLens/actions/workflows/ci.yml/badge.svg)](https://github.com/MightyLjay/FrictionLens/actions/workflows/ci.yml)

AI personas test your website in a real browser and show you where customers get stuck. You get:

- a replay of every step,
- what confused each persona,
- a ranked list of what to fix.

Personas are simulations, so confirm important findings with real users.

<p>
  <img src="docs/screenshots/replay.webp" width="384" alt="A replay in the dashboard. Jordan, a first-time visitor, has reached the review step of the demo shop's checkout, and the think-aloud timeline shows the moment: “Wait, there's a $7.99 handling fee that wasn't in my cart,” with the findings that step raised.">
  <img src="docs/screenshots/report-phone.webp" width="162" alt="The report on a phone: health score 42 out of 100, 83% of journeys completed and a friction score of 23, above the results matrix.">
  <img src="docs/screenshots/finding-phone.webp" width="162" alt="A finding on a phone: a $7.99 handling fee appears for the first time on the review step, high severity, seen by 5 personas, with their words quoted.">
</p>

*A replay: Jordan meets a surprise $7.99 fee at the review step. Then, on a phone, the report and the finding that fee became.*

> **See it run:** [the recorded demo](https://mightyljay.github.io/FrictionLens/) is one real test of the bundled demo shop (6 personas × 3 journeys), with every replay and the full report. It is a saved copy, so it can't start new runs; to run tests yourself, follow "Run it locally" below. The app also has a one-click sandbox mode for a hosted demo (see [DEPLOY.md → Live demo](DEPLOY.md#live-demo-hugging-face-spaces)).

> **Status: feature-complete.** All 11 phases of the build plan are built and tested. What still needs real keys (AI, Stripe, email) is listed in [HANDOFF.md](HANDOFF.md). To put it online, follow [DEPLOY.md](DEPLOY.md).

## What's inside

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js dashboard, marketing pages and the REST API (`/api/v1`) |
| `apps/worker` | Runs persona journeys in Chromium, builds reports and PDFs, and sends alerts and webhooks |
| `apps/demo-shop` | "Pinecrest", a demo store with 8 usability flaws you can switch on and off |
| `packages/agent` | The browser agent: persona setup, step loop, automatic checks |
| `packages/db` | Prisma schema, migrations and data services |
| `packages/shared` | Types, schemas, plan limits and scoring |
| `packages/emails` | Email templates |
| `.github/actions/frictionlens` | A GitHub Action that runs a test batch and fails the build when it finds new problems |
| `portfolio` | Not part of FrictionLens: a separate one-page portfolio and résumé site, stored here so it can be reached from any computer. See [portfolio/README.md](portfolio/README.md) |

## Run it locally

You need Node 22.12 or newer and pnpm 10 (`corepack enable`). Docker is not required:

```powershell
pnpm install
pnpm bootstrap --no-docker   # writes .env with fresh secrets
pnpm services                # local Postgres; keep it running in its own terminal
pnpm db:migrate
pnpm db:seed
pnpm browsers:install        # Chromium for the worker
pnpm dev                     # web on http://localhost:3000, demo shop on :3002
```

With Docker, run `pnpm bootstrap` and `docker compose up -d` instead of the bootstrap and `pnpm services` lines.

Open http://localhost:3000, sign up (the sign-in link appears in the dev mailbox at `/dev/mailbox`), and pick "Use the demo shop" to see a full test in a few minutes.

AI runs need credentials. Run `ant auth login`, or set `ANTHROPIC_API_KEY` in `.env`. Without them the app still works, and runs show "AI not configured". To try everything without a key, set `LLM_PROVIDER=replay` in `.env`: runs against the demo shop then replay recorded decisions.

## Tests

Postgres must be running (`pnpm services`). Tests never touch your development database: they create and migrate a separate `<name>_test` database, or use `TEST_DATABASE_URL`.

```powershell
pnpm typecheck
pnpm lint
pnpm test        # unit, integration, tenant-isolation and agent tests (Vitest)
pnpm test:e2e    # Playwright: sign-up to PDF in a real browser, with axe checks
```

`pnpm test` starts a demo shop on port 3112 for the agent test; `pnpm test:e2e` starts its own web app, demo shop and worker on ports 3100–3103 with the replay model. Both can run while `pnpm dev` is running. Without Postgres, the database suites are skipped with a warning (set `FL_REQUIRE_DB=1` to make that an error, as CI does).

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs all of this on every push and pull request against a real Postgres. On pushes it also builds the worker image and the live-demo image, boots the demo and waits until its worker has recorded the sample report. Failures show up as annotations on the run, so they can be read without opening the logs.

## Docs

- [HANDOFF.md](HANDOFF.md): where the build stands and what to do next.
- [DEPLOY.md](DEPLOY.md): production setup and every environment variable.
- [PROGRESS.md](PROGRESS.md): what each build phase delivered and what was verified.
- [ASSUMPTIONS.md](ASSUMPTIONS.md): decisions made along the way.
- [docs/SPEC.md](docs/SPEC.md): the full product and build spec.
- [.env.example](.env.example): every setting, with a one-line comment for each.
- API reference: `/docs/api` in the running app, and the OpenAPI file at `/api/v1/openapi.json`.
