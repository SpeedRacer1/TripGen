---
name: qa-audit
description: "Run TripGen local build, tsc lint, local vite preview --skip-generation smoke test, and 390px/1440px visual check."
---

# QA Audit Playbook

1. Run `npm run lint` (`tsc --noEmit`) and `npm run build`.
2. Start a local preview server (`npx vite preview --port 4173 --strictPort`) and wait for `http://localhost:4173` to respond.
3. Run `python3 scripts/smoke-test.py --url http://localhost:4173 --skip-generation` (never run live AI generation without explicit `ALLOW_LIVE_AI_SMOKE=1`).
4. Report pass/fail counts, any console/page errors, and file GitHub Issues (`agent:qa`, `priority:p0..p2`) for any regressions.
