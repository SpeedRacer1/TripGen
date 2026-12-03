import { Firestore } from "firebase-admin/firestore";
import * as crypto from "crypto";

export interface ActivityDetail {
  title: string;
  description: string;
  location: string;
  estimatedDuration?: string;
  coordinates?: { lat: number; lng: number };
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

interface PlaceCacheEntry {
  query: string;
  found: boolean;
  placeId?: string;
  displayName?: string;
  formattedAddress?: string;
  coordinates?: { lat: number; lng: number };
  rating?: number;
  userRatingCount?: number;
  mapsUrl?: string;
  photoUrl?: string;
  photoName?: string;
  photoAttribution?: string;
  photoCachedAt?: number;
  cachedAt: number;
}

interface PlacesSearchResponse {
  places?: Array<{
    id?: string;
    displayName?: { text?: string };
    formattedAddress?: string;
    location?: { latitude?: number; longitude?: number };
    rating?: number;
    userRatingCount?: number;
    googleMapsUri?: string;
    photos?: Array<{
      name?: string;
      authorAttributions?: Array<{
        displayName?: string;
        uri?: string;
      }>;
    }>;
  }>;
}

interface PlacePhotoMediaResponse {
  name?: string;
  photoUri?: string;
}

const PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const PLACES_BASE_URL = "https://places.googleapis.com/v1";
const PLACES_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.googleMapsUri",
  "places.photos",
].join(",");

const PLACE_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PHOTO_URI_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours (photoUri is short-lived)
const SEARCH_TIMEOUT_MS = 4000;
const PHOTO_TIMEOUT_MS = 3000;

export function buildFallbackMapsUrl(
  title: string,
  location: string,
  destination: string
): string {
  const parts = [title, location, destination]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);
  const query = parts.join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function isValidHttpUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

function isValidCoordinates(
  coords: unknown
): coords is { lat: number; lng: number } {
  if (!coords || typeof coords !== "object") return false;
  const { lat, lng } = coords as { lat?: unknown; lng?: unknown };
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

const MAX_VERIFIED_DISTANCE_KM = 35;

function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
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

function buildCacheKey(title: string, location: string, destination: string): string {
  const normalized = ["v2", title, location, destination]
    .map((s) => (typeof s === "string" ? s.toLowerCase().trim() : ""))
    .filter(Boolean)
    .join(" | ")
    .replace(/\s+/g, " ");
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 40);
}

function buildSearchQuery(title: string, location: string, destination: string): string {
  const parts: string[] = [];
  const t = (title || "").trim();
  const l = (location || "").trim();
  const d = (destination || "").trim();

  if (t) parts.push(t);
  if (l && !t.toLowerCase().includes(l.toLowerCase())) {
    parts.push(l);
  }
  if (d && !parts.join(" ").toLowerCase().includes(d.toLowerCase())) {
    parts.push(d);
  }
  return parts.join(", ");
}

