# TripGen — Agent Operating Guide & Engineering Truth

## Product & Stage
- **App:** TripGen (`https://tripgen.ai`) — AI-powered multi-city travel itinerary planner.
- **Stage:** Early Beta (Web/PWA-first; iOS Capacitor deferred until post-beta).
- **Brand Voice (CEO-Locked):** **Modern Editorial** — warm, refined, magazine-grade travel copy (`Plan`, `My Trips`, `Journal`, `Profile`, `Plan Your Trip`, `Share Itinerary`, `Travel Notes`). **Retire all legacy nautical metaphors** (`Chart Your Course`, `Chart Voyage`, `Captain's Notes`, `Logbook`, `Bridge`, `Share Voyage`).

## Tech Stack
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS (`tailwind.config.js`, `index.css`), served by static `nginx:1.27-alpine` on Cloud Run (`Dockerfile`, `nginx.conf`).
- **Backend:** Firebase Auth + Firestore + Storage + 4 Node 22 Cloud Functions v2 (`functions/src/index.ts`, `functions/src/places.ts`) calling `gemini-3.6-flash` and Google Places API (New).
- **Libraries:** Leaflet (maps), `xlsx` (Excel export).

## Non-Negotiable Engineering Invariants
1. **NO `<form>` tags** — use `onClick` handlers only (verified in `scripts/smoke-test.py`).
2. **NO `localStorage` or `sessionStorage`** — all persistent state lives in Firebase / React state.
3. **Always guard Firebase calls** with `isFirebaseConfigured` from `firebaseConfig.ts`.
4. **State management:** React `useState`/`useEffect` only (no Redux/Zustand).
5. **Mobile-first & WCAG:** All interactive touch targets `>= 44px`; preserve `safe-area-inset`; never disable zoom (`user-scalable=no`) or text selection (`user-select: none`) on content; always provide `aria-label` on icon-only buttons.
6. **TypeScript cleanliness:** `npm run lint` (`tsc --noEmit`) and `npm run build` must pass before any PR is opened.

## Multi-Agent Operating Model & Single-Writer Rule
- **Core Org:** `chief-of-staff` (Front Door), `qa-lead`, `design-brand-lead`, `pm-lead`, `growth-lead`.
- **Single-Writer Engineering Policy:** Because `components/ItineraryDisplay.tsx` (102 KB) and `App.tsx` (41 KB) are large shared files, the 4 specialist agents (`qa-lead`, `design-brand-lead`, `pm-lead`, `growth-lead`) are **strictly read/audit/issue/docs/draft-only**. All code-mutating Draft PRs execute through a single-writer Engineering session on one feature branch at a time.
- **One Home Per Artifact:**
  - Operational work & approvals: GitHub Issues (`agent:*`, `priority:p0..p2`, `status:needs-ceo-approval`).
  - Specs & PRDs: `docs/specs/`.
  - Weekly Scorecard: Google Sheet (`TripGen — Weekly Scorecard`).
  - Weekly CEO Briefs & Launch Copy: Google Drive `TripGen HQ` folder.
  - Beta Feedback Intake & Outreach: Gmail (`TripGen-Beta` label read-only; outreach saved as **Drafts only**).

## Tier-2 Human-in-the-Loop (HITL) Boundaries
Never perform these actions without explicit CEO approval (enforced deterministically by `.agents/hooks.json` and GitHub Branch Protection):
- Pushing directly to `main` or running `gh pr merge`.
- Deploying to Firebase (`firebase deploy`) or Cloud Run (`gcloud run deploy`).
- Sending external emails (`gmail` `send`/`send-draft`/`reply`/`forward`) — save Drafts only.
- Sharing or permanently deleting Google Drive/Docs/Sheets files.
- Running live AI generation in `scripts/smoke-test.py` without explicit `ALLOW_LIVE_AI_SMOKE=1` (always default to `--skip-generation` on local `vite preview`).
