# FrictionLens live demo on Hugging Face Spaces (Docker SDK); see DEPLOY.md, "Live demo".
# One container runs PostgreSQL, the demo shop, the worker and the web app. The Space only
# needs this file and README.md next to it: the build clones FrictionLens from GitHub.
#
# Space variables (optional, Settings → Variables and secrets):
#   FL_REF        branch or tag to build (default main); a rebuild picks up new commits
#   LLM_PROVIDER  "replay" (default: a scripted stand-in for the AI, free) or "anthropic" with the
#                 ANTHROPIC_API_KEY secret (real Claude calls, billed to that key)
#
# Try it locally from the repository root:
#   docker build -t frictionlens-demo deploy/huggingface
#   docker run --rm -p 7860:7860 frictionlens-demo     then open http://localhost:7860
FROM mcr.microsoft.com/playwright:v1.65.2-noble

ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && ln -s "$(ls -d /usr/lib/postgresql/*/bin | head -1)" /opt/pgbin

ENV HOME=/home/fl \
    PNPM_HOME=/home/fl/.pnpm \
    COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    PATH=/home/fl/.pnpm:/opt/pgbin:$PATH \
    CI=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    # Chromium is already in the image; never download it again.
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    DEMO_MODE=1 \
    DATABASE_URL=postgresql://frictionlens@127.0.0.1:5432/frictionlens

RUN corepack enable && corepack prepare pnpm@10.34.9 --activate && chmod -R a+rX /opt/corepack

# Spaces run the container as user ID 1000, so build as that user too.
RUN (id -u 1000 >/dev/null 2>&1 || useradd -m -u 1000 fl) \
 && mkdir -p /app /home/fl && chown 1000:1000 /app /home/fl
USER 1000
WORKDIR /app

ARG FL_REPO=https://github.com/MightyLjay/FrictionLens.git
ARG FL_REF=main
RUN git clone --depth 1 --branch "$FL_REF" "$FL_REPO" . && git log -1 --format='Building %h: %s'

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fl/demo-shop build && pnpm --filter @fl/web build

EXPOSE 7860
CMD ["bash", "deploy/huggingface/start.sh"]