async function fetchPlacePhotoUri(
  photoName: string,
  placesApiKey: string
): Promise<string | undefined> {
  try {
    const mediaUrl = `${PLACES_BASE_URL}/${photoName}/media?maxWidthPx=800&skipHttpRedirect=true`;
    const res = await fetch(mediaUrl, {
      method: "GET",
      headers: {
        "X-Goog-Api-Key": placesApiKey,
      },
      signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS),
    });

    if (!res.ok) return undefined;
    const json = (await res.json()) as PlacePhotoMediaResponse;
    if (isValidHttpUrl(json.photoUri)) {
      return json.photoUri;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function applyCacheEntry(
  activity: ActivityDetail,
  entry: PlaceCacheEntry,
  fallbackMapsUrl: string
): ActivityDetail {
  const mapsUrl = isValidHttpUrl(entry.mapsUrl) ? entry.mapsUrl : fallbackMapsUrl;
  const safeLink = isValidHttpUrl(activity.link) ? activity.link.trim() : mapsUrl;

  if (!entry.found) {
    return {
      ...activity,
      link: safeLink,
      mapsUrl: fallbackMapsUrl,
      verified: false,
    };
  }

  const enriched: ActivityDetail = {
    ...activity,
    coordinates: isValidCoordinates(entry.coordinates)
      ? entry.coordinates
      : activity.coordinates,
    mapsUrl,
    link: safeLink,
    verified: true,
  };

  if (entry.placeId) enriched.placeId = entry.placeId;
  if (typeof entry.rating === "number") enriched.rating = entry.rating;
  if (typeof entry.userRatingCount === "number") {
    enriched.userRatingCount = entry.userRatingCount;
  }
  if (isValidHttpUrl(entry.photoUrl)) {
    enriched.photoUrl = entry.photoUrl;
  }
  if (entry.photoAttribution) {
    enriched.photoAttribution = entry.photoAttribution;
  }

  return enriched;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean as Partial<T>;
}

/**
 * Enriches a single itinerary activity using Google Places API (New), backed by
 * Firestore `place_cache`. Gracefully falls back to deterministic Google Maps
 * search URLs when `GOOGLE_PLACES_API_KEY` is absent or lookup fails.
 */
export async function enrichActivity(
  db: Firestore,
  activity: ActivityDetail,
  destination: string,
  placesApiKey: string | null
): Promise<ActivityDetail> {
  const fallbackMapsUrl = buildFallbackMapsUrl(
    activity.title,
    activity.location,
    destination
  );
  const safeLink = isValidHttpUrl(activity.link)
    ? activity.link.trim()
    : fallbackMapsUrl;

  if (!placesApiKey || !activity.title?.trim()) {
    return {
      ...activity,
      link: safeLink,
      mapsUrl: fallbackMapsUrl,
      verified: false,
    };
  }

  const cacheKey = buildCacheKey(activity.title, activity.location, destination);
  const cacheRef = db.collection("place_cache").doc(cacheKey);
  const now = Date.now();

  // 1. Check Firestore place_cache
  try {
    const snap = await cacheRef.get();
    if (snap.exists) {
      const cached = snap.data() as PlaceCacheEntry;
      const ageMs = now - (cached.cachedAt || 0);
      const ttl = cached.found ? PLACE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;

      if (ageMs < ttl) {
        // Refresh short-lived photoUri if we have a photoName and photo cache expired
        if (
          cached.found &&
          cached.photoName &&
          (!cached.photoUrl || now - (cached.photoCachedAt || 0) >= PHOTO_URI_TTL_MS)
        ) {
          const refreshedUri = await fetchPlacePhotoUri(
            cached.photoName,
            placesApiKey
          );
          if (refreshedUri) {
            cached.photoUrl = refreshedUri;
            cached.photoCachedAt = now;
            await cacheRef
              .set(
                { photoUrl: refreshedUri, photoCachedAt: now },
                { merge: true }
              )
              .catch(() => {});
          }
        }
        return applyCacheEntry(activity, cached, fallbackMapsUrl);
      }
    }
  } catch (err) {
    console.warn("place_cache read failed:", err);
  }

  // 2. Cache miss -> Query Google Places API (New) Text Search
  const textQuery = buildSearchQuery(activity.title, activity.location, destination);
  const requestBody: Record<string, unknown> = {
    textQuery,
    maxResultCount: 3,
  };

  const hasValidModelCoords = isValidCoordinates(activity.coordinates);
  if (hasValidModelCoords && activity.coordinates) {
    requestBody.locationBias = {
      circle: {
        center: {
          latitude: activity.coordinates.lat,
          longitude: activity.coordinates.lng,
        },
        radius: 35000.0,
      },
    };
  }

  try {
    const res = await fetch(PLACES_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": placesApiKey,
        "X-Goog-FieldMask": PLACES_FIELD_MASK,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.warn(`Places API searchText HTTP ${res.status} for "${textQuery}"`);
      return {
        ...activity,
        link: safeLink,
        mapsUrl: fallbackMapsUrl,
        verified: false,
      };
    }

    const json = (await res.json()) as PlacesSearchResponse;
    const candidates = Array.isArray(json.places) ? json.places : [];
    const place = candidates.find((cand) => {
      if (!hasValidModelCoords || !activity.coordinates) return true;
      const lat = cand.location?.latitude;
      const lng = cand.location?.longitude;
      if (typeof lat !== "number" || typeof lng !== "number") return false;
      const distKm = haversineKm(activity.coordinates, { lat, lng });
      return distKm <= MAX_VERIFIED_DISTANCE_KM;
    });

    if (!place) {
      if (candidates.length > 0) {
        console.warn(
          `Rejected ${candidates.length} Places match(es) > ${MAX_VERIFIED_DISTANCE_KM}km away for "${textQuery}"`
        );
      }
      const negativeEntry: PlaceCacheEntry = {
        query: textQuery,
        found: false,
        cachedAt: now,
      };
      await cacheRef.set(negativeEntry).catch(() => {});
      return {
        ...activity,
        link: safeLink,
        mapsUrl: fallbackMapsUrl,
        verified: false,
      };
    }

    const photo = place.photos?.[0];
    const photoName = photo?.name;
    const photoAttribution = photo?.authorAttributions?.[0]?.displayName;
    const photoUrl = photoName
      ? await fetchPlacePhotoUri(photoName, placesApiKey)
      : undefined;

    const verifiedCoords =
      typeof place.location?.latitude === "number" &&
      typeof place.location?.longitude === "number"
        ? { lat: place.location.latitude, lng: place.location.longitude }
        : undefined;

    const cacheEntry: PlaceCacheEntry = {
      query: textQuery,
      found: true,
      placeId: place.id,
      displayName: place.displayName?.text,
      formattedAddress: place.formattedAddress,
      coordinates: verifiedCoords,
      rating: typeof place.rating === "number" ? place.rating : undefined,
      userRatingCount:
        typeof place.userRatingCount === "number"
          ? place.userRatingCount
          : undefined,
      mapsUrl: isValidHttpUrl(place.googleMapsUri)
        ? place.googleMapsUri
        : fallbackMapsUrl,
      photoName,
      photoUrl,
      photoAttribution,
      photoCachedAt: photoUrl ? now : undefined,
      cachedAt: now,
    };

    await cacheRef
      .set(stripUndefined(cacheEntry as unknown as Record<string, unknown>))
      .catch((err) => console.warn("place_cache write failed:", err));

    return applyCacheEntry(activity, cacheEntry, fallbackMapsUrl);
  } catch (err) {
    console.warn(`Places API enrichment failed for "${textQuery}":`, err);
    return {
      ...activity,
      link: safeLink,
      mapsUrl: fallbackMapsUrl,
      verified: false,
    };
  }
}

export async function enrichActivities(
  db: Firestore,
  activities: ActivityDetail[],
  destination: string,
  placesApiKey: string | null
): Promise<ActivityDetail[]> {
  if (!Array.isArray(activities) || activities.length === 0) return [];
  return Promise.all(
    activities.map((act) => enrichActivity(db, act, destination, placesApiKey))
  );
}

export async function enrichDaySchedule(
  db: Firestore,
  day: DaySchedule,
  destination: string,
  placesApiKey: string | null
): Promise<DaySchedule> {
  const [morning, afternoon, evening] = await Promise.all([
    enrichActivities(db, Array.isArray(day.morning) ? day.morning : [], destination, placesApiKey),
    enrichActivities(db, Array.isArray(day.afternoon) ? day.afternoon : [], destination, placesApiKey),
    enrichActivities(db, Array.isArray(day.evening) ? day.evening : [], destination, placesApiKey),
  ]);

  return {
    ...day,
    morning,
    afternoon,
    evening,
  };
}
