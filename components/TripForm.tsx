import React, { useEffect, useMemo, useState } from 'react';
import {
  TripFormData,
  TripLeg,
  AdventureMode,
  UserSettings,
  TripPace,
  TripBudget,
  TRIP_PACES,
  TRIP_BUDGETS,
  BookingImportResult,
} from '../types';
import {
  DateRangePicker,
  addDaysIso,
  diffDaysInclusive,
  formatShortDate,
} from './DateRangePicker';
import { BookingImportModal } from './BookingImportModal';
import { trackEvent } from '../services/analyticsService';

interface TripFormProps {
  formData: TripFormData;
  setFormData: React.Dispatch<React.SetStateAction<TripFormData>>;
  onSubmit: () => void;
  isLoading: boolean;
  userSettings: UserSettings;
}

const DESTINATION_EXAMPLES = [
  'Tokyo & Kyoto',
  'Rome & London',
  'Amalfi Coast',
  'Lisbon & Porto',
  'Banff National Park',
];

const BUDGET_SYMBOLS: Record<TripBudget, string> = {
  Budget: '$',
  'Mid-Range': '$$',
  Luxury: '$$$',
};

function computeLegsWithDates(legs: TripLeg[], startDate: string): TripLeg[] {
  let cursor = startDate;
  return legs.map((leg) => {
    const safeDays = Math.max(1, leg.days || 1);
    if (!cursor) {
      return { ...leg, days: safeDays, startDate: undefined, endDate: undefined };
    }
    const legStart = cursor;
    const legEnd = addDaysIso(legStart, safeDays - 1);
    cursor = addDaysIso(legEnd, 1);
    return { ...leg, days: safeDays, startDate: legStart, endDate: legEnd };
  });
}

function splitEvenly(legs: TripLeg[], totalDays: number): TripLeg[] {
  if (legs.length === 0) return legs;
  const target = Math.max(legs.length, totalDays);
  const base = Math.floor(target / legs.length);
  const remainder = target % legs.length;
  return legs.map((l, i) => ({ ...l, days: base + (i < remainder ? 1 : 0) }));
}

function distributeDaysAcrossLegs(legs: TripLeg[], totalDays: number): TripLeg[] {
  if (legs.length === 0) return legs;
  const target = Math.max(legs.length, totalDays);
  const currentSum = legs.reduce((acc, l) => acc + Math.max(1, l.days || 1), 0);

  if (currentSum === target) return legs;

  const scaled = legs.map((l) =>
    Math.max(1, Math.round((Math.max(1, l.days || 1) / currentSum) * target))
  );
  let sum = scaled.reduce((a, b) => a + b, 0);

  let idx = 0;
  while (sum < target) {
    scaled[idx % scaled.length] += 1;
    sum += 1;
    idx += 1;
  }
  idx = scaled.length - 1;
  while (sum > target) {
    if (scaled[idx] > 1) {
      scaled[idx] -= 1;
      sum -= 1;
    }
    idx = (idx - 1 + scaled.length) % scaled.length;
  }

  return legs.map((l, i) => ({ ...l, days: scaled[i] }));
}

function inferAdventureMode(count: number, agesStr: string): AdventureMode {
  if (count === 1) return AdventureMode.SOLO;
  const ages = agesStr
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n));
  if (ages.some((a) => a < 16)) return AdventureMode.FAMILY;
  return AdventureMode.MIXED;
}

