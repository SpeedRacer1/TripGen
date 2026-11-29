
export enum AdventureMode {
  FAMILY = "Family Friendly",
  SOLO = "Solo Traveler",
  DAREDEVIL = "Daredevil",
  MIXED = "A Good Mix"
}

export enum Destination {
  LONDON = "London",
  SWITZERLAND = "Switzerland",
  COSTA_RICA = "Costa Rica",
  NORWAY = "Norway",
  PERU = "Peru",
  JAPAN = "Japan",
  FRANCE = "France",
  MEXICO = "Mexico",
  CANADA = "Canada",
  SPAIN = "Spain",
  ITALY = "Italy",
  GERMANY = "Germany",
  GREECE = "Greece",
  SOUTH_KOREA = "South Korea",
  RIO_DE_JANEIRO = "Rio de Janeiro",
  TURKEY = "Turkey",
  AUSTRALIA = "Australia",
  NEW_ZEALAND = "New Zealand"
}

export interface TravelerInfo {
  count: number;
  ages: string;
}

export interface TripFormData {
  destination: Destination | "";
  startDate: string;
  endDate: string;
  travelers: TravelerInfo;
  mode: AdventureMode;
  preferences: string;
}

export interface ActivityDetail {
  title: string;
  description: string;
  location: string;
  coordinates?: { lat: number; lng: number }; // Added for map pins
  link: string;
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