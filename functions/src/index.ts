import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { GoogleGenAI, Type } from "@google/genai";
import * as crypto from "crypto";
import {
  ActivityDetail,
  DaySchedule,
  enrichActivities,
  enrichDaySchedule,
} from "./places";

initializeApp();
const db = getFirestore();
const adminAuth = getAuth();

const geminiApiKey = defineSecret("GEMINI_API_KEY");
const googlePlacesApiKey = defineSecret("GOOGLE_PLACES_API_KEY");

const GUEST_DAILY_LIMIT = 5;
const USER_DAILY_LIMIT = 15;
const GUEST_SWAP_DAILY_LIMIT = 6;
const USER_SWAP_DAILY_LIMIT = 60;
const GUEST_IMPORT_DAILY_LIMIT = 10;
const USER_IMPORT_DAILY_LIMIT = 40;

/**
 * Allows trusted internal growth/QA agents to bypass rate limits when
 * TRIPGEN_AGENT_KEY is configured in the Cloud Function environment and
 * supplied via the X-TripGen-Agent-Key request header.
 */
function isAgentBypassRequest(headerVal: string | string[] | undefined): boolean {
  const expected = process.env.TRIPGEN_AGENT_KEY?.trim();
  if (!expected) return false;
  const provided = (Array.isArray(headerVal) ? headerVal[0] : headerVal)?.trim();
  if (!provided || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

import { createWhatsAppHandlers } from "./whatsapp";

export interface TripLeg {
  destination: string;
  days: number;
  startDate?: string;
  endDate?: string;
}

export interface BookingImportAttachment {
  name?: string;
  mimeType: string;
  base64Data: string;
}

export interface ParsedBookingImportResult {
  destination: string;
  legs: TripLeg[];
  startDate?: string;
  endDate?: string;
  travelerCount?: number;
  notesSummary?: string;
  detectedItems: string[];
}

export interface GeneratedItineraryOption {
  tripTitle: string;
  summary: string;
  schedule?: DaySchedule[];
  [key: string]: unknown;
}

interface ParseBookingImportRequest {
  attachments?: BookingImportAttachment[];
  rawText?: string;
}

interface TravelerAgeGroups {
  adults: number;
  seniors: number;
  teens: number;
  kids: number;
  toddlers: number;
}

interface TravelerInfo {
  count: number;
  ages: string;
  ageGroups?: TravelerAgeGroups;
}

export interface TripFormData {
  destination: string;
  legs?: TripLeg[];
  startDate: string;
  endDate: string;
  arrivalTime?: "Morning" | "Afternoon" | "Evening";
  departureTime?: "Morning" | "Afternoon" | "Evening";
  travelers: TravelerInfo;
  mode: string;
  pace?: string;
  budget?: string;
  preferences: string;
}

interface GenerateItineraryRequest {
  formData: TripFormData;
  refinementInstructions?: string;
  previousItinerary?: unknown;
  optionNumber?: 1 | 2;
  existingOptionContext?: {
    tripTitle: string;
    summary: string;
    activityTitles?: string[];
  };
}

interface SwapActivityRequest {
  destination: string;
  pace?: string;
  budget?: string;
  mode?: string;
  preferences?: string;
  dayLabel: string;
  date: string;
  period: "morning" | "afternoon" | "evening";
  currentActivity: ActivityDetail;
  dayActivities?: Array<{ title: string; location: string; pinned?: boolean }>;
  otherTripTitles?: string[];
  userNote?: string;
}

function getPlacesApiKey(): string | null {
  try {
    const raw = (
      googlePlacesApiKey.value() ||
      process.env.GOOGLE_PLACES_API_KEY ||
      ""
    ).trim();
    if (
      !raw ||
      raw.toLowerCase() === "none" ||
      raw.toLowerCase() === "disabled" ||
      raw.toLowerCase() === "unset"
    ) {
      return null;
    }
    return raw;
  } catch {
    const envVal = (process.env.GOOGLE_PLACES_API_KEY || "").trim();
    if (
      !envVal ||
      envVal.toLowerCase() === "none" ||
      envVal.toLowerCase() === "disabled"
    ) {
      return null;
    }
    return envVal;
  }
}

function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function hashIdentifier(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

async function enforceRateLimit(
  uid: string | undefined,
  isAnonymous: boolean,
  clientIp: string,
  action: "generate" | "swap" | "import" = "generate"
): Promise<void> {
  const isSignedIn = Boolean(uid && !isAnonymous);
  const limit =
    action === "swap"
      ? isSignedIn
        ? USER_SWAP_DAILY_LIMIT
        : GUEST_SWAP_DAILY_LIMIT
      : action === "import"
        ? isSignedIn
          ? USER_IMPORT_DAILY_LIMIT
          : GUEST_IMPORT_DAILY_LIMIT
        : isSignedIn
          ? USER_DAILY_LIMIT
          : GUEST_DAILY_LIMIT;
  const actorKey = isSignedIn ? `u_${uid}` : `ip_${hashIdentifier(clientIp)}`;
  const prefix = action === "generate" ? "" : `${action}_`;
  const docId = `${prefix}${getTodayUtcKey()}_${actorKey}`;
  const ref = db.collection("rate_limits").doc(docId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const currentCount = snap.exists ? (snap.data()?.count as number) || 0 : 0;

    if (currentCount >= limit) {
      if (!isSignedIn) {
        throw new HttpsError(
          "resource-exhausted",
          action === "swap"
            ? "You've reached today's guest swap preview limit — sign in free to keep customizing your itinerary!"
            : action === "import"
              ? "You've reached today's guest import preview limit — sign in free to keep importing trips!"
              : "You've completed your free guest preview trips for today — sign in free to unlock more planning and save your itineraries!"
        );
      }
      throw new HttpsError(
        "resource-exhausted",
        action === "swap"
          ? "Daily activity swap limit reached. Please try again tomorrow."
          : action === "import"
            ? "Daily booking import limit reached. Please try again tomorrow."
            : "Daily itinerary generation limit reached. Please try again tomorrow."
      );
    }

    tx.set(
      ref,
      {
        count: FieldValue.increment(1),
        updatedAt: Date.now(),
        actorType: isSignedIn ? "user" : "guest",
        action,
      },
      { merge: true }
    );
  });
}

interface UserGeoInfo {
  country: string;
  countryCode: string;
  city: string;
}

const geoCache = new Map<string, UserGeoInfo>();

function isPrivateOrUnknownIp(ip: string): boolean {
  if (!ip || ip === "unknown" || ip === "::1" || ip === "127.0.0.1") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("fe80:")) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

async function resolveUserGeo(
  headers: Record<string, string | string[] | undefined>,
  clientIp: string
): Promise<UserGeoInfo> {
  const firstHeader = (key: string): string => {
    const v = headers[key];
    return (Array.isArray(v) ? v[0] : v || "").trim();
  };

  const hdrCountry =
    firstHeader("x-appengine-country") ||
    firstHeader("cf-ipcountry") ||
    firstHeader("x-vercel-ip-country");
  const hdrCity =
    firstHeader("x-appengine-city") || firstHeader("x-vercel-ip-city");

  if (hdrCountry && hdrCountry !== "ZZ" && hdrCity) {
    return {
      country: hdrCountry,
      countryCode: hdrCountry.length === 2 ? hdrCountry.toUpperCase() : "",
      city: decodeURIComponent(hdrCity),
    };
  }

  if (!isPrivateOrUnknownIp(clientIp)) {
    const cached = geoCache.get(clientIp);
    if (cached) return cached;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const resp = await fetch(
        `https://ipwho.is/${encodeURIComponent(clientIp)}?fields=success,country,country_code,city`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (resp.ok) {
        const json = (await resp.json()) as {
          success?: boolean;
          country?: string;
          country_code?: string;
          city?: string;
        };
        if (json.success && (json.country || json.city)) {
          const resolved: UserGeoInfo = {
            country: json.country || hdrCountry || "Unknown",
            countryCode: (json.country_code || "").toUpperCase(),
            city: json.city || hdrCity || "Unknown",
          };
          if (geoCache.size >= 500) {
            const firstKey = geoCache.keys().next().value;
            if (firstKey) geoCache.delete(firstKey);
          }
          geoCache.set(clientIp, resolved);
          return resolved;
        }
      }
    } catch {
      // Non-blocking geo lookup; fall back to headers or Unknown
    }
  }

  return {
    country: hdrCountry && hdrCountry !== "ZZ" ? hdrCountry : "Unknown",
    countryCode:
      hdrCountry && hdrCountry !== "ZZ" && hdrCountry.length === 2
        ? hdrCountry.toUpperCase()
        : "",
    city: hdrCity ? decodeURIComponent(hdrCity) : "Unknown",
  };
}

async function recordTripGeneration(params: {
  destination: string;
  dayCount?: number;
  source: "web" | "headless_whatsapp";
  actorType: "user" | "guest" | "whatsapp";
  headers?: Record<string, string | string[] | undefined>;
  clientIp?: string;
}): Promise<void> {
  try {
    const geo =
      params.headers && params.clientIp
        ? await resolveUserGeo(params.headers, params.clientIp)
        : { country: "Unknown", countryCode: "", city: "Unknown" };
    await db.collection("trip_generations").add({
      createdAt: Date.now(),
      destination: String(params.destination || "Unknown").slice(0, 120),
      dayCount: typeof params.dayCount === "number" ? params.dayCount : null,
      source: params.source,
      actorType: params.actorType,
      country: geo.country,
      countryCode: geo.countryCode,
      city: geo.city,
    });
  } catch (err) {
    console.warn("recordTripGeneration failed (non-fatal):", err);
  }
}

function getPaceGuidance(pace: string): string {
  switch (pace) {
    case "Relaxed":
      return "Relaxed (3 stops/day — 1 unhurried highlight per time slot with extra café, scenic, or leisure breathing room; ~4–5 hours of scheduled activities/day; max 1 heavy half-day anchor per day)";
    case "Packed":
      return "Packed (4–5 stops/day — energetic 9 AM–9 PM rhythm maximizing must-see landmarks, ~7–8.5 hours of scheduled activity durations/day so transit and queues stay within 9–10.5 hours door-to-door. Put 2 stops in a slot ONLY when at least one is quick/adjacent like a 30–60 min walk, market, or meal. NEVER cram two heavy half-day anchors—such as Statue of Liberty/ferries, major museums like the Met/Louvre, Broadway shows, theme parks, or university tours—into the same slot, NEVER exceed 2 heavy anchors in one day, and NEVER schedule two major museums or two observation decks on the same day)";
    case "Balanced":
    default:
      return "Balanced (3–4 stops/day — 1 anchor per time slot plus at most 1 light pairing/meal, covering flagship sights with smooth transitions and natural downtime; ~5.5–7 hours of scheduled activities/day; max 1 heavy half-day anchor per day)";
  }
}

function getBudgetGuidance(budget: string): string {
  switch (budget) {
    case "Budget":
      return "Budget (prioritize free/low-cost sights, authentic street food, casual local eateries, and public transit)";
    case "Luxury":
      return "Luxury (highlight fine dining, exclusive/private experiences, scenic lounges, and seamless transfers)";
    case "Mid-Range":
    default:
      return "Mid-Range (balance iconic paid sights with great local restaurants, boutique charm, and convenient transit)";
  }
}

interface ExpectedDay {
  dayNumber: number;
  dayLabel: string;
  date: string;
}

function buildExpectedDays(startDate?: string, endDate?: string): ExpectedDay[] {
  if (!startDate || !endDate) return [];
  const sMatch = startDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const eMatch = endDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!sMatch || !eMatch) return [];
  const startUtc = Date.UTC(Number(sMatch[1]), Number(sMatch[2]) - 1, Number(sMatch[3]));
  const endUtc = Date.UTC(Number(eMatch[1]), Number(eMatch[2]) - 1, Number(eMatch[3]));
  if (Number.isNaN(startUtc) || Number.isNaN(endUtc) || endUtc < startUtc) return [];
  const totalDays = Math.min(Math.floor((endUtc - startUtc) / 86_400_000) + 1, 30);
  const days: ExpectedDay[] = [];
  for (let i = 0; i < totalDays; i++) {
    const dt = new Date(startUtc + i * 86_400_000);
    const iso = dt.toISOString().slice(0, 10);
    days.push({ dayNumber: i + 1, dayLabel: `Day ${i + 1}`, date: iso });
  }
  return days;
}

function resolveDestinationForDay(
  formData: TripFormData,
  dayDate?: string,
  dayLabel?: string
): string {
  const fallback = (formData.destination || "").trim();
  const validLegs = Array.isArray(formData.legs)
    ? formData.legs.filter(
        (l) => l && typeof l.destination === "string" && l.destination.trim() && l.days > 0
      )
    : [];
  if (validLegs.length <= 1) return fallback;

  const iso = (dayDate || "").trim();
  if (iso) {
    for (const leg of validLegs) {
      if (leg.startDate && leg.endDate && iso >= leg.startDate && iso <= leg.endDate) {
        return leg.destination.trim();
      }
    }
  }

  const m = (dayLabel || "").match(/(\d+)/);
  if (m) {
    const dayNum = Number(m[1]);
    let acc = 0;
    for (const leg of validLegs) {
      acc += leg.days;
      if (dayNum <= acc) return leg.destination.trim();
    }
  }

  return fallback;
}

function buildSingleOptionPrompt(
  formData: TripFormData,
  optionNumber: 1 | 2,
  refinementInstructions?: string,
  previousItinerary?: unknown,
  existingOptionContext?: {
    tripTitle: string;
    summary: string;
    activityTitles?: string[];
  },
  ndjsonMode = false
): string {
  const destination = formData.destination.trim();
  const pace = formData.pace || "Balanced";
  const budget = formData.budget || "Mid-Range";
  const mode = formData.mode || "A Good Mix";
  const expectedDays = buildExpectedDays(formData.startDate, formData.endDate);
  const validLegs = Array.isArray(formData.legs)
    ? formData.legs.filter((l) => l && typeof l.destination === "string" && l.destination.trim() && l.days > 0)
    : [];

  const legsSection =
    validLegs.length > 1
      ? `\nMULTI-CITY LEG ALLOCATION (STRICT — FOLLOW EXACT DAY COUNTS & DATES):\n${validLegs
          .map((leg, idx) => {
            const range =
              leg.startDate && leg.endDate ? ` (${leg.startDate} to ${leg.endDate})` : "";
            return `- Leg ${idx + 1}: ${leg.destination.trim()} — ${leg.days} day(s)${range}`;
          })
          .join("\n")}\nOn EVERY transition day between cities, "mainTransport" MUST specify exact departure station/airport -> arrival station/airport, train/line/carrier name, and approximate travel time (e.g., "Tokaido Shinkansen (Nozomi/Hikari) from Tokyo Station or Shinagawa Station to Kyoto Station, ~2h 15m"), and reduce that day's activities to account for transit.\n`
      : "";

  const expectedDaysLine =
    expectedDays.length > 0
      ? `\n- Required Days (${expectedDays.length} days total — emit EVERY SINGLE DAY without skipping any): ${expectedDays
          .map((d) => `${d.dayLabel} (${d.date})`)
          .join(", ")}`
      : "";

  let prompt = `
Create 1 thorough, refined travel itinerary option (Option ${optionNumber}) for a trip to ${destination}.
Use warm, magazine-grade editorial travel copy tailored strictly to the traveler's style and preferences — never force adventure/hiking/kayaking activities unless the traveler asks for them, avoid nautical clichés ("voyage", "chart your course", "captain", "logbook", "bridge"), and NEVER include the literal phrase "Modern Editorial" in tripTitle or summary.

Trip Details:
- Destination / Route: ${destination} (if multiple cities or a region are listed, plan a logical geographic progression and specify exact station-to-station or airport-to-airport inter-city transport with carrier/line and duration in mainTransport on transition days)
- Dates: ${formData.startDate} to ${formData.endDate}${expectedDaysLine}
- Day 1 Arrival Window: ${formData.arrivalTime || "Morning"}
- Final Day Departure Window: ${formData.departureTime || "Evening"}
- Travelers: ${formData.travelers?.count ?? 1} person(s), Ages / Breakdown: ${formData.travelers?.ages ?? "Adults (18–64)"}
- Travel Style / Mode: ${mode}
- Travel Pace: ${getPaceGuidance(pace)}
- Budget Tier: ${getBudgetGuidance(budget)}
- Specific Likes/Dislikes (Travel Notes): ${formData.preferences || "None specified"}
${legsSection}

CRITICAL REQUIREMENTS:
1. Split EACH full day into Morning, Afternoon, and Evening activities without skipping any date between ${formData.startDate} and ${formData.endDate}. RESPECT ARRIVAL & DEPARTURE WINDOWS:
   - If Day 1 Arrival Window is "Afternoon", leave Day 1 "morning" as an empty array [] and start activities in the Afternoon.
   - If Day 1 Arrival Window is "Evening", leave Day 1 "morning" and "afternoon" as empty arrays [] and schedule only a relaxed Evening check-in stroll / dinner.
   - If Final Day Departure Window is "Morning", schedule only a light Morning breakfast/transfer and leave "afternoon" and "evening" as empty arrays [].
   - If Final Day Departure Window is "Afternoon", leave Final Day "evening" as an empty array [].
   Follow the requested Travel Style (${mode}), Travel Pace, and Budget Tier strictly.
2. ONE SPECIFIC VENUE PER ACTIVITY: Use a single, real, searchable landmark, museum, park, neighborhood, or restaurant name in "title" (e.g., "Blue Lagoon" or "Clube de Fado") and the neighborhood + city in "location". NEVER combine two different venues or transit + attraction into a single activity title (no "X & Y" compound titles).
3. MUST-SEE ANCHOR COVERAGE & TRAVEL NOTES FULFILLMENT: For Option 1 (unless Travel Notes explicitly request off-the-beaten-path only), anchor the itinerary on the destination's iconic flagship landmarks proportional to trip length (e.g., Shibuya Crossing, Senso-ji, and Meiji Shrine in Tokyo; Fushimi Inari and Kiyomizu-dera in Kyoto; Statue of Liberty, 9/11 Memorial, Central Park, and Broadway/Times Square in NYC). Explicitly fulfill EVERY concrete request in Travel Notes (such as specific museums, university tours, Broadway shows, Pokémon/anime spots, sumo, or dietary/accessibility needs).
4. PER-STOP ESTIMATED DURATION, REALISTIC TIME BUDGETS & CATEGORY VARIETY: For EVERY activity, include a concise, realistic "estimatedDuration" (e.g., "45 min", "1.5 hours", "2–3 hours", "3–4 hours") so travelers know how long to spend before heading to the next stop. Ensure combined activity durations + transit realistically fit inside Morning (3–4 hrs), Afternoon (4–5 hrs), and Evening (3–4 hrs). Heavy half-day anchors (3–5 hr ferry/island tours, major museums, Broadway shows, campus tours, theme parks) should take their full slot—never stack impossible combinations in one day even on Packed pace. Never schedule two major art/history museums on the same day, and cap paid observation decks at 1–2 per trip (never 2 on the same day).
5. STATION-TO-STATION INTER-CITY TRANSIT: Whenever the route changes cities (via legs or multi-city destination), "mainTransport" on the transition day MUST name the exact origin station/airport, destination station/airport, line/train/carrier, and travel duration (e.g., "Tokaido Shinkansen from Tokyo Station or Shinagawa Station to Kyoto Station, ~2h 15m" or "High-speed Frecciarossa train from Roma Termini to Firenze Santa Maria Novella, ~1h 35m").
6. LOCAL CULTURAL, OPENING-HOURS & AGE-COHORT CALIBRATION:
   - Actively tailor venues, walking intensity, and evening energy to the traveler ages:
     * Seniors (65+): Prioritize step-free/low-gradient routing, seated cultural experiences, scenic drives/cruises/rail, comfortable transit over long hikes, earlier dinners, and afternoon rest buffers; avoid late-night clubbing or strenuous climbs unless explicitly requested.
     * Young Adults (18–30): Lean into energetic neighborhoods, lively dining, rooftop/speakeasy/nightlife options, trendy food halls, and active exploration.
     * Large Multi-Generational Groups (6+): Favor spacious, reservable group-friendly restaurants, flexible open-air anchors, and private/charter transit tips in travelTips.
   - Respect real-world opening and closing hours: never schedule daytime-only parks, wildlife/monkey parks, temples that close at dusk, or morning markets in the Evening slot. Keep Day 1 arrival airport consistent between mainTransport and Day 1 activities (e.g., do not pair Narita Express with a Haneda Airport stop).
   - Respect local dining hours: do NOT schedule early 5:30–7:00 PM sit-down dinners or tapas in late-dining cultures (Spain, Italy, Argentina, Greece, etc., where kitchens open at 8:00 PM+). When traveling with toddlers/young children in late-dining countries, explicitly note local dinner hours and suggest bakeries, markets, cafés, or apartment/hotel meals for early dinners.
   - For toddlers/young kids, avoid tiny crowded tourist-ringed plazas or crowded exterior-only shopping boulevards as multi-hour stops; favor car-free/open spaces, parks, beaches, and interactive museums.
   - For family or long-haul trips, keep Day 1 arrival flexible (unscheduled neighborhood stroll, quiet terrace, nap/jet-lag buffer) instead of rigid back-to-back afternoon blocks.
   - When traveling with toddlers, strollers, seniors, or mobility needs, include specific step-free/stroller transit caveats (e.g., non-adapted metro stations) in travelTips.
7. TIGHT NEIGHBORHOOD CLUSTERING: Cluster each day's Morning, Afternoon, and Evening stops within the same or adjacent neighborhoods so consecutive stops are a short walk or quick transit ride apart. Avoid cross-city zig-zagging or unnecessary distant day trips unless explicitly requested.
8. ZERO DUPLICATES: Never repeat the same venue, landmark, or restaurant across different days.
9. Provide accurate Latitude and Longitude (numbers) for EVERY activity.
10. Recommend 3 specific accommodations (1 Budget, 1 Mid-Range, 1 Luxury) tailored to this route, highlighting options that fit the ${budget} tier.
11. Generate 3-4 distinct community/official links (Reddit search URL, TripAdvisor forum search URL, official tourism board).
12. Include weather expectations with average temperatures in BOTH Celsius and Fahrenheit.
`;

  if (optionNumber === 2 && existingOptionContext) {
    const avoidList =
      Array.isArray(existingOptionContext.activityTitles) &&
      existingOptionContext.activityTitles.length > 0
        ? `\nDO NOT REPEAT these Option 1 places: ${existingOptionContext.activityTitles.slice(0, 40).join("; ")}.`
        : "";
    prompt += `
ALTERNATIVE OPTION REQUIREMENT:
The user already has Option 1 titled "${existingOptionContext.tripTitle}" (${existingOptionContext.summary}).${avoidList}
Make Option 2 a DISTINCTLY DIFFERENT itinerary with different neighborhoods, activities, routing, and vibe while still fitting the trip details, mode (${mode}), pace (${pace}), and budget (${budget}).
`;
  }

  if (refinementInstructions) {
    prompt += `
REFINEMENT INSTRUCTIONS:
Adjust the previous itinerary strictly according to this user feedback while keeping what already works well:
"${refinementInstructions}"
IMPORTANT: Any activity in the previous itinerary marked "pinned": true is a user favorite—KEEP those pinned activities intact in their time slots unless the user explicitly asks to remove them.
`;
    if (previousItinerary) {
      prompt += `
PREVIOUS ITINERARY (JSON):
${JSON.stringify(previousItinerary)}
`;
    }
  }

  if (ndjsonMode) {
    prompt += `
OUTPUT FORMAT (STRICT NDJSON — ONE SINGLE-LINE JSON OBJECT PER LINE, NO MARKDOWN FENCES, NO EXTRA TEXT):
Emit lines in this EXACT order so the UI can stream progressively:

Line 1 (overview + travelTips):
{"type":"overview","tripTitle":"...","summary":"...","travelTips":{"weatherExpectations":"...","whatToPack":["..."],"typicalPricing":"...","languageAndEtiquette":"...","moneySavingTips":"...","foodAndDrink":"..."}}

Lines 2..N (one line per day of the trip, in chronological order):
{"type":"day","day":{"date":"YYYY-MM-DD","day":"Day 1","mainTransport":"...","morning":[{"title":"...","description":"...","location":"...","estimatedDuration":"1.5–2 hours","coordinates":{"lat":0.0,"lng":0.0},"link":"https://..."}],"afternoon":[...],"evening":[...]}}

Next line (accommodations):
{"type":"accommodations","accommodations":[{"name":"...","type":"Budget","description":"...","estimatedCost":"..."},{"name":"...","type":"Mid-Range","description":"...","estimatedCost":"..."},{"name":"...","type":"Luxury","description":"...","estimatedCost":"..."}]}

Final line (resources):
{"type":"resources","resources":[{"title":"...","url":"https://...","source":"Reddit"},{"title":"...","url":"https://...","source":"TripAdvisor"},{"title":"...","url":"https://...","source":"Official"}]}

Every line MUST be valid single-line JSON with no line breaks inside a JSON object. Do NOT wrap in \`\`\`json or arrays.
`;
  }

  return prompt;
}

const activityItemSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    location: { type: Type.STRING },
    estimatedDuration: {
      type: Type.STRING,
      description:
        "Realistic suggested time to spend at this stop before heading to the next (e.g. '45 min', '1.5 hours', '2–3 hours').",
    },
    coordinates: {
      type: Type.OBJECT,
      properties: {
        lat: { type: Type.NUMBER },
        lng: { type: Type.NUMBER },
      },
      required: ["lat", "lng"],
    },
    link: { type: Type.STRING },
  },
  required: ["title", "description", "location", "estimatedDuration", "link", "coordinates"],
};

