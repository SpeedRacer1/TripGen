{\rtf1\ansi\ansicpg1252\cocoartf2868
\cocoatextscaling0\cocoaplatform0{\fonttbl\f0\fswiss\fcharset0 Helvetica;}
{\colortbl;\red255\green255\blue255;}
{\*\expandedcolortbl;;}
\margl1440\margr1440\vieww11520\viewh8400\viewkind0
\pard\tx720\tx1440\tx2160\tx2880\tx3600\tx4320\tx5040\tx5760\tx6480\tx7200\tx7920\tx8640\pardirnatural\partightenfactor0

\f0\fs24 \cf0 # TripGen \'96 Claude Code Project Instructions\
\
## Stack\
- React 18 + TypeScript + Vite\
- Tailwind CSS (custom theme: navy-900 #0a192f, parchment-200 #f5f0e1, gold-500 #d4af37)\
- Fonts: Playfair Display (serif headings), Lato (body)\
- Firebase Auth (compat SDK) + Firestore (modular SDK)\
- Gemini API: model `gemini-3-flash-preview`, thinkingBudget: 0, responseMimeType: application/json\
- Leaflet for maps, xlsx for export\
- Capacitor (appId: com.navigatorslog.app, webDir: dist, androidScheme: https)\
\
## Key Files\
- `App.tsx` \'97 global state, auth, routing (HOME | SAVED_LOGS | JOURNAL | ACCOUNT)\
- `services/geminiService.ts` \'97 Gemini prompt + JSON schema\
- `components/TripForm.tsx` \'97 trip input form\
- `components/ItineraryDisplay.tsx` \'97 itinerary output, Leaflet map, xlsx export, share modal\
- `components/JournalComponent.tsx` \'97 travel journal with photo + geolocation\
- `components/CompassBackground.tsx` \'97 decorative SVG background\
- `firebaseConfig.ts` \'97 Firebase init (mixed compat/modular \'97 see Known Issues)\
- `types.ts` \'97 all TypeScript interfaces\
\
## State Management\
React useState/useEffect only. No Redux or Zustand. All key state lives in App.tsx:\
currentUser, itinerary, savedTrips, journals, formData, userSettings, view.\
\
## Auth\
Firebase Auth compat SDK. Three methods: email/password, Google (signInWithPopup), anonymous (for shared trip reads).\
Anonymous users are guests \'97 no saved data. onAuthStateChanged drives user state.\
\
## Firestore Schema\
- `users/\{uid\}` \'97 \{ email, createdAt, savedTrips[], journals[], settings \}\
- `shared_trips/\{id\}` \'97 \{ formData, response, createdAt \} \'97 public read\
\
## Destination Constraint\
`Destination` is a fixed enum in `types.ts` (14 destinations). Adding a new destination requires editing the enum there.\
\
## UI Rules (non-negotiable)\
- NO `<form>` tags \'97 use onClick handlers only\
- NO localStorage or sessionStorage\
- All UI language uses nautical metaphors (Bridge, Logbook, Captain's Quarters, Voyage, etc.)\
- Mobile-first; all touch targets minimum 44px\
- safe-area-inset applied throughout\
- All new UI must match the Parchment & Compass theme\
\
## Trip Sharing\
Primary: Firestore shared_trips \uc0\u8594  `#trip=\{id\}` URL\
Fallback: Base64-encoded formData \uc0\u8594  `#share=\{data\}` URL (regenerates itinerary on load)\
\
## Known Issues (do not regress)\
1. **iOS Auth Blocker**: Firebase Web SDK `signInWithPopup` fails on Capacitor iOS due to `capacitor://` URL scheme conflict. Migration to `@capacitor-firebase/authentication` is in progress \'97 `@capacitor-firebase/authentication` and `@capacitor-firebase/app` are already installed.\
2. **SDK mix**: `firebaseConfig.ts` uses compat SDK for Auth and modular SDK for Firestore. This is intentional for now \'97 do not consolidate without a full migration plan.\
3. **savedTrips overwrite**: Delete operations rewrite the entire savedTrips array to Firestore. Acceptable for alpha.\
\
## Gemini Response Shape\
Returns `GeneratedResponse` with `options[]`. Each option has:\
- `tripTitle`, `summary`, `schedule[]` (morning/afternoon/evening with coordinates)\
- `travelTips`, `accommodations[]` (Budget/Mid-Range/Luxury), `resources[]`\
\
## isFirebaseConfigured Guard\
Always check `isFirebaseConfigured` from `firebaseConfig.ts` before any Firebase call.}