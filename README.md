# TripGen

**AI-powered multi-city travel itinerary planner** — live at [tripgen.ai](https://tripgen.ai).

TripGen turns a destination, date range, and travel style into a grounded, day-by-day multi-city itinerary with interactive maps, real venue details, activity swapping, booking import, and shareable trip links.

---

## Core Capabilities

- **Streaming Multi-City Planning:** Generates structured, day-by-day itineraries with progressive streaming (`generateItineraryStream`) and full generation (`generateItinerary`) powered by Gemini.
- **Real-World Venue Grounding:** Enriches recommendations with real-world venue metadata, coordinates, and details via the Google Places API (New), plotted on interactive Leaflet maps.
- **Live Customization & Booking Import:** Swap individual activities in place with AI context (`swapActivity`), add personal travel notes, and import flight/hotel booking confirmations directly into an itinerary (`parseBookingImport`).
- **Saved Trips & Travel Journal:** Persist trips, photos, and travel journals via Firebase Auth, Firestore, and Cloud Storage.
- **Sharing & Export:** Share public itinerary links (`/trip/{id}`) or export complete itineraries to Excel (`.xlsx`).
- **Mobile-First PWA:** Responsive web experience served on Google Cloud Run (`nginx:1.27-alpine`), with Capacitor scaffolding ready for iOS/Android.

---

## Architecture

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Leaflet, Motion, SheetJS (`xlsx`) |
| **Hosting** | Static SPA served by `nginx:1.27-alpine` on Google Cloud Run ([`Dockerfile`](Dockerfile), [`nginx.conf`](nginx.conf)) |
| **Backend** | Firebase Auth, Firestore, Cloud Storage, and Node 22 Cloud Functions v2 ([`functions/src/index.ts`](functions/src/index.ts), [`functions/src/places.ts`](functions/src/places.ts)) |
| **AI & Grounding** | `@google/genai` (Gemini) + Google Places API (New) |
| **AI-Native Workflow** | Multi-agent operating model & engineering guardrails in [`AGENTS.md`](AGENTS.md) and [`.agents/`](.agents/) |

### Cloud Functions (2nd Gen)
- `generateItineraryStream` — Streaming HTTP endpoint for progressive itinerary generation
- `generateItinerary` — Callable function for structured itinerary generation
- `swapActivity` — Context-aware replacement of a single activity slot
- `parseBookingImport` — Parses pasted booking confirmations into structured itinerary items

---

## Project Structure

```text
├── App.tsx                  # Root application shell & view routing
├── components/              # UI components (planner, itinerary, maps, journal, sharing)
├── services/                # Gemini, Firebase storage, trip persistence, analytics
├── functions/src/           # Firebase Cloud Functions v2 + Google Places grounding
├── scripts/                 # Smoke tests and operational tooling
├── docs/                    # Specs, PRDs, and architecture notes
├── AGENTS.md                # Engineering invariants & multi-agent operating guide
└── Dockerfile / nginx.conf  # Cloud Run production container
```

---

## Running Locally

### Prerequisites
- Node.js 22+
- npm

### Frontend
```bash
npm install
cp .env.example .env.local   # Add GEMINI_API_KEY if running local AI calls
npm run dev
```

### Verification
```bash
npm run lint    # TypeScript type-check (tsc --noEmit)
npm run build   # Production Vite bundle
```

### Cloud Functions
```bash
cd functions
npm install
npm run build
```
