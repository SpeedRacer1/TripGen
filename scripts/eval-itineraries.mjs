#!/usr/bin/env node
/**
 * TripGen Itinerary Quality Eval Harness
 *
 * Evaluates live or saved TripGen itineraries against a golden dataset using:
 *   1. Deterministic structural, Places-verification, deduplication, geo-coherence,
 *      pace, multi-city leg alignment, Option 2 overlap, and pin-preservation checks.
 *   2. Optional LLM-as-a-Judge scoring when GEMINI_API_KEY is set and --judge is passed.
 *
 * Usage:
 *   # Score an existing saved run offline ($0 cost):
 *   node scripts/eval-itineraries.mjs --score-only eval-results/<run-id>
 *
 *   # Run live eval against production generateItineraryStream (explicit opt-in required):
 *   node scripts/eval-itineraries.mjs --live --dataset evals/golden-trips.json
 *   node scripts/eval-itineraries.mjs --live --limit 5
 *   node scripts/eval-itineraries.mjs --live --resume eval-results/<run-id>
 *   node scripts/eval-itineraries.mjs --live --case-ids tokyo-4d,paris-rome-6d
 *
 * Auth / Rate-limit bypass (optional env vars):
 *   TRIPGEN_AGENT_KEY   -> sent as X-TripGen-Agent-Key (unlimited if configured on CF)
 *   FIREBASE_ID_TOKEN   -> sent as Authorization: Bearer <token> (15/day user quota)
 *   SMOKE_EMAIL + SMOKE_PASSWORD -> exchanges for Firebase ID token via Identity Toolkit
 *   (no auth)           -> guest IP quota (5/day); partial progress is saved for --resume
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const DEFAULT_ENDPOINT =
  "https://us-central1-gen-lang-client-0706051933.cloudfunctions.net/generateItineraryStream";
const DEFAULT_DATASET = "evals/golden-trips.json";
const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "at",
  "in",
  "of",
  "to",
  "for",
  "and",
  "with",
  "visit",
  "explore",
  "lunch",
  "dinner",
  "breakfast",
  "walk",
  "stroll",
  "tour",
  "morning",
  "afternoon",
  "evening",
]);

function parseArgs(argv) {
  const args = {
    dataset: DEFAULT_DATASET,
    endpoint: DEFAULT_ENDPOINT,
    live: process.env.ALLOW_LIVE_AI_EVAL === "1",
    scoreOnly: null,
    resume: null,
    out: null,
    caseIds: null,
    limit: Infinity,
    delayMs: 1500,
    judge: false,
  };

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--live") args.live = true;
    else if (a === "--judge") args.judge = true;
    else if (a === "--dataset" && argv[i + 1]) args.dataset = argv[++i];
    else if (a === "--endpoint" && argv[i + 1]) args.endpoint = argv[++i];
    else if (a === "--score-only" && argv[i + 1]) args.scoreOnly = argv[++i];
    else if (a === "--resume" && argv[i + 1]) args.resume = argv[++i];
    else if (a === "--out" && argv[i + 1]) args.out = argv[++i];
    else if (a === "--case-ids" && argv[i + 1]) {
      args.caseIds = new Set(
        argv[++i]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (a === "--limit" && argv[i + 1]) {
      args.limit = Math.max(1, Number(argv[++i]) || 1);
    } else if (a === "--delay-ms" && argv[i + 1]) {
      args.delayMs = Math.max(0, Number(argv[++i]) || 0);
    } else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: node scripts/eval-itineraries.mjs [--live] [--score-only <dir>] [--resume <dir>] [--dataset <path>] [--case-ids a,b] [--limit N] [--out <dir>] [--judge]"
      );
      process.exit(0);
    }
  }
  return args;
}

// ---------------------------------------------------------------------------
// Geometry & Text Helpers
// ---------------------------------------------------------------------------

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function isValidCoord(c) {
  if (!c || typeof c !== "object") return false;
  const { lat, lng } = c;
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01) return false;
  return true;
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok && !STOPWORDS.has(tok))
    .join(" ");
}

function tokenJaccard(normA, normB) {
  const a = new Set(normA.split(" ").filter(Boolean));
  const b = new Set(normB.split(" ").filter(Boolean));
  if (a.size < 2 || b.size < 2) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function expectedDatesBetween(startDate, endDate) {
  const s = String(startDate || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const e = String(endDate || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!s || !e) return [];
  const startUtc = Date.UTC(+s[1], +s[2] - 1, +s[3]);
  const endUtc = Date.UTC(+e[1], +e[2] - 1, +e[3]);
  if (Number.isNaN(startUtc) || Number.isNaN(endUtc) || endUtc < startUtc) {
    return [];
  }
  const total = Math.min(Math.floor((endUtc - startUtc) / 86_400_000) + 1, 30);
  const out = [];
  for (let i = 0; i < total; i++) {
    out.push(new Date(startUtc + i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

function isHttpUrl(v) {
  return typeof v === "string" && /^https?:\/\//i.test(v.trim());
}

function getAllActivities(itinerary) {
  const list = [];
  const schedule = Array.isArray(itinerary?.schedule) ? itinerary.schedule : [];
  for (let dIdx = 0; dIdx < schedule.length; dIdx++) {
    const day = schedule[dIdx];
    for (const period of ["morning", "afternoon", "evening"]) {
      const items = Array.isArray(day?.[period]) ? day[period] : [];
      for (let i = 0; i < items.length; i++) {
        list.push({
          dayIndex: dIdx,
          date: day?.date || "",
          dayLabel: day?.day || `Day ${dIdx + 1}`,
          period,
          slotIndex: i,
          activity: items[i] || {},
        });
      }
    }
  }
  return list;
}

function activitiesMatch(a, b) {
  if (a?.placeId && b?.placeId && a.placeId === b.placeId) return true;
  const na = normalizeTitle(a?.title);
  const nb = normalizeTitle(b?.title);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return tokenJaccard(na, nb) >= 0.8;
}

// ---------------------------------------------------------------------------
// Auth & Live SSE Invocation
// ---------------------------------------------------------------------------

async function resolveAuthHeaders() {
  const headers = { "Content-Type": "application/json" };
  if (process.env.TRIPGEN_AGENT_KEY?.trim()) {
    headers["X-TripGen-Agent-Key"] = process.env.TRIPGEN_AGENT_KEY.trim();
    return { headers, mode: "agent-key" };
  }
  if (process.env.FIREBASE_ID_TOKEN?.trim()) {
    headers["Authorization"] = `Bearer ${process.env.FIREBASE_ID_TOKEN.trim()}`;
    return { headers, mode: "id-token" };
  }
  const email = process.env.SMOKE_EMAIL?.trim();
  const password = process.env.SMOKE_PASSWORD?.trim();
  if (email && password) {
    let apiKey = process.env.FIREBASE_API_KEY?.trim();
    if (!apiKey && fs.existsSync("firebaseConfig.ts")) {
      const cfg = fs.readFileSync("firebaseConfig.ts", "utf8");
      const m = cfg.match(/apiKey:\s*["']([^"']+)["']/);
      if (m) apiKey = m[1];
    }
    if (apiKey) {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, returnSecureToken: true }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.idToken) {
          headers["Authorization"] = `Bearer ${data.idToken}`;
          return { headers, mode: "firebase-user" };
        }
      }
    }
  }
  return { headers, mode: "guest" };
}

async function callGenerateStream(endpoint, headers, payload) {
  const t0 = Date.now();
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let errBody = "";
    try {
      errBody = await res.text();
    } catch {
      // ignore
    }
    const err = new Error(`HTTP ${res.status}: ${errBody.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Response body stream unavailable");
  }

  const decoder = new TextDecoder();
  let sseBuffer = "";
  let ttfbMs = null;
  let firstDayMs = null;
  let sawPostDaysEvent = false;
  let backfillDetected = false;
  let streamError = null;
  const rawEvents = [];

  const assembled = {
    tripTitle: "",
    summary: "",
    travelTips: null,
    schedule: [],
    accommodations: [],
    resources: [],
  };
  const dayMap = new Map();

  const processFrame = (frame) => {
    const dataLines = frame
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim());
    if (!dataLines.length) return;
    const raw = dataLines.join("\n");
    if (!raw || raw === "[DONE]") return;
    let evt;
    try {
      evt = JSON.parse(raw);
    } catch {
      return;
    }
    if (ttfbMs === null) ttfbMs = Date.now() - t0;
    rawEvents.push(evt);

    if (evt.type === "overview") {
      assembled.tripTitle = evt.tripTitle || "";
      assembled.summary = evt.summary || "";
      assembled.travelTips = evt.travelTips || null;
    } else if (evt.type === "day" && evt.day) {
      if (firstDayMs === null) firstDayMs = Date.now() - t0;
      if (sawPostDaysEvent) backfillDetected = true;
      const key = String(evt.day.date || evt.day.day || `day-${dayMap.size}`)
        .trim()
        .toLowerCase();
      dayMap.set(key, evt.day);
    } else if (evt.type === "accommodations") {
      sawPostDaysEvent = true;
      assembled.accommodations = Array.isArray(evt.accommodations)
        ? evt.accommodations
        : [];
    } else if (evt.type === "resources") {
      sawPostDaysEvent = true;
      assembled.resources = Array.isArray(evt.resources) ? evt.resources : [];
    } else if (evt.type === "error") {
      streamError = evt.message || "Unknown stream error";
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sseBuffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = sseBuffer.indexOf("\n\n")) !== -1) {
      const frame = sseBuffer.slice(0, idx);
      sseBuffer = sseBuffer.slice(idx + 2);
      processFrame(frame);
    }
  }
  if (sseBuffer.trim()) {
    processFrame(sseBuffer);
  }

  assembled.schedule = Array.from(dayMap.values()).sort((a, b) =>
    String(a.date || "").localeCompare(String(b.date || ""))
  );

  // Detect out-of-order day arrivals as backfill too
  const dayDatesInArrivalOrder = rawEvents
    .filter((e) => e.type === "day" && e.day?.date)
    .map((e) => e.day.date);
  for (let i = 1; i < dayDatesInArrivalOrder.length; i++) {
    if (dayDatesInArrivalOrder[i] < dayDatesInArrivalOrder[i - 1]) {
      backfillDetected = true;
    }
  }

  return {
    itinerary: assembled,
    telemetry: {
      ttfb_ms: ttfbMs,
      first_day_ms: firstDayMs,
      total_ms: Date.now() - t0,
      event_count: rawEvents.length,
      backfill_detected: backfillDetected,
      stream_error: streamError,
    },
    rawEvents,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Checks (Spec Section 2)
// ---------------------------------------------------------------------------

function checkSchemaAndCompleteness(testCase, itinerary, telemetry) {
  const fails = [];
  const warns = [];
  const fd = testCase.formData || {};
  const expectedDates = expectedDatesBetween(fd.startDate, fd.endDate);
  const schedule = Array.isArray(itinerary?.schedule) ? itinerary.schedule : [];

  if (telemetry?.stream_error) {
    fails.push(`Stream returned error: ${telemetry.stream_error}`);
  }
  if ((itinerary?.tripTitle || "").trim().length < 5) {
    fails.push("Missing or too-short tripTitle");
  }
  if ((itinerary?.summary || "").trim().length < 20) {
    fails.push("Missing or too-short summary");
  }

  const actualDates = schedule.map((d) => String(d?.date || "").trim());
  const uniqueDates = new Set(actualDates);
  if (uniqueDates.size !== actualDates.length) {
    fails.push("Duplicate dates in schedule");
  }
  const missingDates = expectedDates.filter((d) => !uniqueDates.has(d));
  const extraDates = actualDates.filter((d) => !expectedDates.includes(d));
  if (missingDates.length > 0) {
    fails.push(`Missing dates (${missingDates.length}): ${missingDates.join(", ")}`);
  }
  if (extraDates.length > 0) {
    fails.push(`Unexpected dates (${extraDates.length}): ${extraDates.join(", ")}`);
  }

  let emptySlots = 0;
  let badActivityFields = 0;
  for (const day of schedule) {
    for (const period of ["morning", "afternoon", "evening"]) {
      const items = Array.isArray(day?.[period]) ? day[period] : [];
      if (items.length === 0) {
        emptySlots++;
        fails.push(`Empty ${period} slot on ${day?.date || day?.day}`);
      }
      for (const act of items) {
        if (
          !(act?.title || "").trim() ||
          (act?.description || "").trim().length < 15 ||
          !(act?.location || "").trim() ||
          !isHttpUrl(act?.link) ||
          !isHttpUrl(act?.mapsUrl)
        ) {
          badActivityFields++;
        }
      }
    }
  }
  if (badActivityFields > 0) {
    warns.push(`${badActivityFields} activities missing required text or valid URLs`);
  }

  // Accommodations
  const accs = Array.isArray(itinerary?.accommodations)
    ? itinerary.accommodations
    : [];
  const tiers = new Set(accs.map((a) => a?.type));
  for (const tier of ["Budget", "Mid-Range", "Luxury"]) {
    if (!tiers.has(tier)) warns.push(`Missing ${tier} accommodation`);
  }

  // Travel tips
  const tips = itinerary?.travelTips;
  if (!tips || typeof tips !== "object") {
    fails.push("Missing travelTips object");
  } else {
    const weather = String(tips.weatherExpectations || "");
    const hasC = /\d+\s*°?\s*C\b/i.test(weather);
    const hasF = /\d+\s*°?\s*F\b/i.test(weather);
    if (!hasC || !hasF) {
      warns.push(`Weather missing C/F (hasC=${hasC}, hasF=${hasF})`);
    }
    if (!Array.isArray(tips.whatToPack) || tips.whatToPack.length < 3) {
      warns.push("whatToPack has < 3 items");
    }
    for (const field of [
      "typicalPricing",
      "languageAndEtiquette",
      "moneySavingTips",
      "foodAndDrink",
    ]) {
      if (!(tips[field] || "").trim()) {
        warns.push(`Empty travelTips.${field}`);
      }
    }
  }

  // Resources
  const resources = Array.isArray(itinerary?.resources) ? itinerary.resources : [];
  const validResources = resources.filter((r) => isHttpUrl(r?.url));
  const distinctSources = new Set(validResources.map((r) => r?.source).filter(Boolean));
  if (validResources.length < 3 || distinctSources.size < 2) {
    warns.push(
      `Resources below bar (valid=${validResources.length}, distinctSources=${distinctSources.size})`
    );
  }

  if (telemetry?.backfill_detected) {
    warns.push("Missing-day backfill triggered during stream");
  }

  return {
    status: fails.length ? "fail" : warns.length ? "warn" : "pass",
    metrics: {
      expected_days: expectedDates.length,
      actual_days: schedule.length,
      missing_days: missingDates.length,
      empty_slots: emptySlots,
      accommodations_count: accs.length,
      valid_resources: validResources.length,
      backfill_detected: Boolean(telemetry?.backfill_detected),
    },
    fails,
    warns,
  };
}

function checkPlacesVerification(testCase, itinerary) {
  const all = getAllActivities(itinerary);
  const total = all.length;
  const minRate = testCase.expectedAssertions?.minVerifiedRate ?? 0.85;
  if (total === 0) {
    return {
      status: "fail",
      metrics: { total_activities: 0, verified_rate: 0 },
      fails: ["Zero activities generated"],
      warns: [],
    };
  }
  const verified = all.filter((x) => x.activity?.verified === true).length;
  const withPlaceId = all.filter((x) => Boolean(x.activity?.placeId)).length;
  const withPhoto = all.filter((x) => isHttpUrl(x.activity?.photoUrl)).length;
  const withRating = all.filter((x) => typeof x.activity?.rating === "number").length;
  const unverifiedTitles = all
    .filter((x) => x.activity?.verified !== true)
    .map((x) => `${x.dayLabel} (${x.period}): ${x.activity?.title}`);

  const rate = verified / total;
  const warnFloor = Math.max(0.65, minRate - 0.1);
  const status = rate >= minRate ? "pass" : rate >= warnFloor ? "warn" : "fail";
  return {
    status,
    metrics: {
      total_activities: total,
      verified_count: verified,
      verified_rate: Number((rate * 100).toFixed(1)),
      target_rate: Number((minRate * 100).toFixed(1)),
      place_id_rate: Number(((withPlaceId / total) * 100).toFixed(1)),
      photo_rate: Number(((withPhoto / total) * 100).toFixed(1)),
      rating_rate: Number(((withRating / total) * 100).toFixed(1)),
    },
    fails:
      status === "fail"
        ? [`Verified rate ${(rate * 100).toFixed(1)}% < ${(warnFloor * 100).toFixed(0)}% (${unverifiedTitles.slice(0, 5).join("; ")})`]
        : [],
    warns:
      status === "warn"
        ? [`Verified rate ${(rate * 100).toFixed(1)}% < ${(minRate * 100).toFixed(0)}% (${unverifiedTitles.slice(0, 5).join("; ")})`]
        : [],
    unverifiedTitles,
  };
}

function checkDuplicates(itinerary) {
  const all = getAllActivities(itinerary);
  const seenPlaceIds = new Map();
  const seenTitles = [];
  const placeIdDups = [];
  const titleDups = [];

  for (const item of all) {
    const pid = item.activity?.placeId;
    if (pid) {
      if (seenPlaceIds.has(pid)) {
        placeIdDups.push(
          `${item.activity.title} (${item.dayLabel}) duplicates ${seenPlaceIds.get(pid)}`
        );
      } else {
        seenPlaceIds.set(pid, `${item.activity.title} (${item.dayLabel})`);
      }
    }

    const norm = normalizeTitle(item.activity?.title);
    if (norm) {
      for (const prev of seenTitles) {
        if (norm === prev.norm || tokenJaccard(norm, prev.norm) >= 0.8) {
          titleDups.push(
            `"${item.activity.title}" (${item.dayLabel}) ≈ "${prev.raw}" (${prev.dayLabel})`
          );
          break;
        }
      }
      seenTitles.push({ norm, raw: item.activity?.title, dayLabel: item.dayLabel });
    }
  }

  const totalDups = placeIdDups.length + titleDups.length;
  return {
    status: totalDups === 0 ? "pass" : "fail",
    metrics: {
      place_id_duplicates: placeIdDups.length,
      title_duplicates: titleDups.length,
    },
    fails: [...placeIdDups.slice(0, 5), ...titleDups.slice(0, 5)],
    warns: [],
  };
}

function buildDayToLegIndex(testCase, schedule) {
  const legs = Array.isArray(testCase.formData?.legs) ? testCase.formData.legs : [];
  if (legs.length <= 1) return schedule.map(() => 0);
  return schedule.map((day, idx) => {
    const date = String(day?.date || "");
    for (let l = 0; l < legs.length; l++) {
      if (legs[l].startDate && legs[l].endDate) {
        if (date >= legs[l].startDate && date <= legs[l].endDate) return l;
      }
    }
    let acc = 0;
    for (let l = 0; l < legs.length; l++) {
      acc += Number(legs[l].days) || 1;
      if (idx < acc) return l;
    }
    return legs.length - 1;
  });
}

function checkGeoCoherence(testCase, itinerary) {
  const schedule = Array.isArray(itinerary?.schedule) ? itinerary.schedule : [];
  const geoProfile = testCase.geoProfile || "urban";
  const maxHopCase = testCase.expectedAssertions?.maxIntraDayHopKm;
  const hopFailKm = maxHopCase ?? (geoProfile === "regional" ? 300 : 35);
  const hopWarnKm = maxHopCase
    ? Math.round(maxHopCase * 0.75)
    : geoProfile === "regional"
      ? 120
      : 15;
  const outlierFailKm = geoProfile === "regional" ? 250 : 50;

  const dayToLeg = buildDayToLegIndex(testCase, schedule);
  const legCoords = new Map();
  let invalidCoords = 0;
  const allHops = [];
  const hopFails = [];
  const hopWarns = [];
  const outlierFails = [];

  for (let dIdx = 0; dIdx < schedule.length; dIdx++) {
    const day = schedule[dIdx];
    const legIdx = dayToLeg[dIdx];
    const isTransitionDay =
      dIdx > 0 && dayToLeg[dIdx] !== dayToLeg[dIdx - 1];
    const ordered = [
      ...(Array.isArray(day?.morning) ? day.morning : []),
      ...(Array.isArray(day?.afternoon) ? day.afternoon : []),
      ...(Array.isArray(day?.evening) ? day.evening : []),
    ];

    const validInDay = [];
    for (const act of ordered) {
      if (!isValidCoord(act?.coordinates)) {
        invalidCoords++;
      } else {
        validInDay.push(act);
        if (!legCoords.has(legIdx)) legCoords.set(legIdx, []);
        legCoords.get(legIdx).push(act.coordinates);
      }
    }

    for (let i = 1; i < validInDay.length; i++) {
      const dist = haversineKm(validInDay[i - 1].coordinates, validInDay[i].coordinates);
      allHops.push(dist);
      if (!isTransitionDay) {
        if (dist > hopFailKm) {
          hopFails.push(
            `${day.day} (${day.date}): ${validInDay[i - 1].title} -> ${validInDay[i].title} = ${dist.toFixed(1)} km (limit ${hopFailKm} km)`
          );
        } else if (dist > hopWarnKm) {
          hopWarns.push(
            `${day.day} (${day.date}): ${validInDay[i - 1].title} -> ${validInDay[i].title} = ${dist.toFixed(1)} km`
          );
        }
      }
    }
  }

  const legMedians = new Map();
  for (const [legIdx, coords] of legCoords.entries()) {
    legMedians.set(legIdx, {
      lat: median(coords.map((c) => c.lat)),
      lng: median(coords.map((c) => c.lng)),
    });
  }

  for (let dIdx = 0; dIdx < schedule.length; dIdx++) {
    const day = schedule[dIdx];
    const legIdx = dayToLeg[dIdx];
    const isTransitionDay = dIdx > 0 && dayToLeg[dIdx] !== dayToLeg[dIdx - 1];
    const prevCentroid = isTransitionDay ? legMedians.get(dayToLeg[dIdx - 1]) : null;
    const centroid = legMedians.get(legIdx);
    if (!centroid) continue;
    for (const period of ["morning", "afternoon", "evening"]) {
      const items = Array.isArray(day?.[period]) ? day[period] : [];
      for (const act of items) {
        if (!isValidCoord(act?.coordinates)) continue;
        const d = haversineKm(act.coordinates, centroid);
        const matchesPrevLegMorning =
          isTransitionDay &&
          period === "morning" &&
          prevCentroid &&
          haversineKm(act.coordinates, prevCentroid) <= outlierFailKm;
        if (d > outlierFailKm && !matchesPrevLegMorning) {
          outlierFails.push(
            `${day.day}: "${act.title}" is ${d.toFixed(1)} km from leg median`
          );
        }
      }
    }
  }

  const fails = [];
  if (invalidCoords > 0) fails.push(`${invalidCoords} activities have invalid/(0,0) coordinates`);
  fails.push(...hopFails.slice(0, 5), ...outlierFails.slice(0, 5));

  return {
    status: fails.length ? "fail" : hopWarns.length ? "warn" : "pass",
    metrics: {
      geo_profile: geoProfile,
      hop_limit_km: hopFailKm,
      invalid_coords: invalidCoords,
      max_hop_km: allHops.length ? Number(Math.max(...allHops).toFixed(1)) : 0,
      median_hop_km: allHops.length ? Number(median(allHops).toFixed(1)) : 0,
      hop_failures: hopFails.length,
      centroid_outliers: outlierFails.length,
    },
    fails,
    warns: hopWarns.slice(0, 5),
  };
}

function checkPaceCompliance(testCase, itinerary) {
  const pace = testCase.formData?.pace || "Balanced";
  const schedule = Array.isArray(itinerary?.schedule) ? itinerary.schedule : [];
  let totalSlots = 0;
  let compliantSlots = 0;
  const violations = [];

  for (const day of schedule) {
    for (const period of ["morning", "afternoon", "evening"]) {
      totalSlots++;
      const count = Array.isArray(day?.[period]) ? day[period].length : 0;
      let ok = false;
      if (pace === "Relaxed") ok = count === 1;
      else if (pace === "Packed") ok = count >= 2 && count <= 3;
      else ok = count >= 1 && count <= 2;

      if (ok) compliantSlots++;
      else violations.push(`${day.day} ${period}: ${count} items (pace=${pace})`);
    }
  }

  const rate = totalSlots === 0 ? 0 : compliantSlots / totalSlots;
  const status = rate >= 0.9 ? "pass" : rate >= 0.75 ? "warn" : "fail";
  return {
    status,
    metrics: {
      pace,
      total_slots: totalSlots,
      compliant_slots: compliantSlots,
      slot_compliance_rate: Number((rate * 100).toFixed(1)),
    },
    fails: status === "fail" ? violations.slice(0, 5) : [],
    warns: status === "warn" ? violations.slice(0, 5) : [],
  };
}

function checkMultiCityLegs(testCase, itinerary) {
  const legs = Array.isArray(testCase.formData?.legs) ? testCase.formData.legs : [];
  if (legs.length <= 1) {
    return { status: "pass", metrics: { multi_city: false }, fails: [], warns: [] };
  }
  const schedule = Array.isArray(itinerary?.schedule) ? itinerary.schedule : [];
  const dayToLeg = buildDayToLegIndex(testCase, schedule);
  const fails = [];
  const warns = [];

  for (let dIdx = 0; dIdx < schedule.length; dIdx++) {
    const day = schedule[dIdx];
    const legIdx = dayToLeg[dIdx];
    const leg = legs[legIdx];
    const cityToken = String(leg?.destination || "")
      .split(",")[0]
      .trim()
      .toLowerCase();

    const acts = [
      ...(Array.isArray(day?.morning) ? day.morning : []),
      ...(Array.isArray(day?.afternoon) ? day.afternoon : []),
      ...(Array.isArray(day?.evening) ? day.evening : []),
    ];
    if (acts.length > 0 && cityToken) {
      const matched = acts.filter((a) => {
        const hay = `${a?.location || ""} ${a?.description || ""} ${a?.title || ""}`.toLowerCase();
        return hay.includes(cityToken);
      }).length;
      if (matched / acts.length < 0.6) {
        fails.push(
          `${day.day} (${day.date}): only ${matched}/${acts.length} activities mention expected leg "${leg.destination}"`
        );
      }
    }

    if (dIdx > 0 && dayToLeg[dIdx] !== dayToLeg[dIdx - 1]) {
      if ((day?.mainTransport || "").trim().length < 10) {
        warns.push(
          `Transition day ${day.day} (${day.date}) to ${leg.destination} missing mainTransport details`
        );
      }
    }
  }

  return {
    status: fails.length ? "fail" : warns.length ? "warn" : "pass",
    metrics: { multi_city: true, leg_count: legs.length, misaligned_days: fails.length },
    fails,
    warns,
  };
}

function checkForbiddenPatterns(testCase, itinerary) {
  const patterns = testCase.expectedAssertions?.forbiddenPatterns || [];
  if (!patterns.length) {
    return { status: "pass", metrics: { hits: 0 }, fails: [], warns: [] };
  }
  const haystack = JSON.stringify({
    tripTitle: itinerary?.tripTitle,
    summary: itinerary?.summary,
    schedule: itinerary?.schedule,
    travelTips: itinerary?.travelTips,
  }).toLowerCase();

  const hits = patterns.filter((p) => haystack.includes(String(p).toLowerCase()));
  return {
    status: hits.length === 0 ? "pass" : "fail",
    metrics: { hits: hits.length },
    fails: hits.map((h) => `Forbidden pattern found in output: "${h}"`),
    warns: [],
  };
}

function checkOption2AnchorOverlap(testCase, itinerary) {
  const anchors = testCase.expectedAssertions?.option1AnchorLandmarks || [];
  if (!anchors.length) return null;
  const maxOverlap = testCase.expectedAssertions?.maxOption1OverlapRate ?? 0.15;
  const all = getAllActivities(itinerary);
  if (!all.length) {
    return { status: "fail", metrics: { overlap_ratio: 100 }, fails: ["Zero activities"], warns: [] };
  }
  const hits = [];
  for (const item of all) {
    const text = `${item.activity?.title || ""} ${item.activity?.location || ""}`.toLowerCase();
    for (const anchor of anchors) {
      if (text.includes(anchor.toLowerCase())) {
        hits.push(`${item.activity?.title} (matched "${anchor}")`);
        break;
      }
    }
  }
  const ratio = hits.length / all.length;
  const status = ratio <= maxOverlap ? "pass" : ratio <= 0.25 ? "warn" : "fail";
  return {
    status,
    metrics: {
      total_activities: all.length,
      anchor_hits: hits.length,
      overlap_ratio: Number((ratio * 100).toFixed(1)),
    },
    fails: status === "fail" ? [`Option 2 anchor overlap ${(ratio * 100).toFixed(1)}% > 25% (${hits.join(", ")})`] : [],
    warns: status === "warn" ? [`Option 2 anchor overlap ${(ratio * 100).toFixed(1)}% > ${(maxOverlap * 100).toFixed(0)}% (${hits.join(", ")})`] : [],
  };
}

function checkExpectedPinnedSurvival(testCase, itinerary) {
  const expectedPins = testCase.expectedAssertions?.pinnedActivitiesToPreserve || [];
  if (!expectedPins.length) return null;
  const all = getAllActivities(itinerary);
  let preserved = 0;
  const fails = [];
  for (const pin of expectedPins) {
    const needle = pin.titleContains.toLowerCase();
    const foundExact = all.some(
      (x) =>
        x.dayLabel.toLowerCase() === pin.day.toLowerCase() &&
        x.period === pin.period &&
        String(x.activity?.title || "").toLowerCase().includes(needle)
    );
    if (foundExact) {
      preserved++;
    } else {
      const foundElsewhere = all.some((x) =>
        String(x.activity?.title || "").toLowerCase().includes(needle)
      );
      fails.push(
        `Pinned "${pin.titleContains}" (${pin.day} ${pin.period}) ${foundElsewhere ? "moved to wrong slot" : "dropped"}`
      );
    }
  }
  const rate = preserved / expectedPins.length;
  return {
    status: fails.length === 0 ? "pass" : "fail",
    metrics: {
      pinned_count: expectedPins.length,
      slot_preserved_rate: Number((rate * 100).toFixed(1)),
    },
    fails,
    warns: [],
  };
}

function checkAnchorAndRequestCoverage(testCase, itinerary) {
  const mustCover = testCase.expectedAssertions?.mustCoverAnchors || [];
  const requiredNotes = testCase.expectedAssertions?.requiredNoteMatches || [];
  if (!mustCover.length && !requiredNotes.length) return null;

  const haystack = JSON.stringify({
    tripTitle: itinerary?.tripTitle,
    summary: itinerary?.summary,
    schedule: itinerary?.schedule,
  }).toLowerCase();

  const matchGroup = (group) => {
    const terms = Array.isArray(group) ? group : [group];
    return terms.some((t) => haystack.includes(String(t).toLowerCase()));
  };

  const fails = [];
  const warns = [];

  let anchorHits = 0;
  const missedAnchors = [];
  for (const group of mustCover) {
    if (matchGroup(group)) {
      anchorHits++;
    } else {
      missedAnchors.push(Array.isArray(group) ? group[0] : String(group));
    }
  }

  const minRequired = testCase.expectedAssertions?.minAnchorMatches ?? mustCover.length;
  if (mustCover.length > 0 && anchorHits < minRequired) {
    fails.push(
      `Must-see anchor coverage ${anchorHits}/${mustCover.length} < required ${minRequired} (missing: ${missedAnchors.join(", ")})`
    );
  } else if (missedAnchors.length > 0) {
    warns.push(`Optional anchor(s) omitted: ${missedAnchors.join(", ")}`);
  }

  let noteHits = 0;
  const missedNotes = [];
  for (const group of requiredNotes) {
    if (matchGroup(group)) {
      noteHits++;
    } else {
      missedNotes.push(Array.isArray(group) ? group[0] : String(group));
    }
  }
  if (missedNotes.length > 0) {
    fails.push(`Missing explicit Travel Notes request(s): ${missedNotes.join(", ")}`);
  }

  return {
    status: fails.length > 0 ? "fail" : warns.length > 0 ? "warn" : "pass",
    metrics: {
      anchor_hits: anchorHits,
      anchor_total: mustCover.length,
      note_hits: noteHits,
      note_total: requiredNotes.length,
    },
    fails,
    warns,
  };
}

function checkDurationCoverage(itinerary) {
  const all = getAllActivities(itinerary);
  if (!all.length) {
    return { status: "fail", metrics: { duration_rate: 0 }, fails: ["Zero activities"], warns: [] };
  }
  const withDuration = all.filter(
    (x) => typeof x.activity?.estimatedDuration === "string" && x.activity.estimatedDuration.trim().length >= 3
  ).length;
  const rate = withDuration / all.length;
  const pct = Number((rate * 100).toFixed(1));
  const status = rate >= 0.9 ? "pass" : rate >= 0.5 ? "warn" : "warn";
  return {
    status,
    metrics: {
      total_activities: all.length,
      with_duration: withDuration,
      duration_rate: pct,
    },
    fails: [],
    warns: rate < 0.9 ? [`Only ${withDuration}/${all.length} (${pct}%) activities include estimatedDuration`] : [],
  };
}

function checkStationToStationTransit(testCase, itinerary) {
  const legs = testCase.formData?.legs || [];
  if (legs.length < 2 && !testCase.expectedAssertions?.requireStationToStationTransit) return null;

  const schedule = itinerary?.schedule || [];
  const transitionDays = [];
  let cursor = 0;
  for (let i = 0; i < legs.length; i++) {
    if (i > 0 && schedule[cursor]) {
      transitionDays.push({
        dayLabel: schedule[cursor].day || `Day ${cursor + 1}`,
        from: legs[i - 1].destination,
        to: legs[i].destination,
        mainTransport: String(schedule[cursor].mainTransport || "").trim(),
      });
    }
    cursor += Number(legs[i].days || 0);
  }

  const fails = [];
  const warns = [];
  const stationHintRe = /(station|airport|terminal|shinkansen|eurostar|tgv|frecciarossa|ferry|port|flight|line|express|rail)/i;
  const durationHintRe = /(\d+\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes))/i;

  for (const td of transitionDays) {
    if (!td.mainTransport || td.mainTransport.length < 15) {
      fails.push(
        `${td.dayLabel} (${td.from} -> ${td.to}) missing detailed station-to-station mainTransport`
      );
    } else {
      const hasStationOrLine = stationHintRe.test(td.mainTransport);
      const hasDuration = durationHintRe.test(td.mainTransport);
      if (!hasStationOrLine) {
        fails.push(
          `${td.dayLabel} mainTransport "${td.mainTransport}" lacks station/airport/line details`
        );
      } else if (!hasDuration) {
        warns.push(
          `${td.dayLabel} mainTransport "${td.mainTransport}" lacks approximate travel duration`
        );
      }
    }
  }

  return {
    status: fails.length > 0 ? "fail" : warns.length > 0 ? "warn" : "pass",
    metrics: { transition_days_checked: transitionDays.length },
    fails,
    warns,
  };
}

async function runLlmJudge(testCase, itinerary) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: "skipped",
      reason: "GEMINI_API_KEY not set",
    };
  }
  const model = process.env.GEMINI_JUDGE_MODEL?.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const judgePrompt = `You are an expert travel editor and QA judge grading an AI-generated travel itinerary on a strict 1-5 scale (1=Fail, 3=Acceptable, 5=Excellent).

USER REQUEST (TripFormData):
${JSON.stringify(testCase.formData, null, 2)}

EXPECTED CONSTRAINTS / ASSERTIONS:
${JSON.stringify(testCase.expectedAssertions || {}, null, 2)}

GENERATED ITINERARY:
${JSON.stringify(itinerary, null, 2)}

Grade each of the 5 dimensions strictly from 1 to 5 (integers or 0.5 increments):
1. mustSeeAndRequestCoverage (25%): For Option 1 (unless offbeat requested), covers the destination's iconic flagship landmarks proportional to trip length AND fulfills every explicit request in preferences/Travel Notes (e.g., Pokémon, sumo, university tour, Broadway).
2. timeBudgetAndPaceRealism (25%): Even on Packed pace, every day is physically doable accounting for queues, ferries, museums, showtimes, and transit. Never stacks impossible heavy anchors (e.g., Statue of Liberty + 9/11 + major museum + Broadway) in one day. Per-stop estimatedDuration is realistic.
3. transitAndGeoLogistics (20%): Tight neighborhood clustering per day, no cross-city zig-zagging, and on every inter-city transition day, mainTransport specifies exact departure station/airport -> arrival station/airport, line/carrier, and travel time.
4. culturalAndLocalRealism (15%): Accurate local dining hours (e.g., no 5:30-7:00 PM sit-down dinners in Spain), realistic toddler/family/accessibility stops, Day-1 jet-lag buffer for family/long-haul trips, and seasonal accuracy.
5. specificityAndEditorialAppeal (15%): Real named venues (no generic filler), warm Modern Editorial voice (zero legacy nautical terms), and "Would I actually take this trip?" delight.

Return ONLY valid JSON matching this schema:
{
  "mustSeeAndRequestCoverage": { "score": 1-5, "note": "1 sentence" },
  "timeBudgetAndPaceRealism": { "score": 1-5, "note": "1 sentence" },
  "transitAndGeoLogistics": { "score": 1-5, "note": "1 sentence" },
  "culturalAndLocalRealism": { "score": 1-5, "note": "1 sentence" },
  "specificityAndEditorialAppeal": { "score": 1-5, "note": "1 sentence" },
  "topIssue": "single most important flaw or 'None'"
}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: judgePrompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) {
    const txt = await res.text();
    return { status: "error", reason: `Judge HTTP ${res.status}: ${txt.slice(0, 160)}` };
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(text);

  const s1 = Number(parsed?.mustSeeAndRequestCoverage?.score || 0);
  const s2 = Number(parsed?.timeBudgetAndPaceRealism?.score || 0);
  const s3 = Number(parsed?.transitAndGeoLogistics?.score || 0);
  const s4 = Number(parsed?.culturalAndLocalRealism?.score || 0);
  const s5 = Number(parsed?.specificityAndEditorialAppeal?.score || 0);
  const overallScore = Number((0.25 * s1 + 0.25 * s2 + 0.2 * s3 + 0.15 * s4 + 0.15 * s5).toFixed(2));

  return {
    status: overallScore >= 4.2 ? "pass" : overallScore >= 3.9 ? "warn" : "fail",
    model,
    overallScore,
    dimensions: {
      mustSeeAndRequestCoverage: parsed.mustSeeAndRequestCoverage,
      timeBudgetAndPaceRealism: parsed.timeBudgetAndPaceRealism,
      transitAndGeoLogistics: parsed.transitAndGeoLogistics,
      culturalAndLocalRealism: parsed.culturalAndLocalRealism,
      specificityAndEditorialAppeal: parsed.specificityAndEditorialAppeal,
    },
    topIssue: parsed.topIssue || "None",
  };
}

function scoreCase(testCase, record) {
  const checks = {
    schema: checkSchemaAndCompleteness(testCase, record.itinerary, record.telemetry),
    places: checkPlacesVerification(testCase, record.itinerary),
    duplicates: checkDuplicates(record.itinerary),
    geo: checkGeoCoherence(testCase, record.itinerary),
    pace: checkPaceCompliance(testCase, record.itinerary),
    multiCity: checkMultiCityLegs(testCase, record.itinerary),
    duration: checkDurationCoverage(record.itinerary),
    forbidden: checkForbiddenPatterns(testCase, record.itinerary),
  };
  const anchorCheck = checkAnchorAndRequestCoverage(testCase, record.itinerary);
  if (anchorCheck) checks.anchors = anchorCheck;

  const transitCheck = checkStationToStationTransit(testCase, record.itinerary);
  if (transitCheck) checks.stationTransit = transitCheck;

  const opt2Check = checkOption2AnchorOverlap(testCase, record.itinerary);
  if (opt2Check) checks.option2Overlap = opt2Check;

  const pinCheck = checkExpectedPinnedSurvival(testCase, record.itinerary);
  if (pinCheck) checks.refinementPins = pinCheck;

  const statuses = Object.values(checks).map((c) => c.status);
  const overall = statuses.includes("fail")
    ? "fail"
    : statuses.includes("warn")
      ? "warn"
      : "pass";

  return {
    id: testCase.id,
    name: testCase.name,
    category: testCase.category,
    overall,
    telemetry: record.telemetry,
    checks,
    judge: record.judge || null,
  };
}

function selectPinnedTargets(itinerary, maxPins = 3) {
  const all = getAllActivities(itinerary);
  const picked = [];
  const usedDays = new Set();
  for (const item of all) {
    if (usedDays.has(item.date)) continue;
    picked.push(item);
    usedDays.add(item.date);
    if (picked.length >= maxPins) break;
  }
  return picked;
}

function applyPinsToItinerary(itinerary, pinnedTargets) {
  const clone = structuredClone(itinerary);
  for (const day of clone.schedule || []) {
    for (const period of ["morning", "afternoon", "evening"]) {
      for (const act of day[period] || []) {
        const isPinned = pinnedTargets.some(
          (p) => p.date === day.date && p.period === period && activitiesMatch(p.activity, act)
        );
        if (isPinned) act.pinned = true;
      }
    }
  }
  return clone;
}

// ---------------------------------------------------------------------------
// Scorecard Rendering
// ---------------------------------------------------------------------------

function renderScorecardMarkdown(runMeta, results) {
  const lines = [
    `# TripGen Itinerary Quality Eval Scorecard`,
    ``,
    `- **Run ID:** \`${runMeta.runId}\``,
    `- **Timestamp:** ${runMeta.timestamp}`,
    `- **Endpoint:** \`${runMeta.endpoint}\``,
    `- **Auth Mode:** \`${runMeta.authMode}\``,
    `- **Cases Scored:** ${results.length} / ${runMeta.totalDatasetCases}`,
    ``,
  ];

  const passCount = results.filter((r) => r.overall === "pass").length;
  const warnCount = results.filter((r) => r.overall === "warn").length;
  const failCount = results.filter((r) => r.overall === "fail").length;
  const avgVerified = results.length
    ? (
        results.reduce((s, r) => s + (r.checks.places.metrics.verified_rate || 0), 0) /
        results.length
      ).toFixed(1)
    : "0.0";
  const zeroDupRate = results.length
    ? (
        (results.filter((r) => r.checks.duplicates.status === "pass").length /
          results.length) *
        100
      ).toFixed(1)
    : "0.0";
  const geoPassRate = results.length
    ? (
        (results.filter((r) => r.checks.geo.status !== "fail").length / results.length) *
        100
      ).toFixed(1)
    : "0.0";

  const judgedResults = results.filter((r) => typeof r.judge?.overallScore === "number");
  const avgJudge = judgedResults.length
    ? (
        judgedResults.reduce((s, r) => s + r.judge.overallScore, 0) / judgedResults.length
      ).toFixed(2)
    : null;
  const avgDuration = results.length
    ? (
        results.reduce((s, r) => s + (r.checks.duration?.metrics?.duration_rate || 0), 0) /
        results.length
      ).toFixed(1)
    : "0.0";

  lines.push(
    `## Aggregate Summary`,
    ``,
    `| Metric | Value | Target Gate |`,
    `| :--- | :---: | :---: |`,
    `| Overall Pass / Warn / Fail | **${passCount}** / ${warnCount} / **${failCount}** | >= 80% Pass |`,
    `| Avg Google Places Verified Rate | **${avgVerified}%** | >= 85% |`,
    `| Avg Per-Stop Duration Coverage | **${avgDuration}%** | >= 90% |`,
    `| Zero-Duplicate Trips | **${zeroDupRate}%** | 100% |`,
    `| Geo-Coherence (No Hard Fails) | **${geoPassRate}%** | >= 95% |`,
    ...(avgJudge !== null
      ? [`| Avg LLM-as-a-Judge Score (${judgedResults.length} trips) | **${avgJudge} / 5.0** | >= 4.20 / 5.0 |`]
      : []),
    ``,
    `## Per-Case Results`,
    ``,
    `| Case ID | Category | Overall | Judge | Verified % | Dups | Max Hop (km) | Pace % | TTFB / Total | Notes |`,
    `| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |`
  );

  for (const r of results) {
    const icon = r.overall === "pass" ? "PASS" : r.overall === "warn" ? "WARN" : "FAIL";
    const judgeStr =
      typeof r.judge?.overallScore === "number" ? `${r.judge.overallScore.toFixed(2)}` : "-";
    const dups =
      (r.checks.duplicates.metrics.place_id_duplicates || 0) +
      (r.checks.duplicates.metrics.title_duplicates || 0);
    const ttfb = r.telemetry?.ttfb_ms != null ? `${(r.telemetry.ttfb_ms / 1000).toFixed(1)}s` : "-";
    const total = r.telemetry?.total_ms != null ? `${(r.telemetry.total_ms / 1000).toFixed(1)}s` : "-";
    const allFails = Object.values(r.checks).flatMap((c) => c.fails || []);
    const allWarns = Object.values(r.checks).flatMap((c) => c.warns || []);
    const note = (allFails[0] || allWarns[0] || r.judge?.topIssue || "OK")
      .replace(/\|/g, "/")
      .slice(0, 90);
    lines.push(
      `| \`${r.id}\` | ${r.category} | **${icon}** | ${judgeStr} | ${r.checks.places.metrics.verified_rate}% | ${dups} | ${r.checks.geo.metrics.max_hop_km} | ${r.checks.pace.metrics.slot_compliance_rate}% | ${ttfb} / ${total} | ${note} |`
    );
  }

  lines.push(``, `## Detailed Failures & Warnings`, ``);
  for (const r of results) {
    const issues = Object.entries(r.checks).flatMap(([k, c]) => [
      ...(c.fails || []).map((f) => `- **[FAIL][${k}]** ${f}`),
      ...(c.warns || []).map((w) => `- **[WARN][${k}]** ${w}`),
    ]);
    if (r.judge?.dimensions) {
      issues.push(
        `- **[JUDGE ${r.judge.overallScore.toFixed(2)}/5.0]** Top issue: ${r.judge.topIssue}`
      );
    }
    if (issues.length) {
      lines.push(`### \`${r.id}\` — ${r.name}`, ...issues, ``);
    }
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv);

  if (!fs.existsSync(args.dataset)) {
    console.error(`Dataset not found: ${args.dataset}`);
    process.exit(1);
  }
  const dataset = JSON.parse(fs.readFileSync(args.dataset, "utf8"));
  const allCases = Array.isArray(dataset.cases) ? dataset.cases : dataset;

  const selectedCases = allCases.filter((c) =>
    args.caseIds ? args.caseIds.has(c.id) : true
  );

  // Offline re-scoring mode (supports --judge to score saved runs with LLM-as-a-Judge)
  if (args.scoreOnly) {
    const dir = args.scoreOnly;
    const results = [];
    for (const tc of selectedCases) {
      const fp = path.join(dir, `${tc.id}.json`);
      if (!fs.existsSync(fp)) continue;
      const saved = JSON.parse(fs.readFileSync(fp, "utf8"));
      if (args.judge && saved.itinerary?.schedule?.length) {
        console.log(`  [JUDGE] ${tc.id}...`);
        saved.judge = await runLlmJudge(tc, saved.itinerary);
        fs.writeFileSync(fp, JSON.stringify(saved, null, 2));
      }
      results.push(scoreCase(tc, saved));
    }
    const md = renderScorecardMarkdown(
      {
        runId: path.basename(dir),
        timestamp: new Date().toISOString(),
        endpoint: args.endpoint,
        authMode: args.judge ? "offline-score-only+judge" : "offline-score-only",
        totalDatasetCases: allCases.length,
      },
      results
    );
    fs.writeFileSync(path.join(dir, "scorecard.md"), md);
    fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify(results, null, 2));
    console.log(md);
    return;
  }

  if (!args.live) {
    console.error(
      "Refusing to run live AI calls without --live (or ALLOW_LIVE_AI_EVAL=1). Use --score-only <dir> for offline scoring."
    );
    process.exit(2);
  }

  const runId = args.resume
    ? path.basename(args.resume)
    : new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = args.resume || args.out || path.join("eval-results", runId);
  fs.mkdirSync(outDir, { recursive: true });

  const { headers, mode: authMode } = await resolveAuthHeaders();
  console.log(
    `Starting TripGen live eval | run=${runId} | auth=${authMode} | cases=${selectedCases.length} | limit=${args.limit} | judge=${args.judge}`
  );

  let liveCalls = 0;
  let rateLimited = false;
  const results = [];

  for (const tc of selectedCases) {
    const outFile = path.join(outDir, `${tc.id}.json`);
    if (args.resume && fs.existsSync(outFile)) {
      console.log(`  [SKIP/RESUME] ${tc.id} (already saved)`);
      const saved = JSON.parse(fs.readFileSync(outFile, "utf8"));
      if (args.judge && !saved.judge?.overallScore && saved.itinerary?.schedule?.length) {
        saved.judge = await runLlmJudge(tc, saved.itinerary);
        fs.writeFileSync(outFile, JSON.stringify(saved, null, 2));
      }
      results.push(scoreCase(tc, saved));
      continue;
    }

    if (liveCalls + 1 > args.limit) {
      console.log(`  [LIMIT] Stopping before ${tc.id} (would exceed --limit ${args.limit})`);
      break;
    }

    console.log(`  [RUN] ${tc.id} — ${tc.name}...`);
    try {
      const payload = {
        formData: tc.formData,
        optionNumber: tc.optionNumber || 1,
      };
      if (tc.existingOptionContext) {
        payload.existingOptionContext = tc.existingOptionContext;
      }
      if (tc.refinementInstructions) {
        payload.refinementInstructions = tc.refinementInstructions;
      }
      if (tc.previousItinerary) {
        payload.previousItinerary = tc.previousItinerary;
      }

      const res = await callGenerateStream(args.endpoint, headers, payload);
      liveCalls++;

      const record = {
        caseId: tc.id,
        capturedAt: new Date().toISOString(),
        itinerary: res.itinerary,
        telemetry: res.telemetry,
      };

      if (args.judge && res.itinerary?.schedule?.length) {
        record.judge = await runLlmJudge(tc, res.itinerary);
      }

      fs.writeFileSync(outFile, JSON.stringify(record, null, 2));
      const scored = scoreCase(tc, record);
      results.push(scored);
      const judgeLog =
        typeof scored.judge?.overallScore === "number"
          ? ` | judge=${scored.judge.overallScore.toFixed(2)}/5`
          : "";
      console.log(
        `    -> ${scored.overall.toUpperCase()}${judgeLog} | verified=${scored.checks.places.metrics.verified_rate}% | maxHop=${scored.checks.geo.metrics.max_hop_km}km | total=${(res.telemetry.total_ms / 1000).toFixed(1)}s`
      );

      if (args.delayMs > 0) {
        await new Promise((r) => setTimeout(r, args.delayMs));
      }
    } catch (err) {
      if (err.status === 429) {
        console.warn(`  [RATE LIMITED 429] ${err.message}`);
        console.warn(`  Resume later with: node scripts/eval-itineraries.mjs --live --resume ${outDir}`);
        rateLimited = true;
        break;
      }
      console.error(`  [ERROR] ${tc.id}: ${err.message}`);
      const failedRecord = {
        caseId: tc.id,
        capturedAt: new Date().toISOString(),
        error: err.message,
        itinerary: { schedule: [] },
        telemetry: { stream_error: err.message },
      };
      fs.writeFileSync(outFile, JSON.stringify(failedRecord, null, 2));
      results.push(scoreCase(tc, failedRecord));
    }
  }

  const md = renderScorecardMarkdown(
    {
      runId,
      timestamp: new Date().toISOString(),
      endpoint: args.endpoint,
      authMode,
      totalDatasetCases: allCases.length,
    },
    results
  );
  fs.writeFileSync(path.join(outDir, "scorecard.md"), md);
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(results, null, 2));
  console.log(`\nSaved scorecard to ${path.join(outDir, "scorecard.md")}`);
  if (rateLimited) {
    process.exitCode = 0; // Partial baseline captured cleanly
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
