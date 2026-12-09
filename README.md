# FrictionLens

AI personas test your website in a real browser and show you where customers get stuck. You get:

- a replay of every step,
- what confused each persona,
- a ranked list of what to fix.

Personas are simulations, so confirm important findings with real users.

> **Status: work in progress.** Phases 0–9 of the build plan are built: the product, the onboarding wizard and the marketing pages. Next is phase 10: Sentry, tests, a security review and deployment docs. [HANDOFF.md](HANDOFF.md) has the details and the next steps.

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

AI runs need credentials. Run `ant auth login`, or set `ANTHROPIC_API_KEY` in `.env`. Without them the app still works, and runs show "AI not configured".

## Docs

- [HANDOFF.md](HANDOFF.md): where the build stands and what to do next.
- [PROGRESS.md](PROGRESS.md): what each build phase delivered and what was verified.
- [ASSUMPTIONS.md](ASSUMPTIONS.md): decisions made along the way.
- [docs/SPEC.md](docs/SPEC.md): the full product and build spec.
- [.env.example](.env.example): every setting, with a one-line comment for each.
- API reference: `/docs/api` in the running app, and the OpenAPI file at `/api/v1/openapi.json`.
