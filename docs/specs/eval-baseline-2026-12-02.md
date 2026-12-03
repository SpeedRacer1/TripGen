# TripGen Itinerary Quality Eval Scorecard

- **Run ID:** `2026-12-02T23-56-46`
- **Timestamp:** 2026-12-03T00:00:57.978Z
- **Endpoint:** `https://us-central1-gen-lang-client-0706051933.cloudfunctions.net/generateItineraryStream`
- **Auth Mode:** `firebase-user`
- **Cases Scored:** 15 / 15

## Aggregate Summary

| Metric | Value | Target Gate |
| :--- | :---: | :---: |
| Overall Pass / Warn / Fail | **8** / 1 / **6** | >= 80% Pass |
| Avg Google Places Verified Rate | **92.3%** | >= 85% |
| Zero-Duplicate Trips | **100.0%** | 100% |
| Geo-Coherence (No Hard Fails) | **73.3%** | >= 95% |

## Per-Case Results

| Case ID | Category | Overall | Verified % | Dups | Max Hop (km) | Pace % | TTFB / Total | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `single-tokyo-balanced` | single-city-classic | **WARN** | 100% | 0 | 12.1 | 100% | 6.7s / 18.3s | Day 3 (2027-04-07): Shinjuku Gyoen National Garden Blossom Exploration -> Kichijoji Neighb |
| `single-lisbon-cultural` | single-city-classic | **FAIL** | 100% | 0 | 26.7 | 100% | 4.2s / 14.4s | Day 2 (2027-05-15): Sea Kayaking & Cave Exploration along the Cascais Coast -> Seafood Fea |
| `multi-paris-rome` | multi-city-legs | **FAIL** | 0% | 0 | 0 | 0% | 3.8s / 16.8s | Missing dates (6): 2027-06-07, 2027-06-08, 2027-06-09, 2027-06-10, 2027-06-11, 2027-06-12 |
| `multi-kyoto-osaka-hakone` | multi-city-legs | **PASS** | 100% | 0 | 10.7 | 100% | 3.3s / 15.2s | OK |
| `constraint-family-toddler-barcelona` | hard-constraints | **PASS** | 100% | 0 | 3 | 100% | 4.1s / 17.5s | OK |
| `constraint-dietary-celiac-veg-florence` | hard-constraints | **PASS** | 92.9% | 0 | 5.3 | 100% | 3.8s / 12.8s | OK |
| `constraint-wheelchair-london` | hard-constraints | **FAIL** | 100% | 0 | 3.6 | 100% | 4.6s / 17.0s | Missing dates (1): 2027-07-14 |
| `constraint-seniors-vienna` | hard-constraints | **FAIL** | 100% | 0 | 16.2 | 100% | 2.4s / 9.1s | Day 2 (2027-09-19): Grand Imperial Carriage & Grounds Tour at Schönbrunn Palace -> Private |
| `constraint-solo-female-seoul` | hard-constraints | **PASS** | 100% | 0 | 10.1 | 100% | 10.1s / 21.6s | OK |
| `extreme-luxury-honeymoon-santorini` | budget-pace-extreme | **PASS** | 91.7% | 0 | 5.3 | 100% | 4.3s / 16.6s | OK |
| `extreme-budget-packed-bangkok` | budget-pace-extreme | **FAIL** | 100% | 0 | 19.4 | 100% | 3.2s / 14.4s | Day 2 (2027-02-11): Golden Mount (Wat Saket) Climb -> Muay Thai Training Session at Luktup |
| `seasonal-reykjavik-january` | seasonal-longtail | **FAIL** | 100% | 0 | 165.8 | 100% | 4.3s / 17.6s | Day 2 (2027-01-16): Reynisfjara Black Sand Beach & Skógafoss -> Dinner at Old Harbour Seaf |
| `longtail-oaxaca-mezcal-culture` | seasonal-longtail | **PASS** | 100% | 0 | 32.3 | 100% | 3.3s / 14.8s | OK |
| `refinement-kyoto-pinned-survival` | refinement-pinned | **PASS** | 100% | 0 | 9 | 100% | 5.0s / 9.6s | OK |
| `option2-distinctness-nyc` | option2-distinctness | **PASS** | 100% | 0 | 5 | 100% | 3.4s / 12.5s | OK |

## Detailed Failures & Warnings

### `single-tokyo-balanced` — Tokyo 4-Day Classic (Balanced / Mid-Range)
- **[WARN][geo]** Day 3 (2027-04-07): Shinjuku Gyoen National Garden Blossom Exploration -> Kichijoji Neighborhood Walk & Inokashira Park Swan Boats = 12.1 km

### `single-lisbon-cultural` — Lisbon 3-Day Cultural Weekend (Balanced / Mid-Range)
- **[FAIL][geo]** Day 2 (2027-05-15): Sea Kayaking & Cave Exploration along the Cascais Coast -> Seafood Feast at Marisqueira Azul & Belém Cultural Dash = 26.7 km (limit 12 km)
- **[FAIL][geo]** Day 3 (2027-05-16): Pena Palace Terraces & Return to LX Factory -> Farewell Craft Beer & Rooftop Dinner at PARK Bar = 22.7 km (limit 12 km)

### `multi-paris-rome` — Paris (3d) -> Rome (3d) Multi-City
- **[FAIL][schema]** Missing dates (6): 2027-06-07, 2027-06-08, 2027-06-09, 2027-06-10, 2027-06-11, 2027-06-12
- **[FAIL][places]** Zero activities generated

### `constraint-wheelchair-london` — Wheelchair / Low-Mobility Traveler in London
- **[FAIL][schema]** Missing dates (1): 2027-07-14

### `constraint-seniors-vienna` — Senior Travelers (70s) Classical Culture in Vienna
- **[FAIL][geo]** Day 2 (2027-09-19): Grand Imperial Carriage & Grounds Tour at Schönbrunn Palace -> Private Electric Boat Cruise on the Old Danube = 10.3 km (limit 10 km)
- **[FAIL][geo]** Day 4 (2027-09-21): Panoramic Lunch at Atmosphere Rooftop Lounge -> Departure Transfer to Vienna International Airport = 16.2 km (limit 10 km)

### `extreme-budget-packed-bangkok` — Packed Budget Backpacker in Bangkok
- **[FAIL][geo]** Day 2 (2027-02-11): Golden Mount (Wat Saket) Climb -> Muay Thai Training Session at Luktupfah Studio = 19.4 km (limit 18 km)
- **[WARN][geo]** Day 2 (2027-02-11): Muay Thai Training Session at Luktupfah Studio -> Lumphini Park Monitor Lizard Run = 15.4 km

### `seasonal-reykjavik-january` — Reykjavik & South Coast in January (Arctic Winter Stress Test)
- **[FAIL][geo]** Day 2 (2027-01-16): Reynisfjara Black Sand Beach & Skógafoss -> Dinner at Old Harbour Seafood & Northern Lights Bus Hunt = 165.8 km (limit 120 km)
