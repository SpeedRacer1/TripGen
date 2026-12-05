
export enum AdventureMode {
  FAMILY = "Family Friendly",
  SOLO = "Solo Traveler",
  DAREDEVIL = "Daredevil",
  MIXED = "A Good Mix"
}

export type TripPace = "Relaxed" | "Balanced" | "Packed";

export type TripBudget = "Budget" | "Mid-Range" | "Luxury";

export const TRIP_PACES: TripPace[] = ["Relaxed", "Balanced", "Packed"];

export const TRIP_BUDGETS: TripBudget[] = ["Budget", "Mid-Range", "Luxury"];

export type ActivityPeriod = "morning" | "afternoon" | "evening";

export interface TripLeg {
  destination: string;
  days: number;
  startDate?: string;
  endDate?: string;
}

export interface BookingImportAttachment {
  name: string;
  mimeType: string;
  base64Data: string;
}

export interface BookingImportResult {
  destination: string;
  legs?: TripLeg[];
  startDate?: string;
  endDate?: string;
  travelerCount?: number;
  notesSummary?: string;
  detectedItems?: string[];
}

export type DayTimeWindow = "Morning" | "Afternoon" | "Evening";

export interface TravelerAgeGroups {
  adults: number;
  seniors: number;
  teens: number;
  kids: number;
  toddlers: number;
}

export interface TravelerInfo {
  count: number;
  ages: string;
  ageGroups?: TravelerAgeGroups;
}

export interface TripFormData {
  destination: string;
  legs?: TripLeg[];
  startDate: string;
  endDate: string;
  arrivalTime?: DayTimeWindow;
  departureTime?: DayTimeWindow;
  travelers: TravelerInfo;
  mode: AdventureMode;
  pace?: TripPace;
  budget?: TripBudget;
  preferences: string;
}

export interface ActivityDetail {
  title: string;
  description: string;
  location: string;
  estimatedDuration?: string; // Suggested time to spend at this stop (e.g., "1.5–2 hours")
  coordinates?: { lat: number; lng: number }; // Added for map pins
  link: string;
  photoUrl?: string;
  photoAttribution?: string;
  rating?: number;
  userRatingCount?: number;
  placeId?: string;
  mapsUrl?: string;
  verified?: boolean;
  pinned?: boolean;
}

export interface DaySchedule {
  date: string;
  day: string;
  morning: ActivityDetail[];
  afternoon: ActivityDetail[];
  evening: ActivityDetail[];
  mainTransport?: string; 
}

export interface TravelTips {
  weatherExpectations: string;
  whatToPack: string[];
  typicalPricing: string;
  languageAndEtiquette: string;
  moneySavingTips: string;
  foodAndDrink: string;
}

export interface Accommodation {
  name: string;
  type: "Budget" | "Mid-Range" | "Luxury";
  description: string;
  estimatedCost: string;
}

export interface ExternalResource {
  title: string;
  url: string;
  source: "Reddit" | "TripAdvisor" | "Blog" | "Official";
}

export interface TripOption {
  tripTitle: string;
  summary: string;
  schedule: DaySchedule[];
  travelTips: TravelTips;
  accommodations: Accommodation[];
  resources: ExternalResource[];
}

export interface GeneratedResponse {
  options: TripOption[];
}

export interface JournalEntry {
  id: string;
  timestamp: number;
  text: string;
  mood?: string;
  image?: string; // Firebase Storage URL (or legacy Base64 string)
  location?: {
    lat: number;
    lng: number;
    label: string;
  };
}

export interface Journal {
  id: string;
  title: string;
  createdAt: number;
  entries: JournalEntry[];
  coverImage?: string;
  tripId?: string;
  destination?: string;
}

export interface SavedTrip {
  id: string;
  timestamp: number;
  formData: TripFormData;
  response: GeneratedResponse;
  journal?: JournalEntry[]; // Legacy
}

export interface UserSettings {
  defaultPreferences: string;
}

export interface User {
  uid: string;
  email: string | null;
  displayName?: string | null;
  createdAt?: number;
  journalEntries?: JournalEntry[]; // Legacy top level
  journals?: Journal[]; // New structure
}