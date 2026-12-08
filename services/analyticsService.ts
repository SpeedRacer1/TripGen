import { Analytics, getAnalytics, isSupported, logEvent } from 'firebase/analytics';
import { app, isFirebaseConfigured } from '../firebaseConfig';

export type AnalyticsEventParams = Record<string, string | number | boolean | undefined>;

export type AnalyticsEventName =
  | 'trip_form_started'
  | 'trip_generation_started'
  | 'trip_generation_completed'
  | 'trip_generation_failed'
  | 'itinerary_option2_generated'
  | 'trip_saved'
  | 'trip_shared'
  | 'shared_trip_viewed'
  | 'shared_trip_remixed'
  | 'sample_route_selected'
  | 'sample_preview_opened'
  | 'trip_exported'
  | 'auth_completed'
  | 'headless_trip_claimed'
  | 'referral_link_opened'
  | 'whatsapp_planner_cta_clicked';

let analyticsPromise: Promise<Analytics | null> | null = null;

function isLocalhost(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function getAnalyticsInstance(): Promise<Analytics | null> {
  if (!isFirebaseConfigured || typeof window === 'undefined' || isLocalhost()) {
    return Promise.resolve(null);
  }
  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => (supported ? getAnalytics(app) : null))
      .catch(() => null);
  }
  return analyticsPromise;
}

/**
 * Vendor-agnostic event tracker backed by Firebase Analytics (GA4).
 * Always guarded by `isFirebaseConfigured` + `isSupported()`, no-ops on localhost/SSR,
 * and never throws or blocks user flows. Do NOT pass PII in `params`.
 */
export function trackEvent(eventName: AnalyticsEventName, params?: AnalyticsEventParams): void {
  void getAnalyticsInstance()
    .then((analytics) => {
      if (!analytics) return;
      if (params) {
        const sanitized: Record<string, string | number | boolean> = {};
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined) {
            sanitized[key] = value;
          }
        }
        logEvent(analytics, eventName, sanitized);
      } else {
        logEvent(analytics, eventName);
      }
    })
    .catch(() => {
      // Analytics must never interrupt product flows.
    });
}