const swapAlternativesResponseSchema = {
  type: Type.OBJECT,
  properties: {
    alternatives: {
      type: Type.ARRAY,
      items: activityItemSchema,
    },
  },
  required: ["alternatives"],
};

const singleOptionResponseSchema = {
  type: Type.OBJECT,
  properties: {
    options: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          tripTitle: { type: Type.STRING },
          summary: { type: Type.STRING },
          travelTips: {
            type: Type.OBJECT,
            properties: {
              weatherExpectations: {
                type: Type.STRING,
                description:
                  "Typical weather for this time of year. INCLUDE average temperature in BOTH Celsius and Fahrenheit.",
              },
              whatToPack: { type: Type.ARRAY, items: { type: Type.STRING } },
              typicalPricing: {
                type: Type.STRING,
                description: "Cost of meals, transport, etc.",
              },
              languageAndEtiquette: { type: Type.STRING },
              moneySavingTips: { type: Type.STRING },
              foodAndDrink: {
                type: Type.STRING,
                description: "Must try foods and typical drink options.",
              },
            },
            required: [
              "weatherExpectations",
              "whatToPack",
              "typicalPricing",
              "languageAndEtiquette",
              "moneySavingTips",
              "foodAndDrink",
            ],
          },
          accommodations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                type: { type: Type.STRING, enum: ["Budget", "Mid-Range", "Luxury"] },
                description: { type: Type.STRING },
                estimatedCost: { type: Type.STRING },
              },
              required: ["name", "type", "description", "estimatedCost"],
            },
          },
          resources: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: "e.g. 'Reddit: Tips for Kyoto'",
                },
                url: { type: Type.STRING },
                source: {
                  type: Type.STRING,
                  enum: ["Reddit", "TripAdvisor", "Blog", "Official"],
                },
              },
              required: ["title", "url", "source"],
            },
          },
          schedule: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                date: { type: Type.STRING },
                day: { type: Type.STRING },
                mainTransport: {
                  type: Type.STRING,
                  description: "Major travel details for the day, if any.",
                },
                morning: { type: Type.ARRAY, items: activityItemSchema },
                afternoon: { type: Type.ARRAY, items: activityItemSchema },
                evening: { type: Type.ARRAY, items: activityItemSchema },
              },
              required: ["date", "day", "morning", "afternoon", "evening"],
            },
          },
        },
        required: [
          "tripTitle",
          "summary",
          "schedule",
          "travelTips",
          "accommodations",
          "resources",
        ],
      },
    },
  },
  required: ["options"],
};

