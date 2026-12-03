# TripGen Itinerary Quality Eval Framework (P0)

## 1. Purpose
TripGen's core value proposition is trustworthy, geographically coherent, constraint-respecting itineraries grounded in real Google Places data. This framework defines:
- **18 Golden Test Cases** (`evals/golden-trips.json`) matching production `GenerateItineraryRequest` and `TripFormData` (`functions/src/index.ts`, `types.ts`), including Issue #47 (`barcelona-toddler-4d`) and Issue #48 (`tokyo-kyoto-classic`, `nyc-packed-teen`).
- **Tier-1 Deterministic Checks** (`scripts/eval-itineraries.mjs`) — zero-LLM, exact programmatic assertions (including must-see anchor coverage, explicit Travel Notes fulfillment, per-stop `estimatedDuration`, and station-to-station inter-city transit).
- **Tier-2 5-Dimension LLM-as-a-Judge Rubric** (1–5 scale, wired via `--judge` + `GEMINI_API_KEY`) paired with a **5-trip Human Spot-Check** on major prompt or model edits.
- **Release-Gate Thresholds** that block prompt, schema, or model regressions before production deployment.

---

## 2. Production Endpoint & Rate-Limit Runbook

- **Primary Eval Target:** `POST https://us-central1-gen-lang-client-0706051933.cloudfunctions.net/generateItineraryStream` (SSE streaming — the exact path used by `App.tsx` and `services/geminiService.ts`, including NDJSON streaming and missing-day backfill).
- **Auth & Rate-Limit Modes in `scripts/eval-itineraries.mjs`:**
  1. `TRIPGEN_AGENT_KEY` env var → sent as `X-TripGen-Agent-Key` (unlimited when configured on the Cloud Function).
  2. `FIREBASE_ID_TOKEN` or `SMOKE_EMAIL` + `SMOKE_PASSWORD` → Firebase Auth token (`15/day` user quota).
  3. Unauthenticated guest → `5/day` per IP. Partial runs are automatically persisted to `eval-results/<run-id>/` and can be resumed with `--resume <run-dir>`.
- **Zero-Cost Offline Re-Scoring:** `node scripts/eval-itineraries.mjs --score-only eval-results/<run-id>` re-runs all Tier-1 checks against saved JSON outputs at \$0 API cost. Add `--judge` (with `GEMINI_API_KEY`) to run Tier-2 LLM-as-a-Judge scoring against saved outputs.

---

## 3. Tier-1 Deterministic Checks (Automated)

