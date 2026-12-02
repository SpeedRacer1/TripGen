# Product Analytics Specification (v1 — Early Beta)

## Overview
TripGen v1 product analytics uses **Firebase Analytics (GA4)** (`measurementId: G-LSSYHE4HFJ`) behind a thin, vendor-agnostic wrapper at `services/analyticsService.ts`.

## Architecture & Invariants
- **Single wrapper:** All UI components call `trackEvent(eventName, params?)` from `services/analyticsService.ts`. No component imports `firebase/analytics` directly, making future vendor migration or dual-writing trivial.
- **Guarded initialization:** `getAnalytics(app)` is lazily initialized only when `isFirebaseConfigured` is `true`, `isSupported()` resolves `true`, and the app is not running on `localhost`/`127.0.0.1` (preventing local dev and `--skip-generation` smoke tests from polluting production GA4).
- **No `localStorage` / `sessionStorage`:** App code does not read or write browser storage.
- **Zero PII:** Event parameters must never contain emails, user names, free-text prompts, or raw destination strings.
- **Fail-safe:** Analytics errors are swallowed silently so tracking never blocks or degrades user flows.

## v1 Core Beta Funnel Events

| # | Event Name | Trigger | Parameters |
|---|---|---|---|
| 1 | `trip_form_started` | User first enters a destination or selects dates in `TripForm` (fired once per form session) | _(none)_ |
| 2 | `trip_generation_started` | User submits `TripForm` to generate an itinerary | `mode`, `pace`, `budget`, `day_count`, `traveler_count` |
| 3 | `trip_generation_completed` | Itinerary streaming/generation succeeds | `latency_ms`, `day_count`, `is_signed_in` |
| 4 | `trip_generation_failed` | Itinerary generation throws an error | `error_type` |
| 5 | `itinerary_option2_generated` | Alternate Option 2 itinerary generation succeeds | _(none)_ |
| 6 | `trip_saved` | Signed-in user saves a trip to **My Trips** | _(none)_ |
| 7 | `trip_shared` | User generates or dispatches a shareable `/trip/{id}` (or fallback `#share=`) link | `channel` (`link_created` \| `legacy_hash` \| `copy` \| `summary` \| `whatsapp` \| `sms` \| `email` \| `native`) |
| 8 | `shared_trip_viewed` | Recipient successfully loads a shared trip from `/trip/{id}`, `?trip=`, `#trip=`, or `#share=` | `channel` *(from `utm_medium`, if present)* |
| 9 | `trip_exported` | User downloads an Excel (`.xlsx`) export from `ItineraryDisplay` | _(none)_ |
| 10 | `auth_completed` | User completes email login, email registration, or Google sign-in | `method` (`email` \| `google`), `mode` (`login` \| `register`) |
| 11 | `sample_route_selected` | User taps a curated Passport Stamp starter route in `TripForm` | `source` (`passport_stamp`) |
| 12 | `sample_preview_opened` | User taps **Explore a live sample** in `TripForm` to preview the verified Tokyo & Kyoto itinerary | _(none)_ |
| 13 | `shared_trip_remixed` | Shared-link recipient taps **Remix Trip** from `SharedTripArrival` to load the route into the planner | _(none)_ |
