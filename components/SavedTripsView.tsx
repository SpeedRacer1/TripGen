import React, { useState } from 'react';
import { SavedTrip, TripBudget, User } from '../types';
import { diffDaysInclusive, formatShortDate } from './DateRangePicker';
import { MagneticCTA } from './ds/MagneticCTA';
import { ArrowRightIcon, LockIcon, TrashIcon } from './ds/EditorialIcons';
import { deriveTripRoute, getCityPhotoFallback } from '../utils/iata';

interface SavedTripsViewProps {
  currentUser: User | null;
  savedTrips: SavedTrip[];
  getHeroPhoto: (trip: SavedTrip) => string | null;
  onOpenTrip: (trip: SavedTrip) => void;
  onDeleteTrip: (e: React.MouseEvent, id: string) => void;
  onPlanNew: () => void;
  onSignIn: () => void;
}

const BUDGET_SYMBOLS: Record<TripBudget, string> = {
  Budget: '$',
  'Mid-Range': '$$',
  Luxury: '$$$',
};

const BARCODE_WIDTHS = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 2, 3, 1];

const PassBarcode: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex items-stretch gap-[2px] h-5 select-none ${className}`} aria-hidden="true">
    {BARCODE_WIDTHS.map((w, idx) => (
      <span
        key={idx}
        className="bg-ink-900/75 rounded-[0.5px]"
        style={{ width: `${w}px` }}
      />
    ))}
  </div>
);

interface TripStatusBadge {
  label: string;
  isPast: boolean;
}

function getTripStatus(startDate?: string, endDate?: string): TripStatusBadge {
  if (!startDate) return { label: 'FLEXIBLE', isPast: false };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const start = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return { label: 'FLEXIBLE', isPast: false };

  const end = endDate ? new Date(`${endDate}T00:00:00`) : start;
  const effectiveEnd = Number.isNaN(end.getTime()) ? start : end;

  if (effectiveEnd < today) {
    return { label: 'PAST', isPast: true };
  }

  const diffDays = Math.round((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return { label: 'IN PROGRESS', isPast: false };
  if (diffDays === 1) return { label: 'TOMORROW', isPast: false };
  if (diffDays <= 60) return { label: `IN ${diffDays} DAYS`, isPast: false };
  return { label: 'UPCOMING', isPast: false };
}

function formatCompactDateRange(startDate?: string, endDate?: string): string {
  if (!startDate && !endDate) return 'Flexible dates';
  if (startDate && !endDate) return formatShortDate(startDate).toUpperCase();
  if (!startDate && endDate) return formatShortDate(endDate).toUpperCase();

  const startLabel = formatShortDate(startDate!).toUpperCase();
  const endLabel = formatShortDate(endDate!).toUpperCase();
  const startMonth = startLabel.split(' ')[0];
  const endParts = endLabel.split(' ');

  if (startMonth && endParts[0] === startMonth && endParts[1]) {
    return `${startLabel} – ${endParts[1]}`;
  }
  return `${startLabel} – ${endLabel}`;
}

interface BoardingPassCardProps {
  trip: SavedTrip;
  heroUrl: string | null;
  onOpen: () => void;
  onDelete: (e: React.MouseEvent) => void;
}

const BoardingPassCard: React.FC<BoardingPassCardProps> = ({
  trip,
  heroUrl,
  onOpen,
  onDelete,
}) => {
  const title = trip.response.options[0]?.tripTitle || trip.formData.destination || 'Saved Itinerary';
  const route = deriveTripRoute(trip.formData);
  const status = getTripStatus(trip.formData.startDate, trip.formData.endDate);
  const dateRange = formatCompactDateRange(trip.formData.startDate, trip.formData.endDate);

  const scheduleDays = trip.response.options[0]?.schedule?.length || 0;
  const computedDays =
    trip.formData.startDate && trip.formData.endDate
      ? diffDaysInclusive(trip.formData.startDate, trip.formData.endDate)
      : scheduleDays;
  const daysLabel = computedDays > 0 ? `${computedDays} ${computedDays === 1 ? 'DAY' : 'DAYS'}` : 'FLEXIBLE';

  const pace = (trip.formData.pace || 'Balanced').toUpperCase();
  const budgetSymbol = BUDGET_SYMBOLS[trip.formData.budget || 'Mid-Range'] || '$$';

  const fallbackPhoto = getCityPhotoFallback(trip.formData.destination, title);
  const [imgSrc, setImgSrc] = useState<string>(heroUrl || fallbackPhoto);
  const [imgFailed, setImgFailed] = useState(false);

  const handleImageError = () => {
    if (imgSrc !== fallbackPhoto) {
      setImgSrc(fallbackPhoto);
    } else {
      setImgFailed(true);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      className={`group bg-paper-card rounded-3xl border border-leaf-rule overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-0.5 hover:border-matcha-deep hover:shadow-[0_20px_40px_-24px_rgba(16,26,18,0.26)] focus:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
        status.isPast ? 'opacity-90' : ''
      }`}
    >
      {/* Top Carrier Band — matches TripForm.tsx Boarding Pass header */}
      <div
        className={`px-5 sm:px-6 py-2.5 flex items-center justify-between gap-3 ${
          status.isPast ? 'bg-ink-700 text-white' : 'bg-matcha-deep text-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <svg
            className="w-3.5 h-3.5 text-acid-mint shrink-0"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
          </svg>
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] font-semibold text-white truncate">
            BOARDING PASS
          </span>
        </div>

        <span
          className={`font-mono text-[10px] uppercase tracking-[0.12em] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
            status.isPast
              ? 'bg-white/15 text-white/90'
              : 'bg-acid-mint text-matcha-deep'
          }`}
        >
          {status.label}
        </span>
      </div>

      {/* Two-Part Ticket Body */}
      <div className="flex flex-col md:flex-row">
        {/* Left Main Pass */}
        <div className="flex-1 min-w-0 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2.5">
              {/* Sculptural IATA Route Strip — matches TripForm.tsx */}
              <div className="flex items-center gap-2 sm:gap-2.5">
                <span className="font-mono text-2xl sm:text-[28px] font-semibold tracking-tight text-ink-900 leading-none shrink-0">
                  {route.originCode}
                </span>

                <div
                  className="flex-1 max-w-[116px] flex items-center gap-1.5"
                  aria-hidden="true"
                >
                  <span className="w-1.5 h-1.5 rounded-full border-[1.5px] border-matcha-deep bg-paper-card shrink-0" />
                  <span className="flex-1 border-t border-dashed border-leaf-rule" />
                  <span className="text-persimmon shrink-0">
                    <svg
                      className="w-3.5 h-3.5 rotate-90"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
                    </svg>
                  </span>
                  <span className="flex-1 border-t border-dashed border-leaf-rule" />
                  <span className="w-1.5 h-1.5 rounded-full bg-persimmon shrink-0" />
                </div>

                <span className="font-mono text-2xl sm:text-[28px] font-semibold tracking-tight text-matcha-deep leading-none shrink-0">
                  {route.destCode}
                </span>
              </div>

              {/* Clean Instrument Sans Trip Title */}
              <h3 className="font-sans font-semibold text-lg sm:text-[19px] leading-snug tracking-[-0.015em] text-ink-900 line-clamp-2">
                {title}
              </h3>
            </div>

            {/* Square City Photo Vignette */}
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-leaf-rule bg-matcha-deep shrink-0 shadow-sm">
              {!imgFailed ? (
                <img
                  src={imgSrc}
                  alt={trip.formData.destination || title}
                  onError={handleImageError}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-matcha-deep to-ink-900">
                  <span className="font-mono text-sm font-semibold tracking-widest text-acid-mint">
                    {route.destCode}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Compact 3-Column Spec Bar */}
          <div className="grid grid-cols-3 gap-3 pt-3.5 border-t border-matcha-inset">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                DATES
              </p>
              <p className="font-mono text-xs font-semibold text-ink-900 mt-0.5 truncate">
                {dateRange}
              </p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                DAYS
              </p>
              <p className="font-mono text-xs font-semibold text-ink-900 mt-0.5 truncate">
                {daysLabel}
              </p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                STYLE
              </p>
              <p className="font-mono text-xs font-semibold text-matcha-deep mt-0.5 truncate">
                {pace} · {budgetSymbol}
              </p>
            </div>
          </div>
        </div>

        {/* Perforated Tear-Off Stub */}
        <div className="relative md:w-44 shrink-0 bg-cream-canvas/55 border-t md:border-t-0 md:border-l border-dashed border-leaf-rule px-5 py-3.5 md:p-5 flex flex-row md:flex-col items-center md:items-end justify-between gap-3 transition-transform duration-300 md:group-hover:translate-x-0.5">
          {/* Semicircular Ticket Cutout Notches (Mobile: left/right; Desktop: top/bottom) */}
          <span
            aria-hidden="true"
            className="md:hidden absolute -top-[9px] -left-[9px] w-[18px] h-[18px] rounded-full bg-cream-canvas border border-leaf-rule"
          />
          <span
            aria-hidden="true"
            className="md:hidden absolute -top-[9px] -right-[9px] w-[18px] h-[18px] rounded-full bg-cream-canvas border border-leaf-rule"
          />
          <span
            aria-hidden="true"
            className="hidden md:block absolute -top-[9px] -left-[9px] w-[18px] h-[18px] rounded-full bg-cream-canvas border border-leaf-rule"
          />
          <span
            aria-hidden="true"
            className="hidden md:block absolute -bottom-[9px] -left-[9px] w-[18px] h-[18px] rounded-full bg-cream-canvas border border-leaf-rule"
          />

          {/* Delete Action (Desktop top-right; Mobile right) */}
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${title}`}
            title="Delete Trip"
            className="order-3 md:order-1 min-w-[44px] min-h-[44px] rounded-full bg-matcha-inset/80 hover:bg-persimmon text-ink-muted hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <TrashIcon className="w-4 h-4" />
          </button>

          {/* Micro-Barcode */}
          <div className="order-1 md:order-2 md:self-center">
            <PassBarcode />
          </div>

          {/* Open Pass CTA */}
          <span className="order-2 md:order-3 inline-flex items-center gap-1 font-mono text-xs font-semibold text-matcha-deep group-hover:text-persimmon transition-colors shrink-0">
            Open
            <ArrowRightIcon className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </div>
  );
};

export const SavedTripsView: React.FC<SavedTripsViewProps> = ({
  currentUser,
  savedTrips,
  getHeroPhoto,
  onOpenTrip,
  onDeleteTrip,
  onPlanNew,
  onSignIn,
}) => {
  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto my-8 bg-paper-card rounded-3xl border border-leaf-rule overflow-hidden shadow-[0_14px_34px_-22px_rgba(16,26,18,0.16)] animate-fade-in-up">
        <div className="bg-matcha-deep text-white px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-acid-mint shrink-0" aria-hidden="true" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-acid-mint">
              MY TRIPS
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-white/80">
            SIGN IN
          </span>
        </div>
        <div className="p-8 sm:p-10 text-center">
          <div className="w-14 h-14 bg-acid-mint text-matcha-deep border border-leaf-rule rounded-2xl flex items-center justify-center mx-auto mb-5">
            <LockIcon className="w-6 h-6" />
          </div>
          <h2
            data-testid="saved-trips-locked"
            className="text-2xl font-sans font-semibold tracking-tight text-ink-900 mb-2"
          >
            Your Saved Trips
          </h2>
          <p className="text-ink-700 text-sm mb-7 leading-relaxed max-w-sm mx-auto">
            Sign in to save itineraries, revisit past trips, and pick up right where you left off.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[48px] px-6 py-3 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-semibold text-sm inline-flex items-center gap-2 shadow-sm transition-colors"
          >
            <span>Sign In or Create Account</span>
            <ArrowRightIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-leaf-rule pb-5 mb-7">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-matcha-deep font-semibold">
            BOARDING PASSES
          </p>
          <h2 className="font-sans font-semibold text-3xl sm:text-4xl tracking-[-0.03em] text-ink-900 mt-1">
            My Trips
          </h2>
        </div>
        <MagneticCTA variant="persimmon" size="md" onClick={onPlanNew}>
          Plan a New Trip
          <ArrowRightIcon className="w-4 h-4" />
        </MagneticCTA>
      </div>

      {savedTrips.length === 0 ? (
        <div className="bg-paper-card p-10 rounded-3xl border border-leaf-rule text-center">
          <p className="font-sans font-semibold text-xl tracking-tight text-ink-900 mb-2">
            No boarding passes yet
          </p>
          <p className="font-sans text-sm text-ink-muted mb-6">
            Generate an itinerary and tap Save to keep it here.
          </p>
          <MagneticCTA variant="matcha" size="md" onClick={onPlanNew}>
            Plan Your Trip
          </MagneticCTA>
        </div>
      ) : (
        <div className="space-y-4">
          {savedTrips.map((trip) => (
            <BoardingPassCard
              key={trip.id}
              trip={trip}
              heroUrl={getHeroPhoto(trip)}
              onOpen={() => onOpenTrip(trip)}
              onDelete={(e) => onDeleteTrip(e, trip.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
