import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../firebaseConfig";
import {
  TripFormData,
  GeneratedResponse,
  TripOption,
  DaySchedule,
  TravelTips,
  Accommodation,
  ExternalResource,
  ActivityDetail,
  ActivityPeriod,
  BookingImportAttachment,
  BookingImportResult,
} from "../types";

const STREAM_ENDPOINT =
  "https://us-central1-gen-lang-client-0706051933.cloudfunctions.net/generateItineraryStream";

interface GenerateItineraryPayload {
  formData: TripFormData;
  refinementInstructions?: string;
  previousItinerary?: GeneratedResponse;
  optionNumber?: 1 | 2;
  existingOptionContext?: {
    tripTitle: string;
    summary: string;
  };
}

export interface SwapActivityPayload {
  destination: string;
  pace?: string;
  budget?: string;
  mode?: string;
  preferences?: string;
  dayLabel: string;
  date: string;
  period: ActivityPeriod;
  currentActivity: ActivityDetail;
  dayActivities?: Array<{ title: string; location: string; pinned?: boolean }>;
  otherTripTitles?: string[];
  userNote?: string;
}

interface SwapActivityResponse {
  alternatives: ActivityDetail[];
}

export interface ParseBookingImportPayload {
  attachments?: BookingImportAttachment[];
  rawText?: string;
}

const generateItineraryCallable = httpsCallable<
  GenerateItineraryPayload,
  GeneratedResponse
>(functions, "generateItinerary");

const swapActivityCallable = httpsCallable<
  SwapActivityPayload,
  SwapActivityResponse
>(functions, "swapActivity");

const parseBookingImportCallable = httpsCallable<
  ParseBookingImportPayload,
  BookingImportResult
>(functions, "parseBookingImport");

export const generateItinerary = async (
  formData: TripFormData,
  refinementInstructions?: string,
  previousItinerary?: GeneratedResponse,
  optionNumber: 1 | 2 = 1,
  existingOptionContext?: { tripTitle: string; summary: string }
): Promise<GeneratedResponse> => {
  try {
    const result = await generateItineraryCallable({
      formData,
      refinementInstructions,
      previousItinerary,
      optionNumber,
      existingOptionContext,
    });

    if (!result.data || !Array.isArray(result.data.options)) {
      throw new Error("Invalid itinerary response from server.");
    }

    return result.data;
  } catch (err: any) {
    const message =
      err?.message && typeof err.message === "string"
        ? err.message
        : "Failed to generate itinerary. Please try again.";
    throw new Error(message);
  }
};

