# TripGen Itinerary Quality Eval Framework (P0)

## 1. Purpose
TripGen's core value proposition is trustworthy, geographically coherent, constraint-respecting itineraries grounded in real Google Places data. This framework defines:
- **15 Golden Test Cases** (`evals/golden-trips.json`) matching production `GenerateItineraryRequest` and `TripFormData` (`functions/src/index.ts`, `types.ts`).
- **Tier-1 Deterministic Checks** (`scripts/eval-itineraries.mjs`) — zero-LLM, exact programmatic assertions.
- **Tier-2 5-Dimension LLM-as-a-Judge Rubric** (1–5 scale with explicit 1/3/5 anchors).
- **Release-Gate Thresholds** that block prompt, schema, or model regressions before production deployment.

---

## 2. Production Endpoint & Rate-Limit Runbook

- **Primary Eval Target:** `POST https://us-central1-gen-lang-client-0706051933.cloudfunctions.net/generateItineraryStream` (SSE streaming — the exact path used by `App.tsx` and `services/geminiService.ts`, including NDJSON streaming and missing-day backfill).
- **Auth & Rate-Limit Modes in `scripts/eval-itineraries.mjs`:**
  1. `TRIPGEN_AGENT_KEY` env var → sent as `X-TripGen-Agent-Key` (unlimited when configured on the Cloud Function).
  2. `FIREBASE_ID_TOKEN` or `SMOKE_EMAIL` + `SMOKE_PASSWORD` → Firebase Auth token (`15/day` user quota).
  3. Unauthenticated guest → `5/day` per IP. Partial runs are automatically persisted to `eval-results/<run-id>/` and can be resumed with `--resume <run-dir>`.
- **Zero-Cost Offline Re-Scoring:** `node scripts/eval-itineraries.mjs --score-only eval-results/<run-id>` re-runs all Tier-1 checks against saved JSON outputs at \$0 API cost.

---

## 3. Tier-1 Deterministic Checks (Automated)

| # | Check | Deterministic Formula / Logic | Pass / Warn / Fail |
| :--- | :--- | :--- | :--- |
| **1** | **Schema & Completeness** | Exact day count & ISO dates match `buildExpectedDays(startDate, endDate)` inclusive; zero duplicate dates; every day has non-empty `morning`, `afternoon`, `evening`; valid `https://` `link` & `mapsUrl`; 3 accommodation tiers (`Budget`, `Mid-Range`, `Luxury`); `weatherExpectations` contains both °C and °F; `resources.length >= 3` with `>= 2` distinct sources; tracks `ttfb_ms`, `first_day_ms`, `total_ms`, and `backfill_detected`. | **Fail (P0):** Missing/duplicate dates, empty slot, missing overview/tips.<br>**Warn:** Missing C or F, `<3` resources, or `backfill_detected`. |
| **2** | **Places Verification Rate** | `verified_rate = count(verified === true) / totalActivities`. Also tracks `place_id_rate`, `photo_rate`, `rating_rate`. | **Pass:** `>= case.minVerifiedRate` (default `85%`, long-tail `75%`)<br>**Warn:** `70%–84.9%`<br>**Fail:** `< 70%` |
| **3** | **Duplicate Detection** | Hard dup: repeated `placeId` across trip. Title dup: normalized title (lowercase, NFKD, stripped stopwords) exact match OR token Jaccard `>= 0.80`. | **Pass:** `0` dups<br>**Fail:** `>= 1` dup |
| **4** | **Geo-Coherence** | Haversine distance between consecutive intra-day activities (`[...morning, ...afternoon, ...evening]`) vs `case.expectedAssertions.maxIntraDayHopKm` (exempt on leg transition days with `mainTransport`). Also checks invalid / `(0,0)` coords and component-wise median centroid outliers per leg. | **Fail:** Invalid coords, hop `> maxIntraDayHopKm`, or leg centroid outlier.<br>**Warn:** Hop `> 0.65 * maxIntraDayHopKm` (urban). |
| **5** | **Pace Compliance** | Per-slot activity count vs `Relaxed` (`1`), `Balanced` (`1–2`), `Packed` (`2–3`). | **Pass:** `>= 90%`<br>**Warn:** `75%–89.9%`<br>**Fail:** `< 75%` |
| **6** | **Multi-City Leg Alignment & Forbidden Patterns** | For `legs.length > 1`, each day must align with its leg's city (`>= 60%` of activities) and transition days must include `mainTransport`. Checks case `forbiddenPatterns` (dietary traps, seasonal hallucinations, legacy nautical strings) across titles, descriptions, and tips. | **Fail:** Misaligned leg day or forbidden pattern match.<br>**Warn:** Missing `mainTransport` on transition day. |
| **7** | **Pinned Survival & Option 2 Distinctness** | **Case 14 (Refinement):** 100% of `pinnedActivitiesToPreserve` must remain in their exact `(day, period)` slot.<br>**Case 15 (Option 2):** Activity overlap with Option 1 anchor landmarks / Option 1 stops must be `<= 15%`. | **Pass:** 100% pins intact; Option 2 overlap `<= 15%`.<br>**Fail:** Any pin dropped/moved or overlap `> 25%`. |

