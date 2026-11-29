import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { GoogleGenAI, Type } from "@google/genai";
import * as crypto from "crypto";

initializeApp();
const db = getFirestore();
const adminAuth = getAuth();

const geminiApiKey = defineSecret("GEMINI_API_KEY");

const GUEST_DAILY_LIMIT = 1;
const USER_DAILY_LIMIT = 15;

interface TravelerInfo {
  count: number;
  ages: string;
}

interface TripFormData {
  destination: string;
  startDate: string;
  endDate: string;
  travelers: TravelerInfo;
  mode: string;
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
  };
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
  clientIp: string
): Promise<void> {
  const isSignedIn = Boolean(uid && !isAnonymous);
  const limit = isSignedIn ? USER_DAILY_LIMIT : GUEST_DAILY_LIMIT;
  const actorKey = isSignedIn ? `u_${uid}` : `ip_${hashIdentifier(clientIp)}`;
  const docId = `${getTodayUtcKey()}_${actorKey}`;
  const ref = db.collection("rate_limits").doc(docId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const currentCount = snap.exists ? (snap.data()?.count as number) || 0 : 0;

    if (currentCount >= limit) {
      if (!isSignedIn) {
        throw new HttpsError(
          "resource-exhausted",
          "You've used your free guest trip for today. Sign in for free to keep planning and saving trips!"
        );
      }
      throw new HttpsError(
        "resource-exhausted",
        "Daily itinerary generation limit reached. Please try again tomorrow."
      );
    }

    tx.set(
      ref,
      {
        count: FieldValue.increment(1),
        updatedAt: Date.now(),
        actorType: isSignedIn ? "user" : "guest",
      },
      { merge: true }
    );
  });
}

function buildSingleOptionPrompt(
  formData: TripFormData,
  optionNumber: 1 | 2,
  refinementInstructions?: string,
  previousItinerary?: unknown,
  existingOptionContext?: { tripTitle: string; summary: string },
  ndjsonMode = false
): string {
  let prompt = `
Create 1 thorough, adventure-themed travel itinerary option (Option ${optionNumber}) for a trip to ${formData.destination}.

Trip Details:
- Dates: ${formData.startDate} to ${formData.endDate}
- Travelers: ${formData.travelers?.count ?? 1} person(s), Ages: ${formData.travelers?.ages ?? "25"}
- Adventure Mode: ${formData.mode}
- Specific Likes/Dislikes: ${formData.preferences || "None specified"}

CRITICAL REQUIREMENTS:
1. Split EACH day into Morning, Afternoon, and Evening activities. Do not leave time slots empty.
2. Provide estimated Latitude and Longitude (numbers) for EVERY activity.
3. Recommend 3 specific accommodations (1 Budget, 1 Mid-Range, 1 Luxury) for this itinerary.
4. Generate 3-4 distinct community/official links (Reddit search URL, TripAdvisor forum search URL, official tourism board).
5. Include weather expectations with average temperatures in BOTH Celsius and Fahrenheit.
`;

  if (optionNumber === 2 && existingOptionContext) {
    prompt += `
ALTERNATIVE OPTION REQUIREMENT:
The user already has Option 1 titled "${existingOptionContext.tripTitle}" (${existingOptionContext.summary}).
Make Option 2 a DISTINCTLY DIFFERENT itinerary with different neighborhoods, activities, pacing, and vibe while still fitting the trip details.
`;
  }

  if (refinementInstructions) {
    prompt += `
REFINEMENT INSTRUCTIONS:
Adjust the previous itinerary strictly according to this user feedback while keeping what already works well:
"${refinementInstructions}"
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
{"type":"day","day":{"date":"YYYY-MM-DD","day":"Day 1","mainTransport":"...","morning":[{"title":"...","description":"...","location":"...","coordinates":{"lat":0.0,"lng":0.0},"link":"https://..."}],"afternoon":[...],"evening":[...]}}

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
  required: ["title", "description", "location", "link", "coordinates"],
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
                  description: "e.g. 'Reddit: Tips for London'",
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

function tryParseJsonLine(line: string): Record<string, unknown> | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("```")) return null;
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Streaming SSE endpoint (Optimization 1: single option on demand + Optimization 2: progressive streaming).
 */
export const generateItineraryStream = onRequest(
  {
    cors: true,
    secrets: [geminiApiKey],
    timeoutSeconds: 120,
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

    if (!formData.destination || !formData.startDate || !formData.endDate) {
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

    try {
      await enforceRateLimit(uid, isAnonymous, clientIp);
    } catch (err: unknown) {
      const message =
        err instanceof HttpsError
          ? err.message
          : "Rate limit exceeded. Please sign in or try again tomorrow.";
      res.status(429).json({ error: message });
      return;
    }

    const apiKey = geminiApiKey.value();
    if (!apiKey) {
      res.status(500).json({ error: "Server GEMINI_API_KEY secret is not configured." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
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

        let newlineIdx = buffer.indexOf("\n");
        while (newlineIdx !== -1) {
          const line = buffer.slice(0, newlineIdx);
          buffer = buffer.slice(newlineIdx + 1);
          const parsed = tryParseJsonLine(line);
          if (parsed && typeof parsed.type === "string") {
            sendEvent(parsed);
          }
          newlineIdx = buffer.indexOf("\n");
        }
      }

      // Flush any trailing final JSON line without a trailing newline
      if (buffer.trim()) {
        const parsed = tryParseJsonLine(buffer);
        if (parsed && typeof parsed.type === "string") {
          sendEvent(parsed);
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
 * Non-streaming Callable fallback (generates 1 option on demand).
 */
export const generateItinerary = onCall(
  {
    secrets: [geminiApiKey],
    timeoutSeconds: 120,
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

    if (!formData.destination || !formData.startDate || !formData.endDate) {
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

    await enforceRateLimit(uid, isAnonymous, clientIp);

    const apiKey = geminiApiKey.value();
    if (!apiKey) {
      throw new HttpsError(
        "failed-precondition",
        "Server GEMINI_API_KEY secret is not configured."
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildSingleOptionPrompt(
      formData,
      optionNumber,
      refinementInstructions,
      previousItinerary,
      existingOptionContext,
      false
    );

    try {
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

      return JSON.parse(response.text);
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
