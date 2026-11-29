import { httpsCallable } from "firebase/functions";
import { functions } from "../firebaseConfig";
import { TripFormData, GeneratedResponse } from "../types";

interface GenerateItineraryPayload {
  formData: TripFormData;
  refinementInstructions?: string;
  previousItinerary?: GeneratedResponse;
}

const generateItineraryCallable = httpsCallable<
  GenerateItineraryPayload,
  GeneratedResponse
>(functions, "generateItinerary");

export const generateItinerary = async (
  formData: TripFormData,
  refinementInstructions?: string,
  previousItinerary?: GeneratedResponse
): Promise<GeneratedResponse> => {
  try {
    const result = await generateItineraryCallable({
      formData,
      refinementInstructions,
      previousItinerary,
    });

    if (!result.data || !Array.isArray(result.data.options)) {
      throw new Error("Invalid itinerary response from server.");
    }

    return result.data;
  } catch (err: any) {
    // Surface user-friendly messages from Cloud Functions HttpsError (e.g., rate limits)
    const message =
      err?.message && typeof err.message === "string"
        ? err.message
        : "Failed to generate itinerary. Please try again.";
    throw new Error(message);
  }
};