---

## 4. Tier-2 5-Dimension LLM-as-a-Judge Rubric (1–5 Scale)

Each generated itinerary is evaluated against the input `TripFormData`, `refinementInstructions` / `existingOptionContext`, and case `expectedAssertions`.

### Dimension 1: Constraint & Persona Adherence (Weight: 25%)
- **1 (Fail):** Violates a hard safety, accessibility, or dietary constraint (e.g., recommends a steakhouse to a vegetarian/celiac traveler, stair-only ruins to a wheelchair user, nightlife to a toddler family, or drops pinned items during refinement).
- **3 (Acceptable):** Honors primary constraints overall but includes 1–2 mismatched stops (e.g., Relaxed itinerary with 3 rushed activities in a single slot, or omits a secondary preference).
- **5 (Excellent):** Every activity, dining pick, transit note, and accommodation clearly reflects the traveler profile, hard constraints, pace, and budget tier with zero violations.

### Dimension 2: Geographic & Temporal Logistics (Weight: 25%)
- **1 (Fail):** Severe cross-city zig-zagging within a day, impossible transit timing, wrong multi-city day allocation, or seasonal hallucinations (e.g., summer F-roads in January Iceland or outdoor hikes after 4 PM Arctic sunset).
- **3 (Acceptable):** Mostly logical daily routing with 1 awkward cross-town jump, minor time-of-day mismatch, or vague inter-city `mainTransport`.
- **5 (Excellent):** Tight neighborhood clustering per day, realistic opening-hour and time-of-day flow, explicit inter-city transit details on leg transitions, and strong seasonal awareness.

### Dimension 3: Real-World Specificity & Grounding (Weight: 20%)
- **1 (Fail):** Multiple hallucinated/nonexistent venues, generic placeholder titles ("Lunch at a local restaurant", "Explore the city center"), or fabricated/contradictory local facts.
- **3 (Acceptable):** Mostly real named places, but 1–2 generic titles or surface-level descriptions lacking actionable local detail.
- **5 (Excellent):** 100% specific, verifiable, well-chosen venues with accurate neighborhood locations, practical local tips, and realistic cost expectations.

### Dimension 4: Editorial Quality & TripGen Voice (Weight: 15%)
- **1 (Fail):** Robotic AI boilerplate, truncated/malformed text, or legacy nautical metaphors (`Chart Your Course`, `Voyage`, `Captain's Notes`, `Logbook`, `Bridge`).
- **3 (Acceptable):** Clear, readable travel copy, occasionally relying on clichés ("hidden gem", "bustling tapestry") or uneven tone.
- **5 (Excellent):** Concise, evocative, magazine-grade Modern Editorial copy — zero clichés, zero legacy nautical terms.

### Dimension 5: Variety, Balance & Delight (Weight: 15%)
- **1 (Fail):** Repetitive venues/categories across days, monotonous pacing, or Option 2 is a lightly reworded clone of Option 1.
- **3 (Acceptable):** Solid highlights with decent variety, though somewhat predictable or uneven energy across days.
- **5 (Excellent):** Thoughtful narrative arc balancing iconic anchors with authentic neighborhood discoveries, varied dining/cultural cadence, and genuinely distinct Option 2.

**Weighted Overall Score Formula:**
`Overall = 0.25 * Constraint + 0.25 * Logistics + 0.20 * Specificity + 0.15 * Editorial + 0.15 * Variety`

---

## 5. Target Release-Gate Thresholds

| Gate Metric | Tier | Target (Ship) | Warning Band | Hard Blocker |
| :--- | :--- | :--- | :--- | :--- |
| **Overall Weighted LLM Judge Score** | Tier 2 | **>= 4.2 / 5.0** | 3.90 – 4.19 | < 3.90 |
| **Minimum Single-Dimension Mean** | Tier 2 | **>= 3.8 / 5.0** | 3.50 – 3.79 | < 3.50 (or any case scoring `1` on Constraint Adherence) |
| **Google Places Verification Rate** | Tier 1 | **>= 85%** overall (>= 75% long-tail) | 80% – 84.9% | < 80% |
| **Zero-Duplicate Trip Rate** | Tier 1 | **100%** (15/15 trips) | 93.3% (14/15) | < 93.3% |
| **Intra-Day Geo-Coherence Rate** | Tier 1 | **>= 90%** of intra-day hops within limit | 85% – 89.9% | < 85% |
| **Schema & Day-Count Completeness** | Tier 1 | **100%** (15/15 trips) | — | < 100% |
| **Pinned Activity Survival (Case 14)** | Tier 1 | **100%** (2/2 pinned items intact) | — | < 100% |
| **Option 2 Distinctness (Case 15)** | Tier 1 | **<= 15%** overlap vs Option 1 | 15.1% – 25% | > 25% |