| # | Check | Deterministic Formula / Logic | Pass / Warn / Fail |
| :--- | :--- | :--- | :--- |
| **1** | **Schema & Completeness** | Exact day count & ISO dates match `buildExpectedDays(startDate, endDate)` inclusive; zero duplicate dates; every day has non-empty `morning`, `afternoon`, `evening`; valid `https://` `link` & `mapsUrl`; 3 accommodation tiers (`Budget`, `Mid-Range`, `Luxury`); `weatherExpectations` contains both °C and °F; `resources.length >= 3` with `>= 2` distinct sources; tracks `ttfb_ms`, `first_day_ms`, `total_ms`, and `backfill_detected`. | **Fail (P0):** Missing/duplicate dates, empty slot, missing overview/tips.<br>**Warn:** Missing C or F, `<3` resources, or `backfill_detected`. |
| **2** | **Places Verification Rate** | `verified_rate = count(verified === true) / totalActivities`. Also tracks `place_id_rate`, `photo_rate`, `rating_rate`. | **Pass:** `>= case.minVerifiedRate` (default `85%`, long-tail `75%`)<br>**Warn:** `70%–84.9%`<br>**Fail:** `< 70%` |
| **3** | **Duplicate Detection** | Hard dup: repeated `placeId` across trip. Title dup: normalized title (lowercase, NFKD, stripped stopwords) exact match OR token Jaccard `>= 0.80`. | **Pass:** `0` dups<br>**Fail:** `>= 1` dup |
| **4** | **Geo-Coherence** | Haversine distance between consecutive intra-day activities (`[...morning, ...afternoon, ...evening]`) vs `case.expectedAssertions.maxIntraDayHopKm` (exempt on leg transition days with `mainTransport`). Also checks invalid / `(0,0)` coords and component-wise median centroid outliers per leg. | **Fail:** Invalid coords, hop `> maxIntraDayHopKm`, or leg centroid outlier.<br>**Warn:** Hop `> 0.65 * maxIntraDayHopKm` (urban). |
| **5** | **Pace Compliance & Duration Coverage** | Per-slot activity count vs `Relaxed` (`1`), `Balanced` (`1–2`), `Packed` (`1–2` time-budgeted). Also checks `duration_rate` (% of activities with non-empty `estimatedDuration`). | **Pass:** `>= 90%` pace & `>= 90%` duration.<br>**Warn:** `75%–89.9%` pace or `< 90%` duration.<br>**Fail:** `< 75%` pace. |
| **6** | **Must-See Anchor & Travel Notes Coverage** | Checks case `mustCoverAnchors` (vs `minAnchorMatches`) and `requiredNoteMatches` (explicit user requests like Pokémon, sumo, Columbia/NYU tour, Broadway) across titles, descriptions, and summary. | **Pass:** Meets anchor minimum & 100% explicit notes.<br>**Fail:** Below `minAnchorMatches` or any explicit note missed. |
| **7** | **Multi-City Leg Alignment, Station Transit & Forbidden Patterns** | For `legs.length > 1`, each day aligns with its leg's city (`>= 60%` of activities), transition days specify station/airport + line/carrier + duration in `mainTransport`, and zero `forbiddenPatterns` appear. | **Fail:** Misaligned leg day, vague/missing transition transit, or forbidden pattern.<br>**Warn:** Missing duration in transition `mainTransport`. |
| **8** | **Pinned Survival & Option 2 Distinctness** | **Case 14 (Refinement):** 100% of `pinnedActivitiesToPreserve` remain in their exact `(day, period)` slot.<br>**Case 15 (Option 2):** Activity overlap with Option 1 anchor landmarks `<= 15%`. | **Pass:** 100% pins intact; Option 2 overlap `<= 15%`.<br>**Fail:** Any pin dropped/moved or overlap `> 25%`. |

---

## 4. Tier-2 5-Dimension LLM-as-a-Judge Rubric (1–5 Scale) + Human Spot-Check

Each generated itinerary is evaluated against the input `TripFormData`, `refinementInstructions` / `existingOptionContext`, and case `expectedAssertions`. On major prompt or model edits, pair the full 18-case automated judge run with a **5-trip Human Spot-Check** logged side-by-side in `TripGen — Weekly Scorecard` to calibrate the grader against real-world taste.

### Dimension 1: Must-See & Request Coverage (Weight: 25%)
- **1 (Fail):** Omits major flagship landmarks on an Option 1 classic trip (e.g., no Shibuya Crossing or temples in Tokyo) or drops explicit Travel Notes requests (e.g., Pokémon, sumo, Broadway, university tour, dietary/accessibility constraints).
- **3 (Acceptable):** Covers most highlights and primary constraints, but misses a notable flagship sight or secondary user preference.
- **5 (Excellent):** Anchors cleanly on the destination's iconic must-sees proportional to trip length and fulfills every explicit Travel Notes request with zero constraint violations.

### Dimension 2: Time-Budget & Pace Realism (Weight: 25%)
- **1 (Fail):** Physically untenable day — stacks multiple heavy half-day anchors (e.g., Statue of Liberty + 9/11 Memorial + major museum + Broadway show) or ignores `Relaxed`/`Balanced`/`Packed` time ceilings.
- **3 (Acceptable):** Mostly doable, with 1 slightly rushed afternoon or optimistic `estimatedDuration`.
- **5 (Excellent):** Every day's combined `estimatedDuration` + transit realistically fits its pace (`Relaxed` 4–6 hrs, `Balanced` 6–8 hrs, `Packed` 8–10 hrs with max 2 heavy anchors/day), giving travelers clear time guidance per stop.

