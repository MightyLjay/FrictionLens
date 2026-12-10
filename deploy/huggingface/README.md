---
title: FrictionLens
emoji: 🔎
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
startup_duration_timeout: 1h
pinned: false
short_description: AI personas test a website in a real browser
---

# FrictionLens live demo

AI personas test a website in a real browser and show where customers get stuck.

Click **Try the live demo** to get a private sandbox. Pick personas and journeys, run them
against Pinecrest (a demo shop with eight usability problems planted on purpose), then
watch the replays and read the ranked findings.

- Sandboxes are deleted after 24 hours, and the demo tests the bundled demo shop only.
- A scripted stand-in written for the demo shop plays the AI, so runs cost nothing.
- The Space resets when it restarts, and it sleeps after two days without visitors. The
  first visit after that takes a few minutes.

Source code and full setup: <https://github.com/MightyLjay/FrictionLens>. This Space builds
from that repository (see its DEPLOY.md, "Live demo"); only this README and the Dockerfile
live here.
