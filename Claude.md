# TripGen – Project Instructions

## Stack
- React 18 + TypeScript + Vite
- Tailwind CSS compiled via Vite/PostCSS (`tailwind.config.js`, `index.css`; custom theme: `navy-900` #0a192f, `parchment-200` #f5f0e1, `gold-500` #d4af37)
- Fonts: Playfair Display (serif headings), Lato (body)
- Firebase Auth (compat SDK) + Firestore (modular SDK)
- Gemini API: model `gemini-3.6-flash`, `thinkingBudget: 0`, `responseMimeType: application/json`
- Leaflet for maps, `xlsx` for export
- Capacitor (`appId: com.tripgen.app`, `webDir: dist`, `androidScheme: https`)

## Key Files
- `App.tsx` — global state, auth, routing (`HOME | SAVED_LOGS | JOURNAL | ACCOUNT`)
- `services/geminiService.ts` — Gemini prompt + JSON schema
- `components/TripForm.tsx` — trip input form
- `components/ItineraryDisplay.tsx` — itinerary output, Leaflet map, xlsx export, share modal
- `components/JournalComponent.tsx` — travel journal with photo + geolocation
- `components/CompassBackground.tsx` — decorative SVG background
- `firebaseConfig.ts` — Firebase init (mixed compat/modular — see Known Issues)
- `types.ts` — all TypeScript interfaces

## State Management
React `useState`/`useEffect` only. No Redux or Zustand. All key state lives in `App.tsx`: `currentUser`, `itinerary`, `savedTrips`, `journals`, `formData`, `userSettings`, `view`.

## Auth
Firebase Auth compat SDK. Three methods: email/password, Google (`signInWithPopup`), anonymous (for shared trip reads). Anonymous users are guests — no saved data. `onAuthStateChanged` drives user state.

## Firestore Schema
- `users/{uid}` — `{ email, createdAt, savedTrips[], journals[], settings }` *(planned migration to `voyages`/`entries` subcollections + Firebase Storage in Phase 1B)*
- `shared_trips/{id}` — `{ formData, response, createdAt }` — public read

## Destination Constraint
`Destination` is currently a fixed enum in `types.ts` (18 destinations). Planned to move to free-text / Places Autocomplete in Phase 2.

## UI Rules (non-negotiable)
- NO `<form>` tags — use `onClick` handlers only
- NO `localStorage` or `sessionStorage`
- All UI language uses nautical metaphors (Bridge, Logbook, Captain's Quarters, Voyage, etc.)
- Mobile-first; all touch targets minimum 44px
- `safe-area-inset` applied throughout
- All new UI must match the Parchment & Compass theme

## Trip Sharing
- Primary: Firestore `shared_trips` -> `#trip={id}` URL
- Fallback: Base64-encoded `formData` -> `#share={data}` URL (regenerates itinerary on load)

## Known Issues (do not regress)
1. **iOS Auth Blocker**: Firebase Web SDK `signInWithPopup` fails on Capacitor iOS due to `capacitor://` URL scheme conflict. Migration to `@capacitor-firebase/authentication` is planned in Phase 1B.
2. **SDK mix**: `firebaseConfig.ts` uses compat SDK for Auth and modular SDK for Firestore. Consolidate during the Phase 1B auth migration.
3. **savedTrips overwrite**: Delete operations rewrite the entire `savedTrips` array to Firestore until migrated to subcollections in Phase 1B.

## Gemini Response Shape
Returns `GeneratedResponse` with `options[]`. Each option has:
- `tripTitle`, `summary`, `schedule[]` (morning/afternoon/evening with coordinates)
- `travelTips`, `accommodations[]` (Budget/Mid-Range/Luxury), `resources[]`

## `isFirebaseConfigured` Guard
Always check `isFirebaseConfigured` from `firebaseConfig.ts` before any Firebase call.