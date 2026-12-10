#!/usr/bin/env bash
# Starts the FrictionLens live demo in one container (Hugging Face Spaces; see DEPLOY.md,
# "Live demo"): PostgreSQL, the demo shop, the worker and the web app on port 7860.
# Nothing is kept between starts, so a restart is also a reset.
set -euo pipefail
cd "$(dirname "$0")/../.."

WEB_PORT="${PORT:-7860}"
if [ -z "${APP_URL:-}" ]; then
  # Hugging Face sets SPACE_HOST to the Space's own address, e.g. name-frictionlens.hf.space.
  if [ -n "${SPACE_HOST:-}" ]; then APP_URL="https://$SPACE_HOST"; else APP_URL="http://localhost:$WEB_PORT"; fi
fi
random() { node -e "console.log(require('node:crypto').randomBytes(32).toString('$1'))"; }

export NODE_ENV=production DEMO_MODE=1 APP_URL
export AUTH_SECRET="${AUTH_SECRET:-$(random base64url)}"
export ENCRYPTION_KEY="${ENCRYPTION_KEY:-$(random hex)}"
export DATABASE_URL="${DATABASE_URL:-postgresql://frictionlens@127.0.0.1:5432/frictionlens}"
export QUEUE_BACKEND=postgres STORAGE_DRIVER=local
export LOCAL_STORAGE_DIR="${LOCAL_STORAGE_DIR:-$HOME/storage}"
export LLM_PROVIDER="${LLM_PROVIDER:-replay}"
export DEMO_SHOP_URL=http://127.0.0.1:3002
export WORKER_PORT=3003 WORKER_CONCURRENCY="${WORKER_CONCURRENCY:-2}"

PGDATA="$HOME/pgdata"
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  initdb -D "$PGDATA" -U frictionlens --auth=trust --encoding=UTF8 >/dev/null
fi
pg_ctl -D "$PGDATA" -l "$HOME/postgres.log" -w \
  -o "-c listen_addresses=127.0.0.1 -c port=5432 -c unix_socket_directories=/tmp" start
createdb -h 127.0.0.1 -U frictionlens frictionlens 2>/dev/null || true
pnpm --filter @fl/db migrate:deploy
pnpm --filter @fl/db seed

pids=()
run() {
  local name=$1
  shift
  ("$@" 2>&1 | sed -u "s/^/[$name] /") &
  pids+=($!)
}
stop() {
  kill "${pids[@]}" 2>/dev/null || true
  pg_ctl -D "$PGDATA" -m fast stop >/dev/null 2>&1 || true
}
trap 'stop; exit 0' TERM INT

run shop pnpm --filter @fl/demo-shop exec next start --port 3002 --hostname 127.0.0.1
run worker pnpm --filter @fl/worker exec tsx src/index.ts
run web pnpm --filter @fl/web exec next start --port "$WEB_PORT" --hostname 0.0.0.0

# The landing page's "See a sample report": one finished batch on the demo shop, built with
# the scripted AI stand-in once the shop is up. The rest of the demo works while it runs.
(
  for _ in $(seq 1 90); do
    node -e "fetch('http://127.0.0.1:3002/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" && break
    sleep 2
  done
  pnpm --filter @fl/worker seed:demo 2>&1 | sed -u 's/^/[sample] /' || echo '[sample] the sample report could not be built'
) &

# If any server stops, stop everything so Hugging Face restarts the Space.
wait -n "${pids[@]}" || true
echo 'A server stopped; shutting down so the Space restarts.'
stop
exit 1