const missingDaysResponseSchema = {
  type: Type.OBJECT,
  properties: {
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          date: { type: Type.STRING },
          day: { type: Type.STRING },
          mainTransport: { type: Type.STRING },
          morning: { type: Type.ARRAY, items: activityItemSchema },
          afternoon: { type: Type.ARRAY, items: activityItemSchema },
          evening: { type: Type.ARRAY, items: activityItemSchema },
        },
        required: ["date", "day", "morning", "afternoon", "evening"],
      },
    },
  },
  required: ["days"],
};

function sanitizeJsonStringControls(raw: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
  const sanitized = sanitizeJsonStringControls(raw.trim());
  try {
    return JSON.parse(sanitized) as Record<string, unknown>;
  } catch {
    // Attempt minor repair for trailing commas before } or ]
    try {
      const repaired = sanitized.replace(/,\s*([}\]])/g, "$1");
      return JSON.parse(repaired) as Record<string, unknown>;
    } catch (err) {
      console.warn("Dropped unparseable NDJSON object:", raw.slice(0, 200), err);
      return null;
    }
  }
}

/**
 * Extracts all complete top-level `{ ... }` JSON objects from a streaming text buffer,
 * handling multi-line objects and literal newlines inside string values.
 */
function extractJsonObjects(buffer: string): {
  objects: Record<string, unknown>[];
  remainder: string;
} {
  const objects: Record<string, unknown>[] = [];
  let inString = false;
  let escaped = false;
  let depth = 0;
  let startIdx = -1;
  let lastConsumed = 0;

  for (let i = 0; i < buffer.length; i++) {
    const ch = buffer[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      if (depth === 0) startIdx = i;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && startIdx !== -1) {
          const rawObj = buffer.slice(startIdx, i + 1);
          const parsed = tryParseJsonObject(rawObj);
          if (parsed && typeof parsed.type === "string") {
            objects.push(parsed);
          }
          startIdx = -1;
          lastConsumed = i + 1;
        }
      }
    }
  }

  const remainder =
    startIdx !== -1 ? buffer.slice(startIdx) : buffer.slice(lastConsumed);
  return { objects, remainder };
}