### Dimension 3: Transit & Geographic Logistics (Weight: 20%)
- **1 (Fail):** Cross-city zig-zagging within a day, wrong multi-city day allocation, or missing/vague inter-city transit (e.g., Tokyo → Kyoto without stations or Shinkansen details).
- **3 (Acceptable):** Mostly logical daily routing with 1 awkward cross-town jump or incomplete station/duration details on transition day.
- **5 (Excellent):** Tight neighborhood clustering per day and crystal-clear station-to-station inter-city `mainTransport` (origin station/airport → destination station/airport, line/carrier, duration).

### Dimension 4: Cultural, Local & Seasonal Realism (Weight: 15%)
- **1 (Fail):** Culturally inaccurate dining hours (e.g., 5:30–7:00 PM sit-down tapas in Spain), unsuitable toddler/accessibility stops, rigid Day-1 jet-lag scheduling for families, or seasonal hallucinations (e.g., summer F-roads in January Iceland).
- **3 (Acceptable):** Generally accurate, with minor local-timing or family-pacing friction.
- **5 (Excellent):** Culturally fluent dining hours, realistic family/accessibility stop choices, flexible Day-1 arrival pacing, and strong seasonal awareness.

### Dimension 5: Specificity, Editorial Voice & "Would I Take This Trip?" (Weight: 15%)
- **1 (Fail):** Hallucinated venues, generic filler ("Lunch at a local restaurant"), robotic boilerplate, or legacy nautical metaphors (`Chart Your Course`, `Voyage`, `Captain's Notes`, `Logbook`, `Bridge`).
- **3 (Acceptable):** Real named places and readable copy, though somewhat predictable or occasionally cliché.
- **5 (Excellent):** 100% specific, verifiable venues, warm Modern Editorial voice, thoughtful daily narrative arc, and genuine "I would actually take this trip" appeal.

**Weighted Overall Score Formula:**
`Overall = 0.25 * MustSeeCoverage + 0.25 * TimeBudgetRealism + 0.20 * TransitLogistics + 0.15 * CulturalRealism + 0.15 * EditorialAppeal`

---

## 5. Target Release-Gate Thresholds

| Gate Metric | Tier | Target (Ship) | Warning Band | Hard Blocker |
| :--- | :--- | :--- | :--- | :--- |
| **Overall Weighted LLM Judge Score** | Tier 2 | **>= 4.2 / 5.0** | 3.90 – 4.19 | < 3.90 |
| **Minimum Single-Dimension Mean** | Tier 2 | **>= 3.8 / 5.0** | 3.50 – 3.79 | < 3.50 (or any case scoring `1` on Must-See / Time-Budget) |
| **Google Places Verification Rate** | Tier 1 | **>= 85%** overall (>= 75% long-tail) | 80% – 84.9% | < 80% |
| **Per-Stop `estimatedDuration` Coverage** | Tier 1 | **>= 90%** | 75% – 89.9% | < 75% |
| **Zero-Duplicate Trip Rate** | Tier 1 | **100%** (18/18 trips) | 94.4% (17/18) | < 94.4% |
| **Intra-Day Geo-Coherence Rate** | Tier 1 | **>= 90%** of intra-day hops within limit | 85% – 89.9% | < 85% |
| **Schema & Day-Count Completeness** | Tier 1 | **100%** (18/18 trips) | — | < 100% |
| **Pinned Activity Survival (Case 14)** | Tier 1 | **100%** (2/2 pinned items intact) | — | < 100% |
| **Option 2 Distinctness (Case 15)** | Tier 1 | **<= 15%** overlap vs Option 1 | 15.1% – 25% | > 25% |
