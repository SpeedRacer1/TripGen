import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { GoogleGenAI, Type } from "@google/genai";
import * as crypto from "crypto";

initializeApp();
const db = getFirestore();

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

const itineraryResponseSchema = {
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

export const generateItinerary = onCall(
  {
    secrets: [geminiApiKey],
    timeoutSeconds: 120,
    memory: "512MiB",
    // Set enforceAppCheck: true after configuring Firebase App Check in the console
    enforceAppCheck: false,
  },
  async (request) => {
    const data = request.data as GenerateItineraryRequest | undefined;
    if (!data?.formData) {
      throw new HttpsError("invalid-argument", "Missing trip formData.");
    }

    const { formData, refinementInstructions, previousItinerary } = data;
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

    let prompt = `
    Create 2 distinct, adventure-themed travel itinerary options for a trip to ${formData.destination}.
    
    Trip Details:
    - Dates: ${formData.startDate} to ${formData.endDate}
    - Travelers: ${formData.travelers?.count ?? 1} person(s), Ages: ${formData.travelers?.ages ?? "25"}
    - Adventure Mode: ${formData.mode}
    - Specific Likes/Dislikes: ${formData.preferences || "None specified"}
    
    CRITICAL REQUIREMENTS:
    1. Provide 2 DIFFERENT trip options.
    2. Split EACH day into Morning, Afternoon, and Evening activities.
    3. Be THOROUGH. Do not leave time slots empty.
    4. Provide estimated Latitude and Longitude for EVERY activity.
    5. **ACCOMMODATION**: Recommend 3 specific places to stay (1 Budget, 1 Mid-Range, 1 Luxury) for this specific itinerary.
    6. **COMMUNITY LINKS**: Generate 3-4 distinct search URLs or direct links for:
       - A Reddit search URL for tips on this specific destination and trip duration (e.g. "5 days in London reddit").
       - A TripAdvisor forum search URL.
       - An official tourism board link.
  `;

    if (refinementInstructions) {
      prompt += `

    REFINEMENT INSTRUCTIONS:
    The user wants to adjust the previous options. Keep what already works well and strictly apply this feedback:
    "${refinementInstructions}"
    `;
      if (previousItinerary) {
        prompt += `

    PREVIOUS ITINERARY TO ADJUST (JSON):
    ${JSON.stringify(previousItinerary)}
    `;
      }
    }

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: "application/json",
          responseSchema: itineraryResponseSchema,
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
