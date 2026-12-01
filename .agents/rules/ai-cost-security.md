---
trigger: glob
globs: "functions/**,firestore.rules,storage.rules,nginx.conf,Dockerfile"
description: "TripGen AI cost guardrails, Firebase security, and Cloud Functions hygiene"
---

# AI Cost, Quality & Security Rules

1. **Paid API Spend Discipline:** Every live itinerary generation invokes `gemini-3.6-flash` and Google Places API (New). Never trigger live AI generation in automated PR CI; always use `--skip-generation` unless explicitly approved (`ALLOW_LIVE_AI_SMOKE=1`).
2. **Cache & Quality Integrity:** Preserve Firestore `place_cache` lookups in `functions/src/places.ts` and dropped-day backfill logic in `functions/src/index.ts`.
3. **Security Posture (Pre-Public Launch Checklist):**
   - Track `enforceAppCheck` on callable functions, CORS origin restriction on `generateItineraryStream`, and `shared_trips` Firestore write rules.
   - Never weaken `firestore.rules` or `storage.rules` without explicit CEO approval.
4. **No Autonomous Deploys:** Never run `firebase deploy` or `gcloud run deploy`; open a Draft PR for CEO review.