/**
 * Streaming SSE endpoint with server-side cached Google Places API (New) grounding.
 */
export const generateItineraryStream = onRequest(
  {
    cors: true,
    secrets: [geminiApiKey, googlePlacesApiKey],
    timeoutSeconds: 180,
    memory: "512MiB",
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    const data = req.body as GenerateItineraryRequest | undefined;
    if (!data?.formData) {
      res.status(400).json({ error: "Missing trip formData." });
      return;
    }

    const {
      formData,
      refinementInstructions,
      previousItinerary,
      optionNumber = 1,
      existingOptionContext,
    } = data;

    if (!formData.destination?.trim() || !formData.startDate || !formData.endDate) {
      res
        .status(400)
        .json({ error: "Destination, startDate, and endDate are required." });
      return;
    }

    // Verify optional Firebase Auth Bearer token
    let uid: string | undefined;
    let isAnonymous = false;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const idToken = authHeader.slice(7).trim();
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        uid = decoded.uid;
        isAnonymous = decoded.firebase?.sign_in_provider === "anonymous";
      } catch {
        // Invalid/expired token treated as guest
      }
    }

    const forwardedFor = req.headers["x-forwarded-for"];
    const clientIp =
      (Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : forwardedFor?.split(",")[0]?.trim()) ||
      req.ip ||
      "unknown";

    const bypassRateLimit = isAgentBypassRequest(req.headers["x-tripgen-agent-key"]);
    if (!bypassRateLimit) {
      try {
        await enforceRateLimit(uid, isAnonymous, clientIp, "generate");
      } catch (err: unknown) {
        const message =
          err instanceof HttpsError
            ? err.message
            : "Rate limit exceeded. Please sign in or try again tomorrow.";
        res.status(429).json({ error: message });
        return;
      }
      void recordTripGeneration({
        destination: formData.destination,
        dayCount: Array.isArray(formData.legs)
          ? formData.legs.reduce((sum, l) => sum + (Number(l.days) || 0), 0) || undefined
          : undefined,
        source: "web",
        actorType: uid && !isAnonymous ? "user" : "guest",
        headers: req.headers,
        clientIp,
      });
    }

    const apiKey = geminiApiKey.value();
    if (!apiKey) {
      res.status(500).json({ error: "Server GEMINI_API_KEY secret is not configured." });
      return;
    }

    const placesApiKey = getPlacesApiKey();

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const emittedDays: DaySchedule[] = [];

    const emitDay = async (rawDay: DaySchedule) => {
      const dayDest = resolveDestinationForDay(formData, rawDay.date, rawDay.day);
      const enrichedDay = await enrichDaySchedule(db, rawDay, dayDest, placesApiKey);
      emittedDays.push(enrichedDay);
      sendEvent({ type: "day", day: enrichedDay });
    };

    const emitParsedEvent = async (parsed: Record<string, unknown>) => {
      if (parsed.type === "day") {
        if (parsed.day && typeof parsed.day === "object") {
          await emitDay(parsed.day as DaySchedule);
          return;
        }
        if (
          typeof parsed.date === "string" ||
          Array.isArray(parsed.morning) ||
          Array.isArray(parsed.afternoon)
        ) {
          const { type: _omit, ...rest } = parsed;
          await emitDay(rest as unknown as DaySchedule);
          return;
        }
      }
      if (parsed.type === "schedule") {
        const list = Array.isArray(parsed.schedule)
          ? parsed.schedule
          : Array.isArray(parsed.days)
            ? parsed.days
            : [];
        for (const item of list) {
          if (item && typeof item === "object") {
            await emitDay(item as DaySchedule);
          }
        }
        return;
      }
      sendEvent(parsed);
    };

    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = buildSingleOptionPrompt(
        formData,
        optionNumber,
        refinementInstructions,
        previousItinerary,
        existingOptionContext,
        true
      );

      const stream = await ai.models.generateContentStream({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingBudget: 0 },
        },
      });

      let buffer = "";
      for await (const chunk of stream) {
        const text = chunk.text ?? "";
        if (!text) continue;
        buffer += text;

        const { objects, remainder } = extractJsonObjects(buffer);
        buffer = remainder;
        for (const parsed of objects) {
          await emitParsedEvent(parsed);
        }
      }

      // Flush any trailing object remaining in the buffer
      if (buffer.trim()) {
        const { objects } = extractJsonObjects(buffer);
        for (const parsed of objects) {
          await emitParsedEvent(parsed);
        }
      }

      // Completeness check: backfill any skipped or dropped day(s) before ending stream
      // (runs even if 0 days were emitted from the NDJSON stream)
      const expectedDays = buildExpectedDays(formData.startDate, formData.endDate);
      if (expectedDays.length > 0) {
        const emittedDates = new Set(
          emittedDays.map((d) => (d.date || "").trim()).filter(Boolean)
        );
        const missingDays = expectedDays.filter(
          (exp) => !emittedDates.has(exp.date)
        );

        if (missingDays.length > 0) {
          console.warn(
            "Backfilling missing itinerary days:",
            missingDays.map((d) => `${d.dayLabel} (${d.date})`).join(", ")
          );
          try {
            const existingTitles = emittedDays
              .flatMap((d) => [...(d.morning || []), ...(d.afternoon || []), ...(d.evening || [])])
              .map((a) => a.title)
              .filter(Boolean)
              .slice(0, 45);
            const missingDaysLines = missingDays
              .map((d) => {
                const legDest = resolveDestinationForDay(formData, d.date, d.dayLabel);
                return `- ${d.dayLabel} (${d.date}) — Destination: ${legDest}`;
              })
              .join("\n");
            const backfillPrompt = `
Generate ONLY the following missing day(s) for a ${formData.mode || "A Good Mix"} / ${formData.pace || "Balanced"} / ${formData.budget || "Mid-Range"} trip to ${formData.destination.trim()} (${formData.travelers?.count ?? 1} traveler(s), ages ${formData.travelers?.ages ?? "25"}):
${missingDaysLines}

Traveler Preferences: ${formData.preferences || "None specified"}

Requirements:
1. Return one complete day object per missing day listed above, with exact "day" and "date" values.
2. Fill morning, afternoon, and evening with ONE specific, real, searchable venue per activity (no compound "X & Y" titles), realistic "estimatedDuration" (e.g. "1.5 hours", "2–3 hours"), and accurate lat/lng coordinates.
3. Cluster each day's stops within the same or adjacent neighborhoods and respect the traveler's pace (${getPaceGuidance(formData.pace || "Balanced")}), budget (${getBudgetGuidance(formData.budget || "Mid-Range")}), and preferences.
4. Do NOT repeat places already planned on other days: ${existingTitles.join("; ") || "None"}.
`;
            const backfillRes = await ai.models.generateContent({
              model: "gemini-3.6-flash",
              contents: backfillPrompt,
              config: {
                responseMimeType: "application/json",
                responseSchema: missingDaysResponseSchema,
                thinkingConfig: { thinkingBudget: 0 },
              },
            });
            const parsedBackfill = JSON.parse(backfillRes.text || "{}") as {
              days?: DaySchedule[];
            };
            if (Array.isArray(parsedBackfill.days)) {
              for (const dayObj of parsedBackfill.days) {
                await emitDay(dayObj);
              }
            }
          } catch (backfillErr) {
            console.error("Failed to backfill missing itinerary days:", backfillErr);
          }
        }
      }

      sendEvent({ type: "done" });
      res.end();
    } catch (err: unknown) {
      console.error("generateItineraryStream error:", err);
      sendEvent({
        type: "error",
        message: "Failed to stream itinerary. Please try again.",
      });
      res.end();
    }
  }
);

