# PRD: Headless Trip Generation (WhatsApp-First → iMessage Groups → Email → MCP/API)

- **Status:** CEO-Approved — Ready for Engineering
- **Owner:** Product (PM) Lead
- **Target File:** `docs/specs/headless-trip-generation.md`
- **Brand Voice:** Modern Editorial (warm, refined, magazine-grade travel copy; zero nautical metaphors)

---

## 1. Overview & Strategic Goal

### Problem & Opportunity
Today, every TripGen itinerary begins on the web form (`components/TripForm.tsx`). While streamlined, requiring a user to visit `tripgen.ai`, fill out dates/travelers/preferences, and wait for generation creates acquisition friction—especially when travel ideas start in **WhatsApp or iMessage** with friends or a partner.

**Headless Trip Generation** models the messaging-first agent approach (inspired by Instinct / messaging-native travel concierges): a user messages TripGen in plain English—optionally attaching a **flight or hotel PDF ticket**—and receives back a concise Modern Editorial summary and a live, map-grounded **`https://tripgen.ai/trip/{id}`** link.

### Strategic Value
1. **Zero-Friction Acquisition & Distribution:** Meets travelers on WhatsApp (where the CEO's initial beta network already lives) with zero app install or signup wall, then converts them into signed-in users via `/trip/{id}`.
2. **Built-In Viral Loop:** Every `/trip/{id}` link is 1-tap forwardable into any WhatsApp group chat, paired with personal referral links (`tripgen.ai/i/<code>`) that unlock bonus daily trips.
3. **Real-World Utility from Message #1:** Supporting **PDF ticket / booking confirmation uploads** directly in chat (reusing TripGen's existing `parseBookingImport` pipeline) turns a raw confirmation into an anchored multi-city itinerary in seconds.

---

## 2. CEO-Locked Product Decisions

| Decision | Locked Direction |
| :--- | :--- |
| **1. Onboarding & Entry** | **Hybrid Open + Referral:** Anyone can text the public TripGen WhatsApp number (or tap a "Text TripGen" contact card / `wa.me` deep link) for **2 free trips/day** with zero signup wall, **plus** personal referral links (`tripgen.ai/i/<code>`) for viral beta tracking and bonus daily limits. |
| **2. Channel Sequencing** | **Phase 1A:** **WhatsApp Cloud API (Meta Direct, \$0/mo beta)** for 1:1 chats + PDF tickets + 1-tap shareable `/trip/{id}` cards. **Phase 1B:** **iMessage / SMS group chats** (Sendblue / LoopMessage) once 1:1 conversion proves out. |
| **3. Conversation Depth** | **Smart 1-turn clarify-if-missing + follow-up edits:** Generate immediately if destination + duration are clear (ask at most 1 clarifying question if vague), and support lightweight follow-up replies (*"make Day 2 more food-focused"*) that update the live `/trip/{id}` link. |
| **4. PDF Ticket Handling** | **Context-aware:** If user sends a PDF + prompt (*"build a foodie trip around this"*), parse via `parseBookingImport` and generate immediately. If user sends a bare PDF with no text, reply with extracted flight/hotel details and ask 1 quick question (*"Want me to build an itinerary around these dates, or add this to your current trip?"*). |
| **5. Account Linking & Claim** | **Google/Email Claim + Auto-Sync:** Clicking **Claim & Edit This Trip** on `/trip/{id}` signs the user in with existing Google/Email auth, saves the trip to `users/{uid}/trips`, and links their WhatsApp `senderHash` to their `uid` (via a short-lived signed claim token) so **all future WhatsApp trips auto-sync to My Trips**. |
| **6. Guardrails & Feedback** | **2 free trips/day per sender**, **100/day global beta kill-switch**, **30-day TTL** on unclaimed trips, **Week 1 allowlist** for the first 10–20 WhatsApp beta testers, and an **inline feedback prompt** in WhatsApp (*"Reply anytime with feedback — goes straight to our team"*) routed to our beta feedback queue. |

---

## 3. Phased Channel Strategy

### Phase 1A (MVP): WhatsApp 1:1 via Meta Cloud API Direct (\$0/mo Beta)
- **Trigger:** User messages TripGen on WhatsApp (text prompt, PDF booking confirmation, or both).
- **Pipeline (`handleInboundWhatsApp` Cloud Function):**
  1. Webhook `GET` verification (`hub.verify_token`) + `POST` `X-Hub-Signature-256` HMAC verification.
  2. Allowlist check (Week 1) + per-sender (`2/day`) & global (`100/day`) rate limits via `enforceRateLimit`.
  3. **Conversation State (`whatsapp_sessions/{senderHash}`):** Lightweight rolling context (last 5 turns + `activeTripId` + `pendingPdfBookings`, 24h TTL) to support 1-turn clarification, bare-PDF follow-up, and lightweight itinerary edits.
  4. **PDF / Booking Extraction (if `document` or `image` attached):** Fetches media via Meta Graph API (strict `application/pdf` / image MIME check, max 10 MB, in-memory only) and runs `extractBookingsFromPayload()` (shared with `parseBookingImport`).
  5. **Intent & Action Classifier (Gemini `gemini-3.6-flash`):** Classifies intent into:
     - `generate_trip` (destination + duration clear → send immediate ack *"Crafting your itinerary..."* → run `runItineraryGeneration` + `enrichDaySchedule`).
     - `clarify_needed` (missing destination or duration → ask 1 crisp Modern Editorial question).
     - `pdf_confirm` (bare PDF with no prompt → summarize extracted flight/hotel + ask build vs. attach).
     - `edit_active_trip` (user replying to tweak `activeTripId` → apply swap/adjustment and re-save snapshot).
     - `feedback` (user sharing product feedback → store in `beta_feedback` collection for `pm-lead` triage and thank them).
  6. **Persist Snapshot:** Admin SDK writes to `shared_trips/{tripId}` (and if `senderHash` is already linked to a `uid`, also writes directly to `users/{uid}/trips/{tripId}`).
  7. **Editorial Reply:** Sends a crisp 3–4 line Modern Editorial summary + `https://tripgen.ai/trip/{id}?utm_medium=headless_whatsapp&ct={claimToken}` + inline feedback invitation.

### Phase 1B: iMessage / SMS Group Chats (`@TripGen`)
- **Trigger:** `@TripGen` mention in an iMessage/SMS group chat (including friends without TripGen accounts).
- **Provider:** Sendblue or LoopMessage dedicated inbound line (\$75–\$100/mo), unlocked once Phase 1A hits `>= 20%` claim conversion.
- **Ownership Model:** Group trips are created as unclaimed `shared_trips/{tripId}` snapshots; any member in the chat can view freely and click **Claim & Edit** to clone into their own `users/{uid}/trips`.

### Phase 2: Email-to-Trip (`plan@tripgen.ai`)
- **Trigger:** User emails `plan@tripgen.ai` or forwards airline/hotel confirmation emails & PDFs.
- **Pipeline:** Inbound email webhook (Postmark / Cloudflare Email Routing) reusing the exact same `runItineraryGeneration()` + `extractBookingsFromPayload()` core.

### Phase 3: Agent-to-Agent (MCP Server / Headless API)
- **Trigger:** External AI assistants (Claude, ChatGPT, personal agents) invoke a TripGen MCP tool (`plan_trip`) or authenticated REST endpoint (`POST /api/v1/trips/headless`), returning structured JSON + live `/trip/{id}` link.

---

## 4. User Flow & "Claim & Edit This Trip" Experience

1. **Arrival (`/trip/{id}`):**
   - `nginx.conf` serves the SPA; `App.tsx` (`checkSharedLink()`) loads `shared_trips/{tripId}` and captures `utm_medium` + optional short-lived `ct` (claim token) in React state (never `localStorage`).
2. **Modern Editorial Arrival Card (`components/SharedTripArrival.tsx`):**
   - When `data.source?.startsWith('headless_')`:
     - Eyebrow: `YOUR PERSONALIZED ITINERARY · {routeCode}`
     - Heading: `Your trip plan is ready`
     - Primary CTA: **Explore Itinerary**
     - Secondary CTA: **Claim & Edit This Trip** (`>= 44px` touch target)
3. **Unauthenticated Preview:** Full interactive map, day-by-day schedule, ratings/photos, and imported ticket details with zero login wall.
4. **Claim & Auto-Sync Flow:**
   - Clicking **Claim & Edit This Trip**:
     - Signs user in via existing `EditorialModal` (Google/Email) if anonymous (holding `pendingClaimTripId` + `pendingClaimToken` in React `useState`).
     - Copies trip to `users/{uid}/trips/{tripId}` via `saveUserTrip()` (`services/voyageService.ts`).
     - Calls a lightweight `linkHeadlessSender` callable Cloud Function with `pendingClaimToken` to bind `whatsapp_links/{senderHash} → uid` so future WhatsApp trips auto-appear in **My Trips**.
     - Logs `headless_trip_claimed` in `services/analyticsService.ts`.

---

## 5. Architecture & Codebase Grounding

All implementation must strictly obey `AGENTS.md` invariants: **no `<form>` tags** (`onClick` only), **no `localStorage`/`sessionStorage`**, **guard all Firebase calls with `isFirebaseConfigured`**, **React `useState`/`useEffect` only**, **`>= 44px` touch targets**, and **`aria-label` on icon-only buttons**.

### Backend (`functions/src/`)
- **Shared Core Refactor (`functions/src/index.ts`):**
  - `runItineraryGeneration(formData: TripFormData)` — shared between `generateItinerary` and headless endpoints (includes dropped-day backfill + `enrichDaySchedule` from `functions/src/places.ts`).
  - `extractBookingsFromPayload(input)` — shared between `parseBookingImport` and headless PDF/image attachments.
- **New Cloud Functions (Phase 1A):**
  - `handleInboundWhatsApp` (`onRequest`) — Meta Cloud API webhook (`GET` verify + `POST` HMAC-verified handler). Secrets: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
  - `linkHeadlessSender` (`onCall`) — verifies signed `claimToken` (HMAC + 24h expiry) and writes `whatsapp_links/{senderHash} = { uid, linkedAt }`.
- **Referral Entry (`tripgen.ai/i/{code}`):**
  - Lightweight route in `App.tsx` that displays a Modern Editorial "Text TripGen on WhatsApp" card with a pre-filled `https://wa.me/{number}?text=REF:{code}` button (`>= 44px`), letting the webhook credit the referrer and grant bonus daily trips.
- **Metrics Extension (`getGrowthMetrics`):**
  - Add `headlessGenerations`, `headlessPdfImports`, `headlessLinkedAccounts`, and `betaFeedbackCount` grouped by `source`.

### Firestore & Security Rules (`firestore.rules`)
- **`shared_trips/{tripId}`:** Unchanged client rules (`allow read: if true;`, writes via Admin SDK for headless). Native Firestore TTL enabled on `expiresAt` (30 days on unclaimed headless docs).
- **`whatsapp_sessions/{senderHash}`**, **`whatsapp_links/{senderHash}`**, **`beta_feedback/{docId}`**, **`rate_limits/{docId}`:** Admin SDK only (`allow read, write: if false;`).
- **`place_cache/{docId}`:** Automatically reused by `enrichDaySchedule`.

### Frontend (`App.tsx`, `components/SharedTripArrival.tsx`, `services/analyticsService.ts`)
- **`App.tsx`:** Add `sharedTripSource`, `pendingClaimTripId`, `pendingClaimToken` in React `useState`; handle `/i/{code}` referral landing card; wire `handleClaimSharedTrip()` + `linkHeadlessSender`.
- **`components/SharedTripArrival.tsx`:** Tailored Modern Editorial copy + **Claim & Edit This Trip** button for `headless_*` trips.
- **`services/analyticsService.ts`:** Add `headless_trip_claimed` and `referral_link_opened` events (no PII).

---

## 6. Cost, Abuse & Guardrails

| Risk | Mitigation |
| --- | --- |
| **Sender spam / API drain** | **2 free headless trips/day per sender** (`rate_limits/headless_{YYYY-MM-DD}_s_{senderHash}`), expandable via `/i/<code>` referrals. |
| **Global spend spike** | **100 headless trips/day global beta kill-switch** (`rate_limits/headless_global_{YYYY-MM-DD}`). |
| **Oversized / malicious PDFs** | Allow `application/pdf` and standard ticket image MIME types only, capped at **10 MB**, processed in memory only. |
| **Oversized / expensive trips** | Hard cap headless trips at **14 days** and **1 option**. |
| **Non-travel / prompt injection** | Intent classifier filters non-travel noise with a 2-line template reply (no itinerary/Places calls). |
| **Unclaimed storage bloat** | 30-day Firestore TTL on unclaimed `shared_trips.expiresAt`; 24h TTL on `whatsapp_sessions`. |
| **PII hygiene** | Never store raw phone numbers in Firestore or analytics; store `sha256` `senderHash` only. |

---

## 7. Success Metrics & Beta Rollout Plan

### Funnel Metrics
1. **Headless Requests Received** (total + % with PDF ticket attached)
2. **Headless Trips Generated** (success rate & latency; target `< 25s`)
3. **Link Open Rate:** `shared_trip_viewed` (`channel=headless_whatsapp`) ÷ Headless Trips Generated (Target: `>= 75%`)
4. **Claim & Auto-Sync Conversion:** `headless_trip_claimed` ÷ `shared_trip_viewed` (Target: `>= 25%`)
5. **Downstream Viral Share / Referral Rate:** `trip_shared` + `/i/{code}` activations (Target: `>= 20%`)
6. **In-Chat Feedback Captured:** Weekly count of qualitative tester notes logged in `beta_feedback`

### Rollout Plan
- **Week 1 (Meta Setup + Allowlist Beta):** Configure Meta WhatsApp Cloud API phone number, deploy `handleInboundWhatsApp` + `linkHeadlessSender` + `/trip/{id}` Claim flow behind `HEADLESS_ALLOWLIST`, onboard 10–20 friends from CEO's WhatsApp network.
- **Week 2 (Open Beta + Referrals):** Remove allowlist, launch `tripgen.ai/i/{code}` referral links, review funnel + `beta_feedback` notes in Weekly Scorecard.
- **Week 3+ (Phase 1B Gate):** If Claim Conversion `>= 20%`, activate Phase 1B (iMessage group chats via Sendblue/LoopMessage).