export const TripForm: React.FC<TripFormProps> = ({
  formData,
  setFormData,
  onSubmit,
  isLoading,
  userSettings,
}) => {
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [showImportModal, setShowImportModal] = useState(false);
  const [importedBadges, setImportedBadges] = useState<string[]>([]);
  const [hasTrackedFormStart, setHasTrackedFormStart] = useState(false);

  useEffect(() => {
    if (!hasTrackedFormStart && (formData.destination.trim().length > 0 || Boolean(formData.startDate) || Boolean(formData.endDate))) {
      setHasTrackedFormStart(true);
      trackEvent('trip_form_started');
    }
  }, [hasTrackedFormStart, formData.destination, formData.startDate, formData.endDate]);

  const selectedPace: TripPace = formData.pace || 'Balanced';
  const selectedBudget: TripBudget = formData.budget || 'Mid-Range';

  const isMultiCity = Boolean(formData.legs && formData.legs.length >= 2);
  const totalSelectedDays = useMemo(
    () =>
      formData.startDate && formData.endDate
        ? diffDaysInclusive(formData.startDate, formData.endDate)
        : 0,
    [formData.startDate, formData.endDate]
  );

  const computedLegs = useMemo(() => {
    if (!formData.legs || formData.legs.length === 0) return [];
    return computeLegsWithDates(formData.legs, formData.startDate);
  }, [formData.legs, formData.startDate]);

  // Auto-fill preferences if empty and settings exist
  useEffect(() => {
    if (!formData.preferences && userSettings.defaultPreferences) {
      setFormData((prev) => ({ ...prev, preferences: userSettings.defaultPreferences }));
    }
  }, [userSettings.defaultPreferences, formData.preferences, setFormData]);

  const clearError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleChange = (field: keyof TripFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    clearError(field);
  };

  const syncMultiCityState = (rawLegs: TripLeg[], currentStartDate: string, lockEndDate = false) => {
    const withDates = computeLegsWithDates(rawLegs, currentStartDate);
    const joinedDestination = withDates
      .map((l) => l.destination.trim())
      .filter(Boolean)
      .join(' & ');
    const lastEnd = withDates[withDates.length - 1]?.endDate;

    setFormData((prev) => ({
      ...prev,
      destination: joinedDestination,
      legs: withDates,
      endDate: !lockEndDate && currentStartDate && lastEnd ? lastEnd : prev.endDate,
    }));
  };

  const handleDateRangeChange = (startDate: string, endDate: string) => {
    clearError('dates');
    setFormData((prev) => {
      if (prev.legs && prev.legs.length >= 2) {
        const totalDays = startDate && endDate ? diffDaysInclusive(startDate, endDate) : 0;
        const resized =
          totalDays >= prev.legs.length
            ? distributeDaysAcrossLegs(prev.legs, totalDays)
            : prev.legs;
        const withDates = computeLegsWithDates(resized, startDate);
        const syncedEnd =
          startDate && withDates.length > 0 && totalDays > 0 && totalDays < prev.legs.length
            ? withDates[withDates.length - 1].endDate || endDate
            : endDate;
        return {
          ...prev,
          startDate,
          endDate: syncedEnd,
          legs: withDates,
        };
      }
      return { ...prev, startDate, endDate };
    });
  };

  const handleAddCityLeg = () => {
    clearError('destination');
    const existingTotal = totalSelectedDays || 6;

    if (!isMultiCity) {
      const initial = splitEvenly(
        [
          { destination: formData.destination.trim(), days: 1 },
          { destination: '', days: 1 },
        ],
        existingTotal
      );
      syncMultiCityState(initial, formData.startDate, Boolean(totalSelectedDays));
    } else {
      const nextRaw: TripLeg[] = [...(formData.legs || []), { destination: '', days: 1 }];
      const nextLegs =
        totalSelectedDays >= nextRaw.length
          ? splitEvenly(nextRaw, totalSelectedDays)
          : nextRaw;
      syncMultiCityState(nextLegs, formData.startDate, totalSelectedDays >= nextRaw.length);
    }
  };

  const handleUpdateLegCity = (idx: number, city: string) => {
    clearError('destination');
    const next = (formData.legs || []).map((leg, i) =>
      i === idx ? { ...leg, destination: city } : leg
    );
    syncMultiCityState(next, formData.startDate, true);
  };

  // Locked-total 2-city drag slider (zero mental math)
  const handleTwoCitySliderChange = (firstCityDays: number) => {
    if (!formData.legs || formData.legs.length !== 2 || totalSelectedDays < 2) return;
    const clampedFirst = Math.max(1, Math.min(totalSelectedDays - 1, firstCityDays));
    const secondCityDays = totalSelectedDays - clampedFirst;
    const next: TripLeg[] = [
      { ...formData.legs[0], days: clampedFirst },
      { ...formData.legs[1], days: secondCityDays },
    ];
    syncMultiCityState(next, formData.startDate, true);
  };

  // Locked-total stepper for 3+ cities (borrows from neighbor leg so total never drifts)
  const handleLockedLegStep = (idx: number, delta: number) => {
    if (!formData.legs || formData.legs.length < 3) return;
    const next = formData.legs.map((l) => ({ ...l }));

    if (totalSelectedDays >= next.length) {
      if (delta > 0) {
        // Find a neighbor leg with > 1 day to borrow from
        let donorIdx = -1;
        for (let offset = 1; offset < next.length; offset++) {
          const candidate = (idx + offset) % next.length;
          if ((next[candidate].days || 1) > 1) {
            donorIdx = candidate;
            break;
          }
        }
        if (donorIdx === -1) return;
        next[idx].days = (next[idx].days || 1) + 1;
        next[donorIdx].days = (next[donorIdx].days || 1) - 1;
      } else if (delta < 0) {
        if ((next[idx].days || 1) <= 1) return;
        const recipientIdx = (idx + 1) % next.length;
        next[idx].days = (next[idx].days || 1) - 1;
        next[recipientIdx].days = (next[recipientIdx].days || 1) + 1;
      }
      syncMultiCityState(next, formData.startDate, true);
    } else {
      next[idx].days = Math.max(1, Math.min(30, (next[idx].days || 1) + delta));
      syncMultiCityState(next, formData.startDate, false);
    }
  };

  const handleEvenSplit = () => {
    if (!formData.legs || formData.legs.length < 2 || totalSelectedDays < formData.legs.length) {
      return;
    }
    const even = splitEvenly(formData.legs, totalSelectedDays);
    syncMultiCityState(even, formData.startDate, true);
  };

  const handleRemoveLeg = (idx: number) => {
    const remaining = (formData.legs || []).filter((_, i) => i !== idx);
    if (remaining.length <= 1) {
      const singleCity = remaining[0]?.destination || '';
      setFormData((prev) => ({
        ...prev,
        destination: singleCity,
        legs: undefined,
      }));
    } else {
      const redistributed =
        totalSelectedDays >= remaining.length
          ? distributeDaysAcrossLegs(remaining, totalSelectedDays)
          : remaining;
      syncMultiCityState(redistributed, formData.startDate, totalSelectedDays >= remaining.length);
    }
  };

  const handleExampleClick = (example: string) => {
    clearError('destination');
    const parts = example
      .split(/\s*&\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length >= 2) {
      const total = totalSelectedDays || 6;
      const even = splitEvenly(
        parts.map((city) => ({ destination: city, days: 1 })),
        total
      );
      syncMultiCityState(even, formData.startDate, Boolean(totalSelectedDays));
    } else {
      setFormData((prev) => ({
        ...prev,
        destination: example,
        legs: undefined,
      }));
    }
  };

  const handleBookingImported = (result: BookingImportResult) => {
    setErrors({});
    setImportedBadges(
      result.detectedItems && result.detectedItems.length > 0
        ? result.detectedItems
        : [result.destination]
    );

    setFormData((prev) => {
      const nextStart = result.startDate || prev.startDate;
      const nextEnd = result.endDate || prev.endDate;
      const hasMultiLegs = Boolean(result.legs && result.legs.length >= 2);
      const nextLegs = hasMultiLegs
        ? computeLegsWithDates(result.legs!, nextStart)
        : undefined;
      const nextDest =
        result.destination ||
        (nextLegs ? nextLegs.map((l) => l.destination).join(' & ') : prev.destination);

      const nextCount = result.travelerCount
        ? Math.max(1, Math.min(20, result.travelerCount))
        : prev.travelers.count;
      const existingAges = prev.travelers.ages
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const nextAges =
        nextCount > existingAges.length
          ? [...existingAges, ...Array(nextCount - existingAges.length).fill('25')]
          : existingAges.slice(0, nextCount);
      const agesJoined = nextAges.join(', ');

      const mergedPrefs = result.notesSummary
        ? prev.preferences && !prev.preferences.includes(result.notesSummary)
          ? `${result.notesSummary}\n${prev.preferences}`
          : result.notesSummary
        : prev.preferences;

      return {
        ...prev,
        destination: nextDest,
        legs: nextLegs,
        startDate: nextStart,
        endDate: nextEnd,
        travelers: { count: nextCount, ages: agesJoined },
        mode: inferAdventureMode(nextCount, agesJoined),
        preferences: mergedPrefs,
      };
    });
  };

  const validateAndSubmit = () => {
    const newErrors: { [key: string]: string } = {};

    if (isMultiCity) {
      const emptyLeg = (formData.legs || []).some((l) => l.destination.trim().length < 2);
      if (emptyLeg) {
        newErrors.destination = 'Enter a city or region for each stop.';
      }
    } else if (!formData.destination.trim() || formData.destination.trim().length < 2) {
      newErrors.destination = 'Enter a destination to begin.';
    }

    if (!formData.startDate || !formData.endDate) {
      newErrors.dates = 'Select departure and return dates.';
    } else if (formData.startDate > formData.endDate) {
      newErrors.dates = 'Return date cannot be before departure.';
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length === 0) {
      onSubmit();
    }
  };

  const handleTravelerCount = (delta: number) => {
    const newCount = Math.max(1, Math.min(20, formData.travelers.count + delta));
    const currentAges = formData.travelers.ages
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const newAges =
      newCount > currentAges.length
        ? [...currentAges, ...Array(newCount - currentAges.length).fill('25')]
        : currentAges.slice(0, newCount);

    const agesJoined = newAges.join(', ');
    setFormData((prev) => ({
      ...prev,
      travelers: { count: newCount, ages: agesJoined },
      mode: inferAdventureMode(newCount, agesJoined),
    }));
  };

  const handleAgeChange = (index: number, age: string) => {
    const currentAges = formData.travelers.ages.split(',').map((s) => s.trim());
    while (currentAges.length < formData.travelers.count) currentAges.push('25');
    currentAges[index] = age;
    const agesJoined = currentAges.join(', ');
    setFormData((prev) => ({
      ...prev,
      travelers: { ...prev.travelers, ages: agesJoined },
      mode: inferAdventureMode(prev.travelers.count, agesJoined),
    }));
  };

  const ageOptions = Array.from({ length: 100 }, (_, i) => i + 1);
  const currentAgesArray = formData.travelers.ages
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="max-w-xl mx-auto animate-fade-in-up">
      <div className="bg-white rounded-[2rem] shadow-2xl overflow-hidden relative border border-navy-900/5">
        {/* Clean Minimal Header */}
        <div className="bg-navy-900 px-6 pt-7 pb-11 md:px-8 md:pt-8 md:pb-12 relative overflow-hidden text-center">
          <div className="absolute inset-0 pointer-events-none">
            <div className="w-56 h-56 bg-gold-500/10 rounded-full blur-3xl absolute -top-10 left-8" />
            <div className="w-56 h-56 bg-blue-400/10 rounded-full blur-3xl absolute -bottom-10 right-8" />
          </div>
          <h2 data-testid="trip-form-heading" className="relative z-10 text-2xl md:text-3xl font-serif font-bold text-white tracking-tight">
            Plan Your Trip
          </h2>
        </div>

        {/* Form Body */}
        <div className="relative z-20 -mt-6 px-5 pb-6 md:px-8 md:pb-8 space-y-5">
          {/* Destination / Lightweight Multi-City Builder */}
          <div>
            {!isMultiCity ? (
              <div
                className={`bg-white rounded-2xl shadow-lg border transition-colors ${
                  errors.destination
                    ? 'border-red-400 bg-red-50/40'
                    : 'border-navy-900/10 focus-within:border-gold-500 focus-within:ring-2 focus-within:ring-gold-500/20'
                }`}
              >
                <div className="relative flex items-center">
                  <div
                    className={`pl-4 pr-2.5 pointer-events-none transition-colors ${
                      errors.destination ? 'text-red-400' : 'text-navy-700/45'
                    }`}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.75"
                        d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.75"
                        d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                  </div>
                  <input
                    type="text"
                    value={formData.destination}
                    onChange={(e) => handleChange('destination', e.target.value)}
                    placeholder="Where to? (e.g. Kyoto, Amalfi Coast)"
                    aria-label="Destination"
                    className="w-full min-h-[54px] bg-transparent text-navy-900 font-semibold text-[15px] py-3.5 pr-10 outline-none placeholder:font-normal placeholder:text-navy-700/40"
                  />
                  {formData.destination && (
                    <button
                      type="button"
                      onClick={() => handleChange('destination', '')}
                      aria-label="Clear destination"
                      className="absolute right-2 w-9 h-9 rounded-full flex items-center justify-center text-navy-700/40 hover:text-navy-900 hover:bg-gray-100 transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow-lg border border-navy-900/10 p-3 space-y-2">
                {computedLegs.map((leg, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 bg-parchment-100/75 rounded-xl px-3 py-2 border border-navy-900/5"
                  >
                    <span className="w-6 h-6 rounded-full bg-navy-900 text-gold-500 text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>

                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={leg.destination}
                        onChange={(e) => handleUpdateLegCity(idx, e.target.value)}
                        placeholder={idx === 0 ? 'First city (e.g. Rome)' : 'Next city (e.g. London)'}
                        aria-label={`Stop ${idx + 1} city`}
                        className="w-full bg-transparent text-[15px] font-semibold text-navy-900 outline-none placeholder:font-normal placeholder:text-navy-700/40"
                      />
                      {leg.startDate && leg.endDate && (
                        <span className="block text-[11px] font-medium text-navy-700/55 leading-tight mt-0.5">
                          {leg.startDate === leg.endDate
                            ? formatShortDate(leg.startDate)
                            : `${formatShortDate(leg.startDate)} – ${formatShortDate(leg.endDate)}`}
                        </span>
                      )}
                    </div>

                    {/* For 2 cities, days are controlled by the single slider below (zero clutter).
                        For 3+ cities, show compact locked-total steppers. */}
                    {computedLegs.length >= 3 && totalSelectedDays >= computedLegs.length ? (
                      <div className="flex items-center gap-1 bg-white rounded-lg p-0.5 border border-navy-900/10 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLockedLegStep(idx, -1)}
                          aria-label={`Decrease days in stop ${idx + 1}`}
                          className="w-7 h-7 rounded-md flex items-center justify-center text-navy-700 hover:bg-parchment-100 transition-colors"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 12H4" />
                          </svg>
                        </button>
                        <span className="min-w-[2rem] text-center text-xs font-bold text-navy-900">
                          {leg.days}d
                        </span>
                        <button
                          type="button"
                          onClick={() => handleLockedLegStep(idx, 1)}
                          aria-label={`Increase days in stop ${idx + 1}`}
                          className="w-7 h-7 rounded-md flex items-center justify-center text-navy-700 hover:bg-parchment-100 transition-colors"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                          </svg>
                        </button>
                      </div>
                    ) : (
                      totalSelectedDays >= 2 && (
                        <span className="text-xs font-bold text-navy-900 bg-white px-2.5 py-1 rounded-lg border border-navy-900/10 shrink-0">
                          {leg.days}d
                        </span>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => handleRemoveLeg(idx)}
                      aria-label={`Remove stop ${idx + 1}`}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-navy-700/40 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}

                {/* Lightweight Locked-Total Split Slider for 2 Cities */}
                {computedLegs.length === 2 && totalSelectedDays >= 2 && (
                  <div className="px-2 pt-2 pb-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-navy-900 mb-1.5">
                      <span className="truncate max-w-[45%]">
                        {computedLegs[0].destination.trim() || 'Stop 1'} · {computedLegs[0].days}d
                      </span>
                      <span className="truncate max-w-[45%] text-right">
                        {computedLegs[1].destination.trim() || 'Stop 2'} · {computedLegs[1].days}d
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={totalSelectedDays - 1}
                      value={computedLegs[0].days}
                      onChange={(e) => handleTwoCitySliderChange(Number(e.target.value))}
                      aria-label="Split days between stops"
                      className="w-full h-2 rounded-full appearance-none cursor-pointer bg-parchment-200 accent-navy-900"
                    />
                  </div>
                )}

                {/* Helper for 3+ cities or before dates picked */}
                {computedLegs.length >= 3 && totalSelectedDays >= computedLegs.length && (
                  <div className="flex items-center justify-between px-2 pt-1">
                    <span className="text-[11px] font-medium text-navy-700/55">
                      Locked to {totalSelectedDays} days total
                    </span>
                    <button
                      type="button"
                      onClick={handleEvenSplit}
                      className="text-[11px] font-semibold text-gold-600 hover:text-navy-900 transition-colors"
                    >
                      Even split
                    </button>
                  </div>
                )}

                {totalSelectedDays < 2 && (
                  <p className="text-[11px] font-medium text-navy-700/50 px-2 pt-0.5">
                    Pick dates below — days auto-split with a slider.
                  </p>
                )}
              </div>
            )}

            {/* Action Pills: Import Booking + Add City + Quick Picks */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-2.5 pb-0.5">
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="shrink-0 px-3 py-1.5 min-h-[34px] rounded-full text-xs font-semibold text-gold-500 bg-navy-900 hover:bg-navy-800 transition-colors inline-flex items-center gap-1.5 shadow-sm"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                  />
                </svg>
                Import booking
              </button>

              <button
                type="button"
                onClick={handleAddCityLeg}
                className="shrink-0 px-3 py-1.5 min-h-[34px] rounded-full text-xs font-semibold text-navy-900 bg-white border border-dashed border-gold-600/70 hover:bg-parchment-100 transition-colors inline-flex items-center gap-1"
              >
                <svg className="w-3.5 h-3.5 text-gold-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
                </svg>
                {isMultiCity ? 'Add stop' : 'Add city'}
              </button>

              {!isMultiCity &&
                DESTINATION_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => handleExampleClick(example)}
                    className={`shrink-0 px-3 py-1.5 min-h-[34px] rounded-full text-xs font-medium transition-all border ${
                      formData.destination === example
                        ? 'bg-navy-900 text-gold-500 border-navy-900'
                        : 'bg-parchment-100 text-navy-700/80 border-navy-900/5 hover:border-gold-500/60 hover:bg-white'
                    }`}
                  >
                    {example}
                  </button>
                ))}
            </div>

            {errors.destination && (
              <p className="text-red-500 text-xs font-medium ml-2 mt-1.5">{errors.destination}</p>
            )}
          </div>

          {/* Imported Booking Confirmation Strip */}
          {importedBadges.length > 0 && (
            <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl px-3.5 py-2.5 animate-fade-in">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-800 inline-flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                  Pre-filled from booking
                </span>
                <button
                  type="button"
                  onClick={() => setImportedBadges([])}
                  aria-label="Dismiss import notice"
                  className="text-emerald-700/60 hover:text-emerald-900 p-0.5"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {importedBadges.map((item, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] font-medium text-emerald-900 bg-white/90 border border-emerald-200 px-2.5 py-0.5 rounded-full"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Single Date Range Picker */}
          <DateRangePicker
            startDate={formData.startDate}
            endDate={formData.endDate}
            onChange={handleDateRangeChange}
            error={errors.dates}
          />

          {/* Minimalist Pace & Budget Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/70 mb-2 pl-1">
                Pace
              </label>
              <div className="grid grid-cols-3 gap-1 bg-parchment-100 p-1 rounded-2xl border border-navy-900/10">
                {TRIP_PACES.map((pace) => {
                  const active = selectedPace === pace;
                  return (
                    <button
                      key={pace}
                      type="button"
                      onClick={() => handleChange('pace', pace)}
                      className={`min-h-[44px] px-2 rounded-xl text-[13px] font-semibold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-navy-900 text-gold-500 shadow-sm'
                          : 'text-navy-700/75 hover:bg-white/80 hover:text-navy-900'
                      }`}
                    >
                      {pace}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/70 mb-2 pl-1">
                Budget
              </label>
              <div className="grid grid-cols-3 gap-1 bg-parchment-100 p-1 rounded-2xl border border-navy-900/10">
                {TRIP_BUDGETS.map((budget) => {
                  const active = selectedBudget === budget;
                  return (
                    <button
                      key={budget}
                      type="button"
                      title={budget}
                      aria-label={budget}
                      onClick={() => handleChange('budget', budget)}
                      className={`min-h-[44px] px-2 rounded-xl text-[15px] font-bold tracking-wider transition-all ${
                        active
                          ? 'bg-navy-900 text-gold-500 shadow-sm'
                          : 'text-navy-700/70 hover:bg-white/80 hover:text-navy-900'
                      }`}
                    >
                      {BUDGET_SYMBOLS[budget]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Travelers */}
          <div className="pt-1 border-t border-gray-100">
            <div className="flex items-center justify-between py-2">
              <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/70 pl-1">
                Travelers
              </label>
              <div className="flex items-center gap-2 bg-parchment-100 rounded-full p-1 border border-navy-900/10">
                <button
                  type="button"
                  onClick={() => handleTravelerCount(-1)}
                  aria-label="Decrease travelers"
                  className="w-10 h-10 rounded-full bg-white text-navy-900 shadow-sm flex items-center justify-center hover:bg-navy-900 hover:text-gold-500 transition-colors active:scale-95"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 12H4" />
                  </svg>
                </button>
                <span className="w-8 text-center font-semibold text-navy-900 text-[15px]">
                  {formData.travelers.count}
                </span>
                <button
                  type="button"
                  onClick={() => handleTravelerCount(1)}
                  aria-label="Increase travelers"
                  className="w-10 h-10 rounded-full bg-white text-navy-900 shadow-sm flex items-center justify-center hover:bg-navy-900 hover:text-gold-500 transition-colors active:scale-95"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                </button>
              </div>
            </div>

            {formData.travelers.count > 0 && (
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="text-xs font-medium text-navy-700/55 mr-1 pl-1">Ages</span>
                {Array.from({ length: formData.travelers.count }).map((_, idx) => (
                  <div key={idx} className="relative">
                    <select
                      value={currentAgesArray[idx] || '25'}
                      onChange={(e) => handleAgeChange(idx, e.target.value)}
                      aria-label={`Traveler ${idx + 1} age`}
                      className="appearance-none min-h-[40px] bg-parchment-100/80 border border-navy-900/10 text-navy-900 text-sm font-semibold py-2 pl-3.5 pr-8 rounded-xl focus:outline-none focus:border-gold-500 focus:bg-white cursor-pointer transition-colors"
                    >
                      {ageOptions.map((age) => (
                        <option key={age} value={age}>
                          {age}
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-navy-700/45">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/70 mb-2 pl-1">
              Notes
            </label>
            <textarea
              value={formData.preferences}
              onChange={(e) => handleChange('preferences', e.target.value)}
              placeholder="Food, interests, transit preferences, or must-sees..."
              rows={2}
              className="w-full bg-parchment-100/70 border border-navy-900/10 focus:border-gold-500 focus:bg-white focus:ring-2 focus:ring-gold-500/20 rounded-2xl px-4 py-3 text-[15px] text-navy-900 placeholder:text-navy-700/40 resize-none outline-none transition-all"
            />
          </div>

          {/* Submit CTA */}
          <button
            type="button"
            onClick={validateAndSubmit}
            data-testid="generate-trip-btn"
            disabled={isLoading}
            className={`w-full min-h-[52px] py-3.5 rounded-xl text-sm font-bold tracking-[0.14em] uppercase shadow-lg transition-all duration-200 ${
              isLoading
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'bg-navy-900 text-gold-500 hover:bg-navy-800 hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0'
            }`}
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2.5">
                <svg className="animate-spin h-4 w-4 text-gold-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Generating...
              </span>
            ) : (
              'Generate Itinerary'
            )}
          </button>
        </div>
      </div>

      {/* Booking Import Modal */}
      <BookingImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={handleBookingImported}
      />
    </div>
  );
};