/**
 * Shared non-streaming itinerary generator with Google Places grounding + place_cache reuse.
 * Used by both `generateItinerary` (onCall) and headless messaging endpoints.
 */
async function runItineraryGeneration(
  ai: GoogleGenAI,
  formData: TripFormData,
  placesApiKey: string | null,
  options?: {
    refinementInstructions?: string;
    previousItinerary?: unknown;
    optionNumber?: 1 | 2;
    existingOptionContext?: {
      tripTitle: string;
      summary: string;
      activityTitles?: string[];
    };
  }
): Promise<{ options: GeneratedItineraryOption[] }> {
  const prompt = buildSingleOptionPrompt(
    formData,
    options?.optionNumber ?? 1,
    options?.refinementInstructions,
    options?.previousItinerary,
    options?.existingOptionContext,
    false
  );

  const response = await ai.models.generateContent({
    model: "gemini-3.6-flash",
    contents: prompt,
    config: {
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: "application/json",
      responseSchema: singleOptionResponseSchema,
    },
  });

  if (!response.text) {
    throw new HttpsError("internal", "No response generated from AI.");
  }

  const parsed = JSON.parse(response.text) as {
    options?: GeneratedItineraryOption[];
  };

  if (Array.isArray(parsed.options)) {
    for (const opt of parsed.options) {
      if (Array.isArray(opt.schedule)) {
        opt.schedule = await Promise.all(
          opt.schedule.map((day) =>
            enrichDaySchedule(
              db,
              day,
              resolveDestinationForDay(formData, day.date, day.day),
              placesApiKey
            )
          )
        );
      }
    }
  }

  return { options: Array.isArray(parsed.options) ? parsed.options : [] };
}

/**
 * Non-streaming Callable fallback (generates 1 option on demand with Places grounding).
 */