export const swapActivity = async (
  payload: SwapActivityPayload
): Promise<ActivityDetail[]> => {
  try {
    const result = await swapActivityCallable(payload);
    if (!result.data || !Array.isArray(result.data.alternatives)) {
      throw new Error("No nearby alternatives returned.");
    }
    return result.data.alternatives;
  } catch (err: any) {
    const message =
      err?.message && typeof err.message === "string"
        ? err.message
        : "Failed to find nearby alternatives. Please try again.";
    throw new Error(message);
  }
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

export const fileToImportAttachment = (
  file: File
): Promise<BookingImportAttachment> => {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error(`"${file.name}" is larger than 4 MB. Please use a smaller file.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error(`Could not read "${file.name}".`));
        return;
      }
      resolve({
        name: file.name,
        mimeType: file.type || "application/pdf",
        base64Data: dataUrl.slice(commaIdx + 1),
      });
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
};

export const parseBookingImport = async (
  payload: ParseBookingImportPayload
): Promise<BookingImportResult> => {
  try {
    const result = await parseBookingImportCallable(payload);
    if (!result.data) {
      throw new Error("Could not extract trip details from booking.");
    }
    return result.data;
  } catch (err: any) {
    const message =
      err?.message && typeof err.message === "string"
        ? err.message
        : "Failed to read booking confirmation. Please try again.";
    throw new Error(message);
  }
};

const EMPTY_TIPS: TravelTips = {
  weatherExpectations: "",
  whatToPack: [],
  typicalPricing: "",
  languageAndEtiquette: "",
  moneySavingTips: "",
  foodAndDrink: "",
};

/**
 * Progressively streams a single TripOption (overview -> day 1 -> day 2... -> accommodations -> resources).
 * Calls `onUpdate` as each chunk arrives so the UI renders Briefing & Day 1 in ~2-3 seconds.
 */
export const generateItineraryStream = async (
  params: {
    formData: TripFormData;
    refinementInstructions?: string;
    previousItinerary?: GeneratedResponse;
    optionNumber?: 1 | 2;
    existingOptionContext?: {
      tripTitle: string;
      summary: string;
      activityTitles?: string[];
    };
  },
  onUpdate: (partialOption: TripOption) => void
): Promise<TripOption> => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      headers["Authorization"] = `Bearer ${token}`;
    } catch {
      // Proceed as guest if token retrieval fails
    }
  }

  const response = await fetch(STREAM_ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify({
      formData: params.formData,
      refinementInstructions: params.refinementInstructions,
      previousItinerary: params.previousItinerary,
      optionNumber: params.optionNumber ?? 1,
      existingOptionContext: params.existingOptionContext,
    }),
  });

  if (!response.ok) {
    let errMessage = "Failed to generate itinerary. Please try again.";
    try {
      const errJson = await response.json();
      if (errJson?.error) errMessage = errJson.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(errMessage);
  }

  if (!response.body) {
    // Fallback if browser doesn't expose ReadableStream
    const fallback = await generateItinerary(
      params.formData,
      params.refinementInstructions,
      params.previousItinerary,
      params.optionNumber ?? 1,
      params.existingOptionContext
    );
    const opt = fallback.options[0];
    onUpdate(opt);
    return opt;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = "";

  let currentOption: TripOption = {
    tripTitle: "",
    summary: "",
    schedule: [],
    travelTips: { ...EMPTY_TIPS },
    accommodations: [],
    resources: [],
  };

  let receivedOverview = false;

  const applyEvent = (evt: any) => {
    if (!evt || typeof evt.type !== "string") return;

    if (evt.type === "error") {
      throw new Error(evt.message || "Failed to stream itinerary.");
    }

    if (evt.type === "overview") {
      receivedOverview = true;
      currentOption = {
        ...currentOption,
        tripTitle: evt.tripTitle || currentOption.tripTitle,
        summary: evt.summary || currentOption.summary,
        travelTips: {
          ...EMPTY_TIPS,
          ...(evt.travelTips || {}),
        },
      };
      onUpdate({ ...currentOption, schedule: [...currentOption.schedule] });
    } else if (evt.type === "day" && evt.day) {
      const dayObj = evt.day as DaySchedule;
      const normalizedDay: DaySchedule = {
        ...dayObj,
        morning: Array.isArray(dayObj.morning) ? dayObj.morning : [],
        afternoon: Array.isArray(dayObj.afternoon) ? dayObj.afternoon : [],
        evening: Array.isArray(dayObj.evening) ? dayObj.evening : [],
      };
      const dayKey = (d: DaySchedule) => (d.date || d.day || "").trim().toLowerCase();
      const daySortKey = (d: DaySchedule): string => {
        if (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date.trim())) return d.date.trim();
        const m = (d.day || "").match(/(\d+)/);
        return m ? `9999-${m[1].padStart(4, "0")}` : "9999-9999";
      };
      const incomingKey = dayKey(normalizedDay);
      const nextSchedule = currentOption.schedule.filter((d) => dayKey(d) !== incomingKey);
      nextSchedule.push(normalizedDay);
      nextSchedule.sort((a, b) => daySortKey(a).localeCompare(daySortKey(b)));
      currentOption = {
        ...currentOption,
        schedule: nextSchedule,
      };
      onUpdate({ ...currentOption, schedule: [...currentOption.schedule] });
    } else if (evt.type === "accommodations" && Array.isArray(evt.accommodations)) {
      currentOption = {
        ...currentOption,
        accommodations: evt.accommodations as Accommodation[],
      };
      onUpdate({ ...currentOption, schedule: [...currentOption.schedule] });
    } else if (evt.type === "resources" && Array.isArray(evt.resources)) {
      currentOption = {
        ...currentOption,
        resources: evt.resources as ExternalResource[],
      };
      onUpdate({ ...currentOption, schedule: [...currentOption.schedule] });
    }
  };

  const processSseFrame = (rawEvent: string) => {
    const dataLine = rawEvent
      .split("\n")
      .find((l) => l.startsWith("data: "));
    if (!dataLine) return;
    const jsonStr = dataLine.slice(6).trim();
    if (!jsonStr) return;
    const parsed = JSON.parse(jsonStr);
    applyEvent(parsed);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    sseBuffer += decoder.decode(value, { stream: true });
    const events = sseBuffer.split("\n\n");
    sseBuffer = events.pop() ?? "";

    for (const rawEvent of events) {
      processSseFrame(rawEvent);
    }
  }

  sseBuffer += decoder.decode();
  if (sseBuffer.trim()) {
    processSseFrame(sseBuffer);
  }

  if (!receivedOverview && currentOption.schedule.length === 0) {
    throw new Error("No itinerary data received. Please try again.");
  }

  return currentOption;
};