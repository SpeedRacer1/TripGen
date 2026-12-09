import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { Firestore, FieldValue } from "firebase-admin/firestore";
import { GoogleGenAI, Type } from "@google/genai";
import * as crypto from "crypto";
import type {
  BookingImportAttachment,
  GeneratedItineraryOption,
  ParsedBookingImportResult,
  TripFormData,
  TripLeg,
} from "./index";

const GRAPH_API_VERSION = "v25.0";
const GLOBAL_DAILY_HEADLESS_LIMIT = 100;
const MAX_HEADLESS_DAYS = 14;
const MAX_WHATSAPP_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB
const UNCLAIMED_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CLAIM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const ALLOWED_MEDIA_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const whatsappVerifyToken = defineSecret("WHATSAPP_VERIFY_TOKEN");
export const whatsappAppSecret = defineSecret("WHATSAPP_APP_SECRET");
export const whatsappAccessToken = defineSecret("WHATSAPP_ACCESS_TOKEN");
export const whatsappPhoneNumberId = defineSecret("WHATSAPP_PHONE_NUMBER_ID");

interface SessionTurn {
  role: "user" | "assistant";
  text: string;
  at: number;
}

interface WhatsAppSession {
  turns: SessionTurn[];
  activeTripId?: string;
  pendingPdfBooking?: ParsedBookingImportResult | null;
  updatedAt: number;
  expiresAt: number;
}

interface WhatsAppDeps {
  db: Firestore;
  geminiApiKey: ReturnType<typeof defineSecret>;
  googlePlacesApiKey: ReturnType<typeof defineSecret>;
  getPlacesApiKey: () => string | null;
  hashIdentifier: (raw: string) => string;
  getTodayUtcKey: () => string;
  runItineraryGeneration: (
    ai: GoogleGenAI,
    formData: TripFormData,
    placesApiKey: string | null,
    options?: {
      refinementInstructions?: string;
      previousItinerary?: unknown;
      optionNumber?: 1 | 2;
    }
  ) => Promise<{ options: GeneratedItineraryOption[] }>;
  extractBookingsFromPayload: (
    ai: GoogleGenAI,
    attachments: BookingImportAttachment[],
    rawText: string
  ) => Promise<ParsedBookingImportResult>;
}

function normalizePhone(raw: string): string {
  return raw.replace(/[^0-9]/g, "");
}

const CALLING_CODE_PREFIXES: Array<[string, string, string]> = [
  ["971", "United Arab Emirates", "AE"],
  ["353", "Ireland", "IE"],
  ["351", "Portugal", "PT"],
  ["91", "India", "IN"],
  ["81", "Japan", "JP"],
  ["82", "South Korea", "KR"],
  ["65", "Singapore", "SG"],
  ["61", "Australia", "AU"],
  ["64", "New Zealand", "NZ"],
  ["55", "Brazil", "BR"],
  ["52", "Mexico", "MX"],
  ["49", "Germany", "DE"],
  ["44", "United Kingdom", "GB"],
  ["41", "Switzerland", "CH"],
  ["39", "Italy", "IT"],
  ["34", "Spain", "ES"],
  ["33", "France", "FR"],
  ["31", "Netherlands", "NL"],
  ["1", "United States / Canada", "US"],
];

function inferCountryFromWaId(waId: string): { country: string; countryCode: string } {
  const digits = normalizePhone(waId);
  for (const [prefix, country, countryCode] of CALLING_CODE_PREFIXES) {
    if (digits.startsWith(prefix)) {
      return { country, countryCode };
    }
  }
  return { country: "Unknown", countryCode: "" };
}

function isSenderAllowed(waId: string): boolean {
  const rawAllowlist = (process.env.HEADLESS_ALLOWLIST || "").trim();
  if (!rawAllowlist) return true;
  const normalized = normalizePhone(waId);
  const allowed = rawAllowlist
    .split(",")
    .map((entry) => normalizePhone(entry.trim()))
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return allowed.includes(normalized);
}

function verifyMetaSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | string[] | undefined,
  appSecret: string
): boolean {
  if (!rawBody || !appSecret) return false;
  const header = Array.isArray(signatureHeader)
    ? signatureHeader[0]
    : signatureHeader;
  if (!header || !header.startsWith("sha256=")) return false;
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(header.trim());
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function createClaimToken(senderHash: string, secret: string): string {
  const exp = Date.now() + CLAIM_TOKEN_TTL_MS;
  const payload = `${senderHash}.${exp}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

function verifyClaimToken(
  token: string,
  secret: string
): { senderHash: string } | null {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split(".");
    if (parts.length !== 3) return null;
    const [senderHash, expStr, providedSig] = parts;
    const exp = Number(expStr);
    if (!senderHash || !Number.isFinite(exp) || Date.now() > exp) return null;
    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(`${senderHash}.${expStr}`)
      .digest("base64url");
    const a = Buffer.from(expectedSig);
    const b = Buffer.from(providedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return { senderHash };
  } catch {
    return null;
  }
}

async function sendWhatsAppText(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  body: string
): Promise<void> {
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: {
        preview_url: true,
        body: body.slice(0, 4000),
      },
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("WhatsApp send error:", response.status, errText.slice(0, 400));
  }
}

async function sendWhatsAppItineraryCard(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  params: {
    imageUrl: string;
    bodyText: string;
    footerText: string;
    buttonLabel: string;
    buttonUrl: string;
    fallbackText: string;
  }
): Promise<void> {
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        header: {
          type: "image",
          image: {
            link: params.imageUrl,
          },
        },
        body: {
          text: params.bodyText.slice(0, 1024),
        },
        footer: {
          text: params.footerText.slice(0, 60),
        },
        action: {
          name: "cta_url",
          parameters: {
            display_text: params.buttonLabel.slice(0, 20),
            url: params.buttonUrl,
          },
        },
      },
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error(
      "WhatsApp interactive card error (falling back to text):",
      response.status,
      errText.slice(0, 400)
    );
    await sendWhatsAppText(phoneNumberId, accessToken, to, params.fallbackText);
  }
}

async function downloadWhatsAppMedia(
  mediaId: string,
  accessToken: string,
  declaredMimeType?: string
): Promise<BookingImportAttachment | null> {
  const metaRes = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(mediaId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!metaRes.ok) {
    console.error("Failed to fetch WhatsApp media metadata:", metaRes.status);
    return null;
  }
  const metaJson = (await metaRes.json()) as {
    url?: string;
    mime_type?: string;
    file_size?: number;
  };
  const mimeType = (metaJson.mime_type || declaredMimeType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!metaJson.url || !ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
    return null;
  }
  if (
    typeof metaJson.file_size === "number" &&
    metaJson.file_size > MAX_WHATSAPP_MEDIA_BYTES
  ) {
    return null;
  }

  const binRes = await fetch(metaJson.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!binRes.ok) return null;
  const arrBuf = await binRes.arrayBuffer();
  if (arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_WHATSAPP_MEDIA_BYTES) {
    return null;
  }
  return {
    mimeType,
    base64Data: Buffer.from(arrBuf).toString("base64"),
  };
}

function addDaysIso(startIso: string, deltaDays: number): string {
  const m = startIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return startIso;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(utc + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

function clampDateRange(startDate?: string, endDate?: string, fallbackDays = 4): {
  startDate: string;
  endDate: string;
} {
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  const defaultStart = new Date(Date.now() + 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const start = startDate && isoRegex.test(startDate) ? startDate : defaultStart;
  const clampedDays = Math.max(1, Math.min(MAX_HEADLESS_DAYS, fallbackDays));

  if (!endDate || !isoRegex.test(endDate) || endDate < start) {
    return {
      startDate: start,
      endDate: addDaysIso(start, clampedDays - 1),
    };
  }

  const sParts = start.split("-").map(Number);
  const eParts = endDate.split("-").map(Number);
  const diffDays =
    Math.floor(
      (Date.UTC(eParts[0], eParts[1] - 1, eParts[2]) -
        Date.UTC(sParts[0], sParts[1] - 1, sParts[2])) /
        86_400_000
    ) + 1;

  if (diffDays > MAX_HEADLESS_DAYS) {
    return {
      startDate: start,
      endDate: addDaysIso(start, MAX_HEADLESS_DAYS - 1),
    };
  }
  return { startDate: start, endDate };
}

async function enforceHeadlessRateLimit(
  db: Firestore,
  senderHash: string,
  todayKey: string
): Promise<{ ok: true } | { ok: false; reason: "sender_limit" | "global_limit" }> {
  const globalRef = db
    .collection("rate_limits")
    .doc(`headless_global_${todayKey}`);
  const senderRef = db
    .collection("rate_limits")
    .doc(`headless_${todayKey}_s_${senderHash}`);
  const creditRef = db.collection("referral_credits").doc(senderHash);

  return db.runTransaction(async (tx) => {
    const [globalSnap, senderSnap, creditSnap] = await Promise.all([
      tx.get(globalRef),
      tx.get(senderRef),
      tx.get(creditRef),
    ]);

    const globalCount = globalSnap.exists
      ? Number(globalSnap.data()?.count || 0)
      : 0;
    if (globalCount >= GLOBAL_DAILY_HEADLESS_LIMIT) {
      return { ok: false as const, reason: "global_limit" as const };
    }

    const bonusLimit = creditSnap.exists
      ? Math.min(5, Number(creditSnap.data()?.bonusDailyLimit || 0))
      : 0;
    // Per-sender daily limit removed for beta; global daily cap still protects API spend.
    void senderSnap;
    void bonusLimit;

    const now = Date.now();
    tx.set(
      globalRef,
      {
        count: FieldValue.increment(1),
        updatedAt: now,
        action: "headless_global",
      },
      { merge: true }
    );
    tx.set(
      senderRef,
      {
        count: FieldValue.increment(1),
        updatedAt: now,
        actorType: "headless_whatsapp",
        action: "headless_whatsapp",
      },
      { merge: true }
    );
    return { ok: true as const };
  });
}

const intentRouterSchema = {
  type: Type.OBJECT,
  properties: {
    action: {
      type: Type.STRING,
      enum: [
        "generate_trip",
        "clarify_needed",
        "edit_active_trip",
        "feedback",
        "non_travel",
      ],
    },
    clarifyingQuestion: {
      type: Type.STRING,
      description:
        "If action is clarify_needed, ONE concise Modern Editorial question asking for the missing destination or trip length.",
    },
    destination: { type: Type.STRING },
    days: { type: Type.INTEGER },
    startDate: { type: Type.STRING },
    endDate: { type: Type.STRING },
    travelersCount: { type: Type.INTEGER },
    mode: { type: Type.STRING },
    pace: { type: Type.STRING, enum: ["Relaxed", "Balanced", "Packed"] },
    budget: { type: Type.STRING, enum: ["Budget", "Mid-Range", "Luxury"] },
    preferences: { type: Type.STRING },
    editInstructions: {
      type: Type.STRING,
      description: "If action is edit_active_trip, concise refinement instructions.",
    },
    legs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          destination: { type: Type.STRING },
          days: { type: Type.INTEGER },
        },
        required: ["destination", "days"],
      },
    },
  },
  required: ["action"],
};

interface IntentRouterResult {
  action:
    | "generate_trip"
    | "clarify_needed"
    | "edit_active_trip"
    | "feedback"
    | "non_travel";
  clarifyingQuestion?: string;
  destination?: string;
  days?: number;
  startDate?: string;
  endDate?: string;
  travelersCount?: number;
  mode?: string;
  pace?: string;
  budget?: string;
  preferences?: string;
  editInstructions?: string;
  legs?: TripLeg[];
}

const SHORT_CODE_ALPHABET =
  "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";

function generateShortCode(length = 7): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SHORT_CODE_ALPHABET[bytes[i] % SHORT_CODE_ALPHABET.length];
  }
  return out;
}

function buildEditorialWhatsAppReply(
  option: GeneratedItineraryOption,
  tripUrl: string,
  hasImportedBooking: boolean
): string {
  const days = Array.isArray(option.schedule) ? option.schedule : [];
  const highlights = days
    .slice(0, 3)
    .map((d) => {
      const firstStop =
        d.morning?.[0]?.title || d.afternoon?.[0]?.title || "Curated stops";
      return `• *${d.day}:* ${firstStop}`;
    })
    .join("\n");

  const bookingLine = hasImportedBooking
    ? "_Your flight & hotel details are anchored in._\n\n"
    : "";

  return (
    `*${option.tripTitle}*\n` +
    `${option.summary}\n\n` +
    bookingLine +
    (highlights ? `${highlights}\n\n` : "") +
    `*Open your interactive map & claim to edit:*\n${tripUrl}\n\n` +
    `_Reply to swap a stop, drop a flight/hotel PDF, or send feedback._`
  );
}

const DEFAULT_CARD_HERO_IMAGE = "https://tripgen.ai/og-image.jpg?v=4";

function extractHeroPhotoUrl(option: GeneratedItineraryOption): string {
  const days = Array.isArray(option.schedule) ? option.schedule : [];
  for (const d of days) {
    const slots = [
      ...(Array.isArray(d.morning) ? d.morning : []),
      ...(Array.isArray(d.afternoon) ? d.afternoon : []),
      ...(Array.isArray(d.evening) ? d.evening : []),
    ];
    for (const stop of slots) {
      const photoUrl =
        typeof stop?.photoUrl === "string" ? stop.photoUrl.trim() : "";
      if (photoUrl.startsWith("https://")) {
        return photoUrl;
      }
    }
  }
  return DEFAULT_CARD_HERO_IMAGE;
}

function buildEditorialWhatsAppCardBody(
  option: GeneratedItineraryOption,
  hasImportedBooking: boolean
): string {
  const days = Array.isArray(option.schedule) ? option.schedule : [];
  const highlights = days
    .slice(0, 3)
    .map((d) => {
      const firstStop =
        d.morning?.[0]?.title || d.afternoon?.[0]?.title || "Curated stops";
      return `• *${d.day}:* ${firstStop}`;
    })
    .join("\n");

  const bookingLine = hasImportedBooking
    ? "_Your flight & hotel details are anchored in._\n\n"
    : "";

  return (
    `*${option.tripTitle}*\n\n` +
    `${option.summary}\n\n` +
    bookingLine +
    (highlights ? highlights : "")
  ).trim();
}

export function createWhatsAppHandlers(deps: WhatsAppDeps) {
  const handleInboundWhatsApp = onRequest(
    {
      cors: false,
      secrets: [
        deps.geminiApiKey,
        deps.googlePlacesApiKey,
        whatsappVerifyToken,
        whatsappAppSecret,
        whatsappAccessToken,
        whatsappPhoneNumberId,
      ],
      timeoutSeconds: 180,
      memory: "512MiB",
    },
    async (req, res) => {
      // 1. Meta Webhook Verification (GET)
      if (req.method === "GET") {
        const mode = String(req.query["hub.mode"] || "");
        const token = String(req.query["hub.verify_token"] || "");
        const challenge = String(req.query["hub.challenge"] || "");
        const expectedToken = whatsappVerifyToken.value().trim();

        if (mode === "subscribe" && expectedToken && token === expectedToken) {
          res.status(200).send(challenge);
          return;
        }
        res.status(403).send("Forbidden");
        return;
      }

      if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
      }

      // 2. Verify Meta X-Hub-Signature-256 HMAC
      const appSecret = whatsappAppSecret.value().trim();
      if (
        !verifyMetaSignature(
          req.rawBody,
          req.headers["x-hub-signature-256"],
          appSecret
        )
      ) {
        res.status(401).json({ error: "Invalid signature" });
        return;
      }

      const accessToken = whatsappAccessToken.value().trim();
      const phoneNumberId = whatsappPhoneNumberId.value().trim();
      const apiKey = deps.geminiApiKey.value().trim();
      const placesApiKey = deps.getPlacesApiKey();

      // Extract first inbound message from Meta webhook payload
      const body = req.body as {
        entry?: Array<{
          changes?: Array<{
            value?: {
              messages?: Array<{
                id?: string;
                from?: string;
                type?: string;
                text?: { body?: string };
                document?: { id?: string; mime_type?: string; caption?: string; filename?: string };
                image?: { id?: string; mime_type?: string; caption?: string };
              }>;
            };
          }>;
        }>;
      };

      const msg = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
      if (!msg || !msg.from) {
        // Status update / delivery receipt — acknowledge cleanly
        res.status(200).json({ status: "ignored" });
        return;
      }

      const senderWaId = normalizePhone(msg.from);
      const senderHash = deps.hashIdentifier(`wa:${senderWaId}`);

      // Deduplicate Meta webhook retries (Meta retries if generation takes >15-20s)
      if (msg.id) {
        const msgKey = deps.hashIdentifier(`wamid:${msg.id}`);
        try {
          await deps.db.collection("whatsapp_seen_messages").doc(msgKey).create({
            senderHash,
            createdAt: Date.now(),
          });
        } catch (dedupErr: unknown) {
          const code = (dedupErr as { code?: number | string })?.code;
          if (code === 6 || code === "already-exists") {
            res.status(200).json({ status: "duplicate_ignored" });
            return;
          }
          // Non-duplicate Firestore error: continue processing rather than dropping the message
          console.error("Message dedup check failed:", dedupErr);
        }
      }

      try {
        // Week 1 allowlist gate (no-op once HEADLESS_ALLOWLIST is unset)
        if (!isSenderAllowed(senderWaId)) {
          await sendWhatsAppText(
            phoneNumberId,
            accessToken,
            senderWaId,
            "Thanks for messaging TripGen! We're currently in private WhatsApp beta. You can plan right away at https://tripgen.ai and we'll unlock WhatsApp access soon."
          );
          res.status(200).json({ status: "allowlist_gated" });
          return;
        }

        // Load rolling 24h session context
        const sessionRef = deps.db
          .collection("whatsapp_sessions")
          .doc(senderHash);
        const sessionSnap = await sessionRef.get();
        const now = Date.now();
        const existingSession: WhatsAppSession =
          sessionSnap.exists &&
          Number(sessionSnap.data()?.expiresAt || 0) > now
            ? (sessionSnap.data() as WhatsAppSession)
            : { turns: [], updatedAt: now, expiresAt: now + SESSION_TTL_MS };

        // Extract text & optional PDF/image attachment
        let userText = "";
        let mediaId: string | undefined;
        let mediaMime: string | undefined;

        if (msg.type === "text") {
          userText = (msg.text?.body || "").trim();
        } else if (msg.type === "document") {
          userText = (msg.document?.caption || "").trim();
          mediaId = msg.document?.id;
          mediaMime = msg.document?.mime_type;
        } else if (msg.type === "image") {
          userText = (msg.image?.caption || "").trim();
          mediaId = msg.image?.id;
          mediaMime = msg.image?.mime_type;
        } else {
          await sendWhatsAppText(
            phoneNumberId,
            accessToken,
            senderWaId,
            "Send me a destination & dates (like *\"5 days in Kyoto & Osaka, food and design\"*) or drop a flight/hotel PDF ticket, and I'll build your TripGen itinerary."
          );
          res.status(200).json({ status: "unsupported_type" });
          return;
        }

        // Track referral code if message starts with REF:<code>
        const refMatch = userText.match(/^REF:([A-Za-z0-9_-]{4,32})\b\s*/i);
        if (refMatch) {
          const code = refMatch[1].toUpperCase();
          userText = userText.slice(refMatch[0].length).trim();
          const refDoc = await deps.db
            .collection("referral_codes")
            .doc(code)
            .get();
          if (refDoc.exists) {
            const referrerHash = String(refDoc.data()?.senderHash || "");
            if (referrerHash && referrerHash !== senderHash) {
              await deps.db
                .collection("referral_credits")
                .doc(referrerHash)
                .set(
                  {
                    bonusDailyLimit: FieldValue.increment(1),
                    referralsCount: FieldValue.increment(1),
                    updatedAt: now,
                  },
                  { merge: true }
                );
            }
          }
          if (!userText && !mediaId) {
            await sendWhatsAppText(
              phoneNumberId,
              accessToken,
              senderWaId,
              "Welcome to TripGen! Tell me where you're headed and for how long — or drop a flight/hotel PDF — and I'll send back a map-grounded itinerary."
            );
            res.status(200).json({ status: "referral_welcomed" });
            return;
          }
        }

        const ai = new GoogleGenAI({ apiKey });

        // Handle attached PDF / ticket image (context-aware)
        let importedBooking: ParsedBookingImportResult | null =
          existingSession.pendingPdfBooking || null;
        let newlyImportedBooking = false;

        if (mediaId) {
          const attachment = await downloadWhatsAppMedia(
            mediaId,
            accessToken,
            mediaMime
          );
          if (!attachment) {
            await sendWhatsAppText(
              phoneNumberId,
              accessToken,
              senderWaId,
              "I can read flight or hotel confirmations in PDF, PNG, JPG, or WebP format (up to 10 MB). Try sending your ticket PDF or tell me your trip dates directly."
            );
            res.status(200).json({ status: "invalid_media" });
            return;
          }

          try {
            importedBooking = await deps.extractBookingsFromPayload(
              ai,
              [attachment],
              userText
            );
            newlyImportedBooking = true;
          } catch {
            await sendWhatsAppText(
              phoneNumberId,
              accessToken,
              senderWaId,
              "I couldn't spot clear travel dates or cities in that file. Reply with your destination and dates and I'll build your itinerary right away."
            );
            res.status(200).json({ status: "pdf_parse_failed" });
            return;
          }

          // Bare PDF with no caption -> confirm details & ask 1 quick question
          if (!userText) {
            const summaryItems = importedBooking.detectedItems?.length
              ? importedBooking.detectedItems.join(" · ")
              : `${importedBooking.destination} (${importedBooking.startDate || "dates TBD"} – ${importedBooking.endDate || "TBD"})`;
            const confirmMsg = existingSession.activeTripId
              ? `Got your booking details: *${summaryItems}*.\n\nWant me to build a fresh itinerary around these dates, or add this to your current trip? (Feel free to mention any vibe or budget preferences!)`
              : `Got your booking details: *${summaryItems}*.\n\nWant me to build a full itinerary around these dates? Reply *yes* (or tell me your vibe, pace, or budget).`;

            await sessionRef.set({
              ...existingSession,
              pendingPdfBooking: importedBooking,
              turns: [
                ...existingSession.turns.slice(-4),
                { role: "user", text: `[Uploaded booking PDF: ${summaryItems}]`, at: now },
                { role: "assistant", text: confirmMsg, at: now },
              ],
              updatedAt: now,
              expiresAt: now + SESSION_TTL_MS,
            });
            await sendWhatsAppText(phoneNumberId, accessToken, senderWaId, confirmMsg);
            res.status(200).json({ status: "pdf_confirmed" });
            return;
          }
        }

        // Classify intent with Gemini (merging rolling context + any pending booking)
        const historyText = existingSession.turns
          .slice(-5)
          .map((t) => `${t.role === "user" ? "Traveler" : "TripGen"}: ${t.text}`)
          .join("\n");
        const bookingContext = importedBooking
          ? `\nEXTRACTED BOOKING ANCHOR:\n${JSON.stringify(importedBooking)}`
          : "";
        const activeTripContext = existingSession.activeTripId
          ? `\nACTIVE TRIP ID IN THIS THREAD: ${existingSession.activeTripId}`
          : "";

        const routerPrompt = `
You are TripGen's WhatsApp travel concierge (Modern Editorial voice: warm, concise, zero nautical clichés).
Today's UTC date is ${deps.getTodayUtcKey()}.
Decide the single best action for the traveler's latest message:
- "generate_trip": destination is clear AND either duration/dates are clear OR an extracted booking anchor provides them. (If the user says "yes" to a previous PDF confirmation, choose "generate_trip".)
- "clarify_needed": traveler wants a trip but destination OR trip length is still missing/ambiguous. Ask ONE short, friendly question in clarifyingQuestion.
- "edit_active_trip": there is an active trip ID and the traveler is asking to modify/swap/adjust it (e.g., "make Day 2 more food-focused", "swap dinner to ramen").
- "feedback": traveler is giving product feedback, bug report, or praise about TripGen rather than requesting a trip.
- "non_travel": unrelated message or greeting with no travel request.

CONVERSATION HISTORY:
${historyText || "(none)"}
${bookingContext}
${activeTripContext}

LATEST TRAVELER MESSAGE:
"${userText || "Build my trip from the attached booking"}"
`;

        const routerRes = await ai.models.generateContent({
          model: "gemini-3.6-flash",
          contents: routerPrompt,
          config: {
            thinkingConfig: { thinkingBudget: 0 },
            responseMimeType: "application/json",
            responseSchema: intentRouterSchema,
          },
        });

        const routed = JSON.parse(routerRes.text || '{"action":"non_travel"}') as IntentRouterResult;

        if (routed.action === "feedback") {
          await deps.db.collection("beta_feedback").add({
            source: "headless_whatsapp",
            senderHash,
            message: userText.slice(0, 2000),
            activeTripId: existingSession.activeTripId || null,
            createdAt: now,
          });
          await sendWhatsAppText(
            phoneNumberId,
            accessToken,
            senderWaId,
            "Thank you — I've passed your note straight to the TripGen team! Anytime you're ready to plan or tweak a trip, just message me here."
          );
          res.status(200).json({ status: "feedback_captured" });
          return;
        }

        if (routed.action === "non_travel") {
          await sendWhatsAppText(
            phoneNumberId,
            accessToken,
            senderWaId,
            "Hi! I'm TripGen — your travel planning agent. Tell me where you're headed and for how long (e.g., *\"5 days in Kyoto & Osaka, food and design\"*) or drop a flight/hotel PDF, and I'll send back a map-grounded itinerary."
          );
          res.status(200).json({ status: "non_travel" });
          return;
        }

        if (routed.action === "clarify_needed") {
          const question =
            routed.clarifyingQuestion?.trim() ||
            "Sounds exciting — where are you thinking of going and for how many days?";
          await sessionRef.set({
            ...existingSession,
            turns: [
              ...existingSession.turns.slice(-4),
              { role: "user", text: userText, at: now },
              { role: "assistant", text: question, at: now },
            ],
            updatedAt: now,
            expiresAt: now + SESSION_TTL_MS,
          });
          await sendWhatsAppText(phoneNumberId, accessToken, senderWaId, question);
          res.status(200).json({ status: "clarified" });
          return;
        }

        // From here on, we are calling Gemini + Google Places -> enforce rate limits
        const rateCheck = await enforceHeadlessRateLimit(
          deps.db,
          senderHash,
          deps.getTodayUtcKey()
        );
        if (!rateCheck.ok) {
          const limitMsg =
            rateCheck.reason === "global_limit"
              ? "TripGen's WhatsApp beta is seeing high demand today. You can still plan right away at https://tripgen.ai — and try messaging me again tomorrow!"
              : "You've reached today's free WhatsApp trip limit (2/day). Continue planning anytime at https://tripgen.ai, or share your referral link to unlock extra daily trips!";
          await sendWhatsAppText(phoneNumberId, accessToken, senderWaId, limitMsg);
          res.status(200).json({ status: rateCheck.reason });
          return;
        }

        // Send fast acknowledgment so the user sees immediate responsiveness
        await sendWhatsAppText(
          phoneNumberId,
          accessToken,
          senderWaId,
          routed.action === "edit_active_trip"
            ? "On it — updating your TripGen itinerary now..."
            : "Got it — crafting your map-grounded TripGen itinerary (about 20 seconds)..."
        );

        let targetFormData: TripFormData;
        let refinementInstructions: string | undefined;
        let previousItinerary: unknown;

        if (
          routed.action === "edit_active_trip" &&
          existingSession.activeTripId
        ) {
          const prevSnap = await deps.db
            .collection("shared_trips")
            .doc(existingSession.activeTripId)
            .get();
          if (prevSnap.exists) {
            targetFormData = prevSnap.data()?.formData as TripFormData;
            previousItinerary = prevSnap.data()?.response;
            refinementInstructions =
              routed.editInstructions?.trim() || userText;
          } else {
            const { startDate, endDate } = clampDateRange(
              routed.startDate,
              routed.endDate,
              routed.days || 4
            );
            targetFormData = {
              destination: routed.destination || "Tokyo",
              startDate,
              endDate,
              travelers: { count: routed.travelersCount || 2, ages: "30" },
              mode: routed.mode || "A Good Mix",
              pace: routed.pace || "Balanced",
              budget: routed.budget || "Mid-Range",
              preferences: routed.preferences || userText,
            };
          }
        } else {
          const mergedDest =
            importedBooking?.destination || routed.destination || "Tokyo";
          const mergedLegs =
            importedBooking?.legs && importedBooking.legs.length > 0
              ? importedBooking.legs
              : routed.legs && routed.legs.length > 0
                ? routed.legs
                : undefined;
          const totalLegDays = mergedLegs
            ? mergedLegs.reduce((sum, l) => sum + Math.max(1, l.days || 1), 0)
            : routed.days || 4;
          const { startDate, endDate } = clampDateRange(
            importedBooking?.startDate || routed.startDate,
            importedBooking?.endDate || routed.endDate,
            totalLegDays
          );
          const prefParts = [
            importedBooking?.notesSummary,
            routed.preferences || userText,
          ].filter(Boolean);

          targetFormData = {
            destination: mergedDest,
            ...(mergedLegs ? { legs: mergedLegs } : {}),
            startDate,
            endDate,
            travelers: {
              count:
                importedBooking?.travelerCount || routed.travelersCount || 2,
              ages: "30",
            },
            mode: routed.mode || "A Good Mix",
            pace: routed.pace || "Balanced",
            budget: routed.budget || "Mid-Range",
            preferences: prefParts.join(" | ").slice(0, 1200),
          };
        }

        const generated = await deps.runItineraryGeneration(
          ai,
          targetFormData,
          placesApiKey,
          {
            refinementInstructions,
            previousItinerary,
            optionNumber: 1,
          }
        );

        const primaryOption = generated.options?.[0];
        if (!primaryOption) {
          throw new Error("Empty itinerary generated");
        }

        // Check if this WhatsApp sender is already linked to a TripGen account
        const linkSnap = await deps.db
          .collection("whatsapp_links")
          .doc(senderHash)
          .get();
        const linkedUid = linkSnap.exists
          ? String(linkSnap.data()?.uid || "")
          : "";

        const hasImportedBooking = Boolean(
          newlyImportedBooking || existingSession.pendingPdfBooking
        );

        const sharedDocRef = await deps.db.collection("shared_trips").add({
          formData: targetFormData,
          response: generated,
          createdAt: now,
          source: "headless_whatsapp",
          senderHash,
          hasImportedBooking,
          claimedByUid: linkedUid || null,
          expiresAt: now + UNCLAIMED_TTL_MS,
        });

        // Non-PII generation log for growth metrics (country inferred from calling code only)
        const waGeo = inferCountryFromWaId(senderWaId);
        void deps.db
          .collection("trip_generations")
          .add({
            createdAt: now,
            destination: String(targetFormData.destination || "Unknown").slice(0, 120),
            dayCount: Array.isArray(targetFormData.legs)
              ? targetFormData.legs.reduce((sum, l) => sum + (Number(l.days) || 0), 0) || null
              : null,
            source: "headless_whatsapp",
            actorType: linkedUid ? "user" : "whatsapp",
            country: waGeo.country,
            countryCode: waGeo.countryCode,
            city: "WhatsApp",
          })
          .catch((logErr: unknown) => {
            console.warn("WhatsApp trip_generations log failed:", logErr);
          });

        // Auto-sync to My Trips if WhatsApp sender is already linked to a Firebase uid
        if (linkedUid) {
          await deps.db
            .collection("users")
            .doc(linkedUid)
            .collection("trips")
            .doc(sharedDocRef.id)
            .set({
              id: sharedDocRef.id,
              timestamp: now,
              formData: targetFormData,
              response: generated,
              source: "headless_whatsapp",
            });
        }

        const claimToken = createClaimToken(senderHash, appSecret);
        const fullTripUrl = `https://tripgen.ai/trip/${sharedDocRef.id}?utm_medium=headless_whatsapp&ct=${encodeURIComponent(claimToken)}`;
        let tripUrl = fullTripUrl;
        try {
          const shortCode = generateShortCode(7);
          await deps.db.collection("short_links").doc(shortCode).set({
            tripId: sharedDocRef.id,
            claimToken,
            utmMedium: "headless_whatsapp",
            createdAt: now,
            expiresAt: now + UNCLAIMED_TTL_MS,
          });
          tripUrl = `https://tripgen.ai/t/${shortCode}`;
        } catch (shortErr) {
          console.error("Failed to create shortlink, using full URL:", shortErr);
        }
        const replyText = buildEditorialWhatsAppReply(
          primaryOption,
          tripUrl,
          hasImportedBooking
        );

        await sessionRef.set({
          turns: [
            ...existingSession.turns.slice(-4),
            { role: "user", text: userText || "[Booking PDF]", at: now },
            {
              role: "assistant",
              text: `Generated "${primaryOption.tripTitle}" (${sharedDocRef.id})`,
              at: now,
            },
          ],
          activeTripId: sharedDocRef.id,
          pendingPdfBooking: null,
          updatedAt: now,
          expiresAt: now + SESSION_TTL_MS,
        });

        const heroPhotoUrl = extractHeroPhotoUrl(primaryOption);
        const cardImageUrl = heroPhotoUrl.startsWith("https://tripgen.ai/")
          ? heroPhotoUrl
          : `https://tripgen.ai/card-image/${sharedDocRef.id}.jpg`;
        const cardBody = buildEditorialWhatsAppCardBody(
          primaryOption,
          hasImportedBooking
        );

        await sendWhatsAppItineraryCard(phoneNumberId, accessToken, senderWaId, {
          imageUrl: cardImageUrl,
          bodyText: cardBody,
          footerText: "TripGen · Reply to tweak, drop a PDF, or send feedback",
          buttonLabel: "Open on TripGen",
          buttonUrl: tripUrl,
          fallbackText: replyText,
        });
        res.status(200).json({ status: "generated", tripId: sharedDocRef.id });
      } catch (err) {
        console.error("handleInboundWhatsApp error:", err);
        try {
          await sendWhatsAppText(
            phoneNumberId,
            accessToken,
            senderWaId,
            "Something went wrong crafting your itinerary — please try sending your request again in a moment, or plan directly at https://tripgen.ai."
          );
        } catch {
          // ignore secondary send error
        }
        res.status(200).json({ status: "error_handled" });
      }
    }
  );

  /**
   * Binds a WhatsApp senderHash (verified via short-lived signed claim token)
   * to the signed-in user's Firebase UID so future WhatsApp trips auto-sync to My Trips.
   */
  const linkHeadlessSender = onCall(
    {
      secrets: [whatsappAppSecret],
      timeoutSeconds: 30,
      memory: "256MiB",
      enforceAppCheck: false,
    },
    async (request) => {
      const uid = request.auth?.uid;
      const isAnonymous =
        request.auth?.token?.firebase?.sign_in_provider === "anonymous";
      if (!uid || isAnonymous) {
        throw new HttpsError(
          "unauthenticated",
          "Please sign in to link your WhatsApp account."
        );
      }

      const data = request.data as
        | { claimToken?: string; tripId?: string }
        | undefined;
      const claimToken =
        typeof data?.claimToken === "string" ? data.claimToken.trim() : "";
      if (!claimToken) {
        throw new HttpsError("invalid-argument", "Missing claimToken.");
      }

      const appSecret = whatsappAppSecret.value().trim();
      const verified = verifyClaimToken(claimToken, appSecret);
      if (!verified) {
        throw new HttpsError(
          "invalid-argument",
          "Claim link expired. Your trip was still saved to My Trips."
        );
      }

      const now = Date.now();
      await deps.db.collection("whatsapp_links").doc(verified.senderHash).set(
        {
          uid,
          linkedAt: now,
          source: "headless_whatsapp",
        },
        { merge: true }
      );

      if (typeof data?.tripId === "string" && data.tripId.trim()) {
        await deps.db
          .collection("shared_trips")
          .doc(data.tripId.trim())
          .set({ claimedByUid: uid, claimedAt: now }, { merge: true });
      }

      return { linked: true };
    }
  );

  return { handleInboundWhatsApp, linkHeadlessSender };
}