export const generateItinerary = onCall(
  {
    secrets: [geminiApiKey, googlePlacesApiKey],
    timeoutSeconds: 180,
    memory: "512MiB",
    enforceAppCheck: false,
  },
  async (request) => {
    const data = request.data as GenerateItineraryRequest | undefined;
    if (!data?.formData) {
      throw new HttpsError("invalid-argument", "Missing trip formData.");
    }

    const {
      formData,
      refinementInstructions,
      previousItinerary,
      optionNumber = 1,
      existingOptionContext,
    } = data;

    if (!formData.destination?.trim() || !formData.startDate || !formData.endDate) {
      throw new HttpsError(
        "invalid-argument",
        "Destination, startDate, and endDate are required."
      );
    }

    const uid = request.auth?.uid;
    const isAnonymous =
      request.auth?.token?.firebase?.sign_in_provider === "anonymous";
    const forwardedFor = request.rawRequest.headers["x-forwarded-for"];
    const clientIp =
      (Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : forwardedFor?.split(",")[0]?.trim()) ||
      request.rawRequest.ip ||
      "unknown";

    if (!isAgentBypassRequest(request.rawRequest.headers["x-tripgen-agent-key"])) {
      await enforceRateLimit(uid, isAnonymous, clientIp, "generate");
      void recordTripGeneration({
        destination: formData.destination,
        dayCount: Array.isArray(formData.legs)
          ? formData.legs.reduce((sum, l) => sum + (Number(l.days) || 0), 0) || undefined
          : undefined,
        source: "web",
        actorType: uid && !isAnonymous ? "user" : "guest",
        headers: request.rawRequest.headers,
        clientIp,
      });
    }

    const apiKey = geminiApiKey.value();
    if (!apiKey) {
      throw new HttpsError(
        "failed-precondition",
        "Server GEMINI_API_KEY secret is not configured."
      );
    }

    const placesApiKey = getPlacesApiKey();
    const ai = new GoogleGenAI({ apiKey });

    try {
      return await runItineraryGeneration(ai, formData, placesApiKey, {
        refinementInstructions,
        previousItinerary,
        optionNumber,
        existingOptionContext,
      });
    } catch (err: unknown) {
      if (err instanceof HttpsError) throw err;
      console.error("generateItinerary error:", err);
      throw new HttpsError(
        "internal",
        "Failed to generate itinerary. Please try again."
      );
    }
  }
);

/**
 * Surgical Activity Swap: returns 3 nearby, grounded alternatives for a single stop
 * without regenerating the entire itinerary.
 */
export const swapActivity = onCall(
  {
    secrets: [geminiApiKey, googlePlacesApiKey],
    timeoutSeconds: 60,
    memory: "512MiB",
    enforceAppCheck: false,
  },
  async (request) => {
    const data = request.data as SwapActivityRequest | undefined;
    if (
      !data?.destination?.trim() ||
      !data.currentActivity?.title?.trim() ||
      !data.period
    ) {
      throw new HttpsError(
        "invalid-argument",
        "destination, period, and currentActivity are required."
      );
    }

    const uid = request.auth?.uid;
    const isAnonymous =
      request.auth?.token?.firebase?.sign_in_provider === "anonymous";
    const forwardedFor = request.rawRequest.headers["x-forwarded-for"];
    const clientIp =
      (Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : forwardedFor?.split(",")[0]?.trim()) ||
      request.rawRequest.ip ||
      "unknown";

    await enforceRateLimit(uid, isAnonymous, clientIp, "swap");

    const apiKey = geminiApiKey.value();
    if (!apiKey) {
      throw new HttpsError(
        "failed-precondition",
        "Server GEMINI_API_KEY secret is not configured."
      );
    }

    const placesApiKey = getPlacesApiKey();
    const destination = data.destination.trim();
    const pace = data.pace || "Balanced";
    const budget = data.budget || "Mid-Range";
    const avoidList = [
      data.currentActivity.title,
      ...(data.dayActivities || []).map((a) => a.title),
      ...(data.otherTripTitles || []),
    ]
      .filter(Boolean)
      .slice(0, 40);

    const coordsHint = data.currentActivity.coordinates
      ? `near coordinates (${data.currentActivity.coordinates.lat.toFixed(4)}, ${data.currentActivity.coordinates.lng.toFixed(4)})`
      : `near ${data.currentActivity.location || destination}`;

    const prompt = `
Suggest EXACTLY 3 distinct, realistic, nearby alternative stops to replace a single activity in a travel itinerary.

Trip Context:
- Destination: ${destination}
- Day & Slot: ${data.dayLabel || "Day"} (${data.date || ""}) — ${data.period}
- Travel Pace: ${pace}
- Budget Tier: ${budget}
- Adventure Mode: ${data.mode || "A Good Mix"}
- Traveler Preferences: ${data.preferences || "None specified"}

Current Stop Being Replaced:
- Title: ${data.currentActivity.title}
- Location: ${data.currentActivity.location} (${coordsHint})
- Description: ${data.currentActivity.description}

${data.userNote?.trim() ? `User Swap Preference: "${data.userNote.trim()}"` : ""}

CRITICAL REQUIREMENTS:
1. Return EXACTLY 3 distinct alternatives that are geographically nearby ${data.currentActivity.location || destination} and fit cleanly into the ${data.period} time slot alongside the rest of the day.
2. Each alternative MUST be a real, specific, searchable place, landmark, neighborhood gem, café, restaurant, museum, or experience (no generic filler).
3. Do NOT suggest any of these already-scheduled places: ${avoidList.join("; ")}.
4. Match the ${budget} budget tier and ${pace} pace.
5. Include accurate Latitude and Longitude numbers, a realistic "estimatedDuration" (e.g. "45 min", "1.5–2 hours"), and a concise 1-2 sentence description for each alternative.
`;

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: "application/json",
          responseSchema: swapAlternativesResponseSchema,
        },
      });

      if (!response.text) {
        throw new HttpsError("internal", "No alternatives generated from AI.");
      }

      const parsed = JSON.parse(response.text) as {
        alternatives?: ActivityDetail[];
      };
      const rawAlternatives = Array.isArray(parsed.alternatives)
        ? parsed.alternatives.slice(0, 3)
        : [];

      const enrichedAlternatives = await enrichActivities(
        db,
        rawAlternatives,
        destination,
        placesApiKey
      );

      return { alternatives: enrichedAlternatives };
    } catch (err: unknown) {
      if (err instanceof HttpsError) throw err;
      console.error("swapActivity error:", err);
      throw new HttpsError(
        "internal",
        "Failed to find nearby alternatives. Please try again."
      );
    }
  }
);

const ALLOWED_IMPORT_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MAX_ATTACHMENTS = 3;
const MAX_BASE64_CHARS = 6 * 1024 * 1024; // ~4.5 MB raw binary per file
const MAX_RAW_TEXT_CHARS = 25000;

const bookingImportResponseSchema = {
  type: Type.OBJECT,
  properties: {
    destination: {
      type: Type.STRING,
      description: "Primary destination or 'City 1 & City 2' summary.",
    },
    startDate: {
      type: Type.STRING,
      description: "Trip departure/arrival date in YYYY-MM-DD format, if found.",
    },
    endDate: {
      type: Type.STRING,
      description: "Trip return/final date in YYYY-MM-DD format, if found.",
    },
    travelerCount: {
      type: Type.INTEGER,
      description: "Number of travelers detected (default 1 if unknown).",
    },
    legs: {
      type: Type.ARRAY,
      description: "Ordered city/region stops with exact dates and inclusive day counts.",
      items: {
        type: Type.OBJECT,
        properties: {
          destination: { type: Type.STRING },
          days: { type: Type.INTEGER },
          startDate: { type: Type.STRING },
          endDate: { type: Type.STRING },
        },
        required: ["destination", "days"],
      },
    },
    notesSummary: {
      type: Type.STRING,
      description:
        "Concise summary of flight arrival/departure times, booked hotels/neighborhoods, or confirmed tours to help plan the itinerary.",
    },
    detectedItems: {
      type: Type.ARRAY,
      description: "Up to 6 short human-readable badges of what was extracted.",
      items: { type: Type.STRING },
    },
  },
  required: ["destination", "legs", "detectedItems"],
};

function isIsoDate(val: unknown): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

/**
 * Multimodal Booking Import: extracts destinations, multi-city leg dates,
 * traveler count, and flight/hotel context from uploaded PDFs, screenshots,
 * or pasted confirmation emails. Files are processed in memory and never stored.
 */
