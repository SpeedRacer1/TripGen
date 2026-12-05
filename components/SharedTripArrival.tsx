import React, { useEffect, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GeneratedResponse, TripFormData } from '../types';
import { TiltPostcard } from './ds/TiltPostcard';
import { ArrowRightIcon } from './ds/EditorialIcons';
import { SPRING_EDITORIAL, SPRING_SNAPPY } from './ds/motion';

interface SharedTripArrivalProps {
  formData: TripFormData;
  itinerary: GeneratedResponse;
  showArrivalCard: boolean;
  source?: string | null;
  onOpenItinerary: () => void;
  onClaimTrip?: () => void;
  onRemixTrip: () => void;
  onPlanNew: () => void;
}

export const SharedTripArrival: React.FC<SharedTripArrivalProps> = ({
  formData,
  itinerary,
  showArrivalCard,
  source,
  onOpenItinerary,
  onClaimTrip,
  onRemixTrip,
  onPlanNew,
}) => {
  const prefersReduced = useReducedMotion();
  const isHeadless = Boolean(source?.startsWith('headless_'));
  const primaryOption = itinerary.options[0];
  const schedule = primaryOption?.schedule || [];

  useEffect(() => {
    if (!showArrivalCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenItinerary();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showArrivalCard, onOpenItinerary]);

  const stats = useMemo(() => {
    const days = schedule.length;
    const cities =
      formData.legs && formData.legs.length >= 2 ? formData.legs.length : 1;
    const stops = schedule.reduce(
      (sum, d) =>
        sum +
        (d.morning?.length || 0) +
        (d.afternoon?.length || 0) +
        (d.evening?.length || 0),
      0
    );
    let heroPhoto: string | null = null;
    for (const day of schedule) {
      const all = [
        ...(day.morning || []),
        ...(day.afternoon || []),
        ...(day.evening || []),
      ];
      const withPhoto = all.find((a) => a.photoUrl);
      if (withPhoto?.photoUrl) {
        heroPhoto = withPhoto.photoUrl;
        break;
      }
    }
    return { days, cities, stops, heroPhoto };
  }, [schedule, formData.legs]);

  const routeCode = useMemo(() => {
    if (formData.legs && formData.legs.length >= 2) {
      return formData.legs
        .map((l) => l.destination.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase())
        .filter(Boolean)
        .join(' → ');
    }
    const clean = (formData.destination || 'TRIP').replace(/[^a-zA-Z]/g, '');
    return (clean.slice(0, 3) || 'TRG').toUpperCase();
  }, [formData]);

  return (
    <>
      {/* Phase 1: Recipient Arrival Postcard Overlay */}
      {showArrivalCard && primaryOption && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) onOpenItinerary();
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="shared-arrival-title"
          className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-ink-900/60 backdrop-blur-md"
        >
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={SPRING_EDITORIAL}
            className="bg-paper-card rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-leaf-rule"
          >
            {/* Matcha Deep Airmail Arrival Header */}
            <div className="bg-matcha-deep text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-acid-mint shrink-0" aria-hidden="true" />
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-acid-mint truncate">
                  {isHeadless ? 'YOUR PERSONALIZED ITINERARY' : 'SHARED ITINERARY'} · {routeCode}
                </span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-white shrink-0">
                {source === 'headless_whatsapp' ? 'WHATSAPP' : 'AIRMAIL'}
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h2
                  id="shared-arrival-title"
                  data-testid="shared-arrival-heading"
                  className="text-xl sm:text-2xl font-sans font-semibold tracking-tight text-ink-900 leading-tight"
                >
                  {isHeadless ? 'Your trip plan is ready' : 'You’ve been sent a trip plan'}
                </h2>
                <p className="text-xs sm:text-sm text-ink-700 leading-relaxed">
                  Explore every stop, neighborhood note, and route on the interactive map.
                </p>
              </div>

              <TiltPostcard
                title={primaryOption.tripTitle}
                subtitle={`${stats.days} days · ${stats.stops} curated stops · Verified routes`}
                routeStamp={(formData.destination || 'ITINERARY').toUpperCase()}
                metaStamp={`${stats.days} DAYS`}
                editionLabel={isHeadless ? 'PERSONALIZED EDITION' : 'SHARED EDITION'}
                imageUrl={stats.heroPhoto}
              />

              {/* 3-Column Boarding Stub Summary */}
              <div className="grid grid-cols-3 divide-x divide-leaf-rule rounded-2xl bg-cream-canvas border border-leaf-rule py-2.5 text-center">
                <div>
                  <div className="font-mono text-base font-semibold text-ink-900">
                    {stats.days}
                  </div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    {stats.days === 1 ? 'Day' : 'Days'}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-base font-semibold text-ink-900">
                    {stats.cities}
                  </div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    {stats.cities === 1 ? 'City' : 'Cities'}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-base font-semibold text-ink-900">
                    {stats.stops}
                  </div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    Stops
                  </div>
                </div>
              </div>
            </div>

            {/* Perforated Tear Line */}
            <div className="relative flex items-center" aria-hidden="true">
              <div className="w-3.5 h-6 rounded-r-full bg-ink-900/20 border-y border-r border-leaf-rule -ml-px" />
              <div className="flex-1 border-t border-dashed border-leaf-rule" />
              <div className="w-3.5 h-6 rounded-l-full bg-ink-900/20 border-y border-l border-leaf-rule -mr-px" />
            </div>

            {/* Arrival CTAs */}
            <div className="p-5 sm:p-6 pt-4 bg-cream-canvas/45 space-y-2.5">
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                transition={SPRING_SNAPPY}
                onClick={onOpenItinerary}
                className="w-full min-h-[48px] px-5 py-3 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-sans font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <span>{isHeadless ? 'Explore Itinerary' : 'Open Itinerary'}</span>
                <ArrowRightIcon className="w-4 h-4" />
              </motion.button>
              {isHeadless && onClaimTrip && (
                <button
                  type="button"
                  onClick={onClaimTrip}
                  data-testid="claim-trip-btn"
                  className="w-full min-h-[44px] px-5 py-2.5 rounded-full bg-paper-card hover:bg-cream-canvas text-ink-900 border border-leaf-rule font-sans font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>Claim &amp; Edit This Trip</span>
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* Phase 2: Persistent Recipient Floating Boarding Stub Bar */}
      {!showArrivalCard && (
        <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-5 inset-x-4 z-50 flex justify-center pointer-events-none">
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_EDITORIAL}
            className="pointer-events-auto w-full max-w-2xl rounded-full bg-ink-900/95 backdrop-blur-md text-paper-card pl-5 pr-2 py-2 flex items-center justify-between gap-3 shadow-2xl border border-matcha-deep/80"
          >
            <div className="min-w-0 flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-acid-mint shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-acid-mint truncate">
                  {isHeadless ? 'YOUR TRIP' : 'SHARED'} · {formData.destination || 'ITINERARY'}
                </p>
                <p className="text-xs text-white/80 truncate hidden sm:block">
                  {isHeadless
                    ? 'Claim to save, swap stops & auto-sync future WhatsApp trips'
                    : 'Customize dates, pace & stops for your own trip'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isHeadless && (
                <button
                  type="button"
                  onClick={onPlanNew}
                  className="hidden sm:inline-flex min-h-[44px] px-3.5 rounded-full text-white/80 hover:text-white font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors items-center"
                >
                  New Trip
                </button>
              )}
              {isHeadless && onClaimTrip ? (
                <button
                  type="button"
                  onClick={onClaimTrip}
                  className="min-h-[44px] px-4 sm:px-5 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <span>Claim &amp; Edit</span>
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRemixTrip}
                  className="min-h-[44px] px-4 sm:px-5 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-sans text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <span>Remix Trip</span>
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
};