export const parseBookingImport = onCall(
  {
    secrets: [geminiApiKey],
    timeoutSeconds: 60,
    memory: "512MiB",
    enforceAppCheck: false,
  },
  async (request) => {
    const data = request.data as ParseBookingImportRequest | undefined;
    const rawAttachments = Array.isArray(data?.attachments) ? data.attachments : [];
    const rawText = typeof data?.rawText === "string" ? data.rawText.trim() : "";

    if (rawAttachments.length === 0 && !rawText) {
      throw new HttpsError(
        "invalid-argument",
        "Upload a PDF/screenshot or paste a booking confirmation email."
      );
    }

    if (rawAttachments.length > MAX_ATTACHMENTS) {
      throw new HttpsError(
        "invalid-argument",
        `You can upload up to ${MAX_ATTACHMENTS} files at once.`
      );
    }

    const validatedAttachments: BookingImportAttachment[] = [];
    for (const att of rawAttachments) {
      if (
        !att ||
        typeof att.mimeType !== "string" ||
        !ALLOWED_IMPORT_MIME_TYPES.has(att.mimeType) ||
        typeof att.base64Data !== "string" ||
        !att.base64Data.trim()
      ) {
        throw new HttpsError(
          "invalid-argument",
          "Unsupported file format. Please upload PDF, PNG, JPG, or WebP files."
        );
      }
      if (att.base64Data.length > MAX_BASE64_CHARS) {
        throw new HttpsError(
          "invalid-argument",
          "One of the uploaded files is too large (max ~4 MB per file)."
        );
      }
      validatedAttachments.push({
        name: att.name,
        mimeType: att.mimeType,
        base64Data: att.base64Data.trim(),
      });
    }

    const uid = request.auth?.uid;
    const isAnonymous =
      request.auth?.token?.firebase?.sign_in_provider === "anonymous";
    const forwardedFor = request.rawRequest.headers["x-forwarded-for"];
    const clientIp =
      (Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : forwardedFor?.split(",")[0]?.trim()) ||
      request.rawRequest.ip ||
      "unknown";

    await enforceRateLimit(uid, isAnonymous, clientIp, "import");

    const apiKey = geminiApiKey.value();
    if (!apiKey) {
      throw new HttpsError(
        "failed-precondition",
        "Server GEMINI_API_KEY secret is not configured."
      );
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      return await extractBookingsFromPayload(ai, validatedAttachments, rawText);
    } catch (err: unknown) {
      if (err instanceof HttpsError) throw err;
      console.error("parseBookingImport error:", err);
      throw new HttpsError(
        "internal",
        "Failed to read booking confirmation. Please try again."
      );
    }
  }
);

/**
 * Shared multimodal booking confirmation extractor used by both `parseBookingImport`
 * and headless WhatsApp PDF/image ticket uploads.
 */
async function extractBookingsFromPayload(
  ai: GoogleGenAI,
  validatedAttachments: BookingImportAttachment[],
  rawText: string
): Promise<ParsedBookingImportResult> {
  const instruction = `
Extract structured trip planning details from the attached travel confirmation(s) (flight e-ticket, hotel reservation, train ticket, or itinerary email).

RULES:
1. Identify the destination city/region(s) visited (exclude the traveler's home departure airport/city unless it is clearly a stay destination).
2. Extract exact YYYY-MM-DD dates for the overall trip (startDate = arrival/start of trip, endDate = departure/end of trip) and for each city leg in chronological order.
3. For each city leg, compute inclusive "days" (>= 1). If only 1 city is visited, still return 1 leg in "legs".
4. Count distinct travelers/passengers if named or listed (default to 1 if not mentioned).
5. Put useful logistics into "notesSummary" (e.g., landing/departure times, booked hotel names & neighborhoods, inter-city flights/trains) in 1-3 concise sentences.
6. Return up to 6 short human-readable strings in "detectedItems" summarizing what was found (e.g., "Flight → Rome (Dec 14)", "Hotel Artemide (Rome)", "2 travelers").
7. If no travel dates or destinations can be found at all, return empty string for destination and empty legs array.
`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: instruction }];

  if (rawText) {
    parts.push({
      text: `PASTED CONFIRMATION TEXT:\n${rawText.slice(0, MAX_RAW_TEXT_CHARS)}`,
    });
  }

  for (const att of validatedAttachments) {
    parts.push({
      inlineData: {
        mimeType: att.mimeType,
        data: att.base64Data,
      },
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3.6-flash",
    contents: [{ role: "user", parts }],
    config: {
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: "application/json",
      responseSchema: bookingImportResponseSchema,
    },
  });

  if (!response.text) {
    throw new HttpsError("internal", "Could not extract trip details.");
  }

  const raw = JSON.parse(response.text) as {
    destination?: string;
    startDate?: string;
    endDate?: string;
    travelerCount?: number;
    legs?: TripLeg[];
    notesSummary?: string;
    detectedItems?: string[];
  };

  const cleanLegs: TripLeg[] = Array.isArray(raw.legs)
    ? raw.legs
        .filter((l) => l && typeof l.destination === "string" && l.destination.trim())
        .map((l) => ({
          destination: l.destination.trim(),
          days: Math.max(1, Math.min(60, Math.round(Number(l.days) || 1))),
          ...(isIsoDate(l.startDate) ? { startDate: l.startDate.trim() } : {}),
          ...(isIsoDate(l.endDate) ? { endDate: l.endDate.trim() } : {}),
        }))
    : [];

  const destination =
    (typeof raw.destination === "string" && raw.destination.trim()) ||
    cleanLegs.map((l) => l.destination).join(" & ");

  if (!destination && cleanLegs.length === 0) {
    throw new HttpsError(
      "invalid-argument",
      "We couldn't spot a travel destination or dates in that file. Try a flight/hotel confirmation PDF, screenshot, or email text."
    );
  }

  return {
    destination,
    legs: cleanLegs,
    startDate: isIsoDate(raw.startDate)
      ? raw.startDate.trim()
      : cleanLegs[0]?.startDate,
    endDate: isIsoDate(raw.endDate)
      ? raw.endDate.trim()
      : cleanLegs[cleanLegs.length - 1]?.endDate,
    travelerCount:
      typeof raw.travelerCount === "number" && raw.travelerCount >= 1
        ? Math.min(20, Math.round(raw.travelerCount))
        : undefined,
    notesSummary:
      typeof raw.notesSummary === "string" ? raw.notesSummary.trim() : undefined,
    detectedItems: Array.isArray(raw.detectedItems)
      ? raw.detectedItems
          .filter((s): s is string => typeof s === "string" && Boolean(s.trim()))
          .slice(0, 6)
      : [],
  };
}

/**
 * Read-only live growth metrics endpoint for internal agents (growth-lead / chief-of-staff).
 * Protected by X-TripGen-Agent-Key matching process.env.TRIPGEN_AGENT_KEY.
 */
export const getGrowthMetrics = onRequest(
  {
    cors: true,
    timeoutSeconds: 30,
    memory: "256MiB",
  },
  async (req, res) => {
    if (req.method !== "GET" && req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    if (!isAgentBypassRequest(req.headers["x-tripgen-agent-key"])) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const rawDays = Number(req.query.days ?? 7);
    const windowDays = Number.isFinite(rawDays)
      ? Math.max(1, Math.min(30, Math.round(rawDays)))
      : 7;

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const since24h = nowMs - dayMs;
    const sinceWindow = nowMs - windowDays * dayMs;

    try {
      const [
        usersCountSnap,
        sharedTotalSnap,
        savedTripsCountSnap,
        savedTripsDocsSnap,
        recentSharedSnap,
        recentGenSnap,
        rateLimitsSnap,
        linkedAccountsSnap,
        feedbackCountSnap,
        authUsersResult,
      ] = await Promise.all([
        db.collection("users").count().get(),
        db.collection("shared_trips").count().get(),
        db.collectionGroup("trips").count().get(),
        db.collectionGroup("trips").limit(50).get(),
        db
          .collection("shared_trips")
          .where("createdAt", ">=", sinceWindow)
          .orderBy("createdAt", "desc")
          .limit(200)
          .get(),
        db
          .collection("trip_generations")
          .where("createdAt", ">=", sinceWindow)
          .orderBy("createdAt", "desc")
          .limit(300)
          .get(),
        db.collection("rate_limits").limit(1000).get(),
        db.collection("whatsapp_links").count().get(),
        db.collection("beta_feedback").count().get(),
        adminAuth.listUsers(1000),
      ]);

      let shared24h = 0;
      let headless24h = 0;
      let headlessSharedWindow = 0;
      let headlessPdfImportsWindow = 0;
      const recentSharedTrips: Array<{
        id: string;
        destination: string;
        createdAt: number;
        source?: string;
        url: string;
      }> = [];

      recentSharedSnap.forEach((docSnap) => {
        const data = docSnap.data();
        const createdAt = typeof data.createdAt === "number" ? data.createdAt : 0;
        const source = typeof data.source === "string" ? data.source : undefined;
        if (createdAt >= since24h) {
          shared24h++;
          if (source?.startsWith("headless_")) headless24h++;
        }
        if (source?.startsWith("headless_")) {
          headlessSharedWindow++;
          if (data.hasImportedBooking) headlessPdfImportsWindow++;
        }
        if (recentSharedTrips.length < 10) {
          recentSharedTrips.push({
            id: docSnap.id,
            destination: String(data.formData?.destination || "Unknown"),
            createdAt,
            ...(source ? { source } : {}),
            url: `https://tripgen.ai/trip/${docSnap.id}`,
          });
        }
      });

      // Aggregate recent created trips & user geo (city/country) from trip_generations
      const recentCreatedTrips: Array<{
        id: string;
        destination: string;
        createdAt: number;
        source: string;
        actorType: string;
        city: string;
        country: string;
        countryCode: string;
        recordType: "generation" | "saved";
      }> = [];

      const geoCityMap = new Map<
        string,
        {
          country: string;
          countryCode: string;
          city: string;
          count: number;
          webCount: number;
          whatsappCount: number;
        }
      >();
      const geoCountryMap = new Map<
        string,
        { country: string; countryCode: string; count: number }
      >();

      recentGenSnap.forEach((docSnap) => {
        const data = docSnap.data();
        const createdAt = typeof data.createdAt === "number" ? data.createdAt : 0;
        const destination = String(data.destination || "Unknown");
        const source = String(data.source || "web");
        const actorType = String(data.actorType || "guest");
        const country = String(data.country || "Unknown");
        const countryCode = String(data.countryCode || "");
        const city = String(data.city || "Unknown");

        if (recentCreatedTrips.length < 15) {
          recentCreatedTrips.push({
            id: docSnap.id,
            destination,
            createdAt,
            source,
            actorType,
            city,
            country,
            countryCode,
            recordType: "generation",
          });
        }

        const cityKey = `${country}::${city}`;
        const existingCity = geoCityMap.get(cityKey) || {
          country,
          countryCode,
          city,
          count: 0,
          webCount: 0,
          whatsappCount: 0,
        };
        existingCity.count += 1;
        if (source.startsWith("headless_")) existingCity.whatsappCount += 1;
        else existingCity.webCount += 1;
        geoCityMap.set(cityKey, existingCity);

        const existingCountry = geoCountryMap.get(country) || {
          country,
          countryCode,
          count: 0,
        };
        existingCountry.count += 1;
        geoCountryMap.set(country, existingCountry);
      });

      // Backfill recentCreatedTrips with saved user trips if trip_generations is still warming up
      if (recentCreatedTrips.length < 15) {
        const savedRows: typeof recentCreatedTrips = [];
        savedTripsDocsSnap.forEach((docSnap) => {
          const data = docSnap.data();
          const createdAt =
            typeof data.timestamp === "number"
              ? data.timestamp
              : typeof data.createdAt === "number"
                ? data.createdAt
                : 0;
          const destination = String(
            data.formData?.destination || data.destination || "Unknown"
          );
          savedRows.push({
            id: docSnap.id,
            destination,
            createdAt,
            source: String(data.source || "web"),
            actorType: "user",
            city: "—",
            country: "—",
            countryCode: "",
            recordType: "saved",
          });
        });
        savedRows.sort((a, b) => b.createdAt - a.createdAt);
        for (const row of savedRows) {
          if (recentCreatedTrips.length >= 15) break;
          recentCreatedTrips.push(row);
        }
      }

      const geoBreakdown = Array.from(geoCityMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 25);
      const geoByCountry = Array.from(geoCountryMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);

      // Build user account creations trend from Firebase Auth (excluding anonymous accounts)
      const signupsByDate = new Map<string, number>();
      let registeredAuthUsers = 0;
      for (const u of authUsersResult.users) {
        const isAnon = !u.email && (!u.providerData || u.providerData.length === 0);
        if (isAnon) continue;
        registeredAuthUsers += 1;
        const createdIso = u.metadata?.creationTime
          ? new Date(u.metadata.creationTime).toISOString().slice(0, 10)
          : "";
        if (createdIso) {
          signupsByDate.set(createdIso, (signupsByDate.get(createdIso) || 0) + 1);
        }
      }
      const sortedSignupDates = Array.from(signupsByDate.keys()).sort();
      let cumulativeUsers = 0;
      const userSignupsTrend = sortedSignupDates.map((date) => {
        const newUsers = signupsByDate.get(date) || 0;
        cumulativeUsers += newUsers;
        return { date, newUsers, cumulativeUsers };
      });

      const todayKey = new Date(nowMs).toISOString().slice(0, 10);
      const validDayKeys = new Set<string>();
      for (let i = 0; i < windowDays; i++) {
        validDayKeys.add(new Date(nowMs - i * dayMs).toISOString().slice(0, 10));
      }

      let totalWebGenerations = 0;
      let gen24h = 0;
      let guestGen24h = 0;
      let userGen24h = 0;
      let genWindow = 0;
      let guestGenWindow = 0;
      let userGenWindow = 0;

      rateLimitsSnap.forEach((docSnap) => {
        const id = docSnap.id;
        // Skip swap_, import_, and headless_ rate-limit docs; count web itinerary generations separately
        if (
          id.startsWith("swap_") ||
          id.startsWith("import_") ||
          id.startsWith("headless_")
        ) {
          return;
        }
        const dateMatch =
          id.match(/^(\d{4}-\d{2}-\d{2})_/) || id.match(/(\d{4}-\d{2}-\d{2})$/);
        const dateKey = dateMatch ? dateMatch[1] : "";
        const data = docSnap.data();
        const count = Number(data.count || 0);
        totalWebGenerations += count;

        if (!dateKey || !validDayKeys.has(dateKey)) return;

        const isUser =
          data.actorType === "user" ||
          id.includes("_u_") ||
          id.startsWith("user_");
        genWindow += count;
        if (isUser) userGenWindow += count;
        else guestGenWindow += count;

        if (dateKey === todayKey) {
          gen24h += count;
          if (isUser) userGen24h += count;
          else guestGen24h += count;
        }
      });

      res.status(200).json({
        generatedAt: new Date(nowMs).toISOString(),
        windowDays,
        totals: {
          users: usersCountSnap.data().count,
          authUsers: registeredAuthUsers,
          savedTrips: savedTripsCountSnap.data().count,
          webGenerations: totalWebGenerations,
          sharedTrips: sharedTotalSnap.data().count,
          headlessLinkedAccounts: linkedAccountsSnap.data().count,
          betaFeedbackCount: feedbackCountSnap.data().count,
        },
        last24h: {
          tripsCreated: gen24h + headless24h,
          sharedTrips: shared24h,
          generations: gen24h,
          guestGenerations: guestGen24h,
          userGenerations: userGen24h,
          headlessGenerations: headless24h,
        },
        lastNDays: {
          tripsCreated: genWindow + headlessSharedWindow,
          sharedTrips: recentSharedSnap.size,
          generations: genWindow,
          guestGenerations: guestGenWindow,
          userGenerations: userGenWindow,
          headlessGenerations: headlessSharedWindow,
          headlessPdfImports: headlessPdfImportsWindow,
        },
        recentSharedTrips,
        recentCreatedTrips,
        geoBreakdown,
        geoByCountry,
        userSignupsTrend,
      });
    } catch (err: unknown) {
      console.error("getGrowthMetrics error:", err);
      res.status(500).json({ error: "Failed to load growth metrics." });
    }
  }
);

const whatsappHandlers = createWhatsAppHandlers({
  db,
  geminiApiKey,
  googlePlacesApiKey,
  getPlacesApiKey,
  hashIdentifier,
  getTodayUtcKey,
  runItineraryGeneration,
  extractBookingsFromPayload,
});

export const handleInboundWhatsApp = whatsappHandlers.handleInboundWhatsApp;
export const linkHeadlessSender = whatsappHandlers.linkHeadlessSender;


