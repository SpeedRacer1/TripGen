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
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from './ds/motion';
import { MagneticCTA } from './ds/MagneticCTA';
import { LiquidSplitSlider } from './ds/LiquidSplitSlider';
import {
  ArrowRightIcon,
  CloseIcon,
  PinIcon,
  UploadIcon,
} from './ds/EditorialIcons';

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

interface CuratedDispatch {
  destination: string;
  tag: string;
  caption: string;
  imageUrl: string;
}

const CURATED_DISPATCHES: CuratedDispatch[] = [
  {
    destination: 'Tokyo & Kyoto',
    tag: '7 DAYS · RAIL',
    caption: 'Matcha alleys, Shinkansen & cedar shrines',
    imageUrl:
      'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=900&auto=format&fit=crop',
  },
  {
    destination: 'Lisbon & Porto',
    tag: '6 DAYS · COAST',
    caption: 'Azulejo hills, tramways & Douro cellars',
    imageUrl:
      'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?q=80&w=900&auto=format&fit=crop',
  },
  {
    destination: 'Amalfi Coast',
    tag: '5 DAYS · SEA',
    caption: 'Lemon terraces, cliffside paths & ferry coves',
    imageUrl:
      'https://images.unsplash.com/photo-1533104816931-20fa691ff6ca?q=80&w=900&auto=format&fit=crop',
  },
  {
    destination: 'Rome & London',
    tag: '8 DAYS · CULTURE',
    caption: 'Espresso piazzas to Soho bookshops',
    imageUrl:
      'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=900&auto=format&fit=crop',
  },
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

  const prefersReduced = useReducedMotion();

  const CITY_IATA: Record<string, string> = {
    tokyo: 'TYO',
    kyoto: 'KYO',
    osaka: 'OSA',
    lisbon: 'LIS',
    porto: 'OPO',
    rome: 'ROM',
    london: 'LON',
    amalfi: 'NAP',
    'amalfi coast': 'NAP',
    paris: 'PAR',
    banff: 'YYC',
    'banff national park': 'YYC',
    newyork: 'NYC',
    'new york': 'NYC',
    barcelona: 'BCN',
    madrid: 'MAD',
    florence: 'FLR',
    venice: 'VCE',
    seoul: 'SEL',
    bali: 'DPS',
    sydney: 'SYD',
  };

  const toIata = (raw: string, fallback: string): string => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return fallback;
    if (CITY_IATA[clean]) return CITY_IATA[clean];
    const letters = clean.replace(/[^a-z]/g, '');
    return (letters.slice(0, 3) || fallback).toUpperCase();
  };

  const routeOrigin = isMultiCity
    ? {
        code: toIata(computedLegs[0]?.destination || '', 'LEG 1'),
        name: computedLegs[0]?.destination.trim() || 'First City',
      }
    : {
        code: 'HOME',
        name: 'Departure',
      };

  const routeDest = isMultiCity
    ? {
        code: toIata(computedLegs[computedLegs.length - 1]?.destination || '', 'NEXT'),
        name: computedLegs[computedLegs.length - 1]?.destination.trim() || 'Next City',
      }
    : {
        code: toIata(formData.destination, 'ANY'),
        name: formData.destination.trim() || 'Open Destination',
      };

  const featuredDispatch = CURATED_DISPATCHES[0];
  const secondaryDispatches = CURATED_DISPATCHES.slice(1);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-11 items-start animate-fade-in-up">
      {/* Left Column: Editorial Masthead & Asymmetric Magazine Dispatch Spread */}
      <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
        <div className="space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-matcha-deep font-semibold flex items-center gap-2">
            <span>TRIPGEN ATELIER</span>
            <span className="text-persimmon font-bold">/</span>
            <span className="text-ink-muted">VERIFIED ROUTES</span>
          </p>

          <h1
            data-testid="trip-form-heading"
            className="font-serif text-4xl sm:text-5xl lg:text-[56px] leading-[1.0] tracking-tight text-ink-900"
          >
            Plan Your Trip
          </h1>

          <p className="text-base text-ink-700 leading-relaxed max-w-md">
            Multi-city routes, verified places, and daily walking cadence —{' '}
            <span className="font-serif italic text-matcha-deep text-[17px]">
              composed around how you travel.
            </span>
          </p>
        </div>

        {/* Asymmetric Editorial Magazine Spread: 1 Featured Wide Cover + 3-Up Print Strip */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between border-b border-leaf-rule pb-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
              CURATED DISPATCHES
            </span>
            <span className="font-serif italic text-xs text-matcha-deep">
              Tap a cover to pre-fill
            </span>
          </div>

          {/* Featured Cover */}
          <button
            type="button"
            onClick={() => handleExampleClick(featuredDispatch.destination)}
            className={`group relative w-full text-left rounded-2xl overflow-hidden border transition-all duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
              formData.destination === featuredDispatch.destination
                ? 'border-persimmon ring-2 ring-persimmon/30 shadow-md'
                : 'border-leaf-rule hover:border-matcha-deep'
            }`}
          >
            <div className="relative h-40 sm:h-44 w-full bg-matcha-deep overflow-hidden">
              <img
                src={featuredDispatch.imageUrl}
                alt={featuredDispatch.destination}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                loading="lazy"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink-900/85 via-ink-900/20 to-transparent" />
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2.5 py-0.5 rounded-full bg-persimmon text-white font-semibold">
                  FEATURED · {featuredDispatch.tag}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-white/90 bg-ink-900/45 backdrop-blur-sm px-2 py-0.5 rounded-full">
                  ED. 01
                </span>
              </div>
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
                <div>
                  <p className="font-serif text-2xl text-white leading-tight">
                    {featuredDispatch.destination}
                  </p>
                  <p className="text-xs text-white/85 mt-0.5">
                    {featuredDispatch.caption}
                  </p>
                </div>
                <span className="w-9 h-9 rounded-full bg-paper-card/90 text-ink-900 flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:bg-persimmon group-hover:text-white">
                  <ArrowRightIcon className="w-4 h-4" />
                </span>
              </div>
            </div>
          </button>

          {/* 3-Up Editorial Print Strip */}
          <div className="flex lg:grid lg:grid-cols-3 gap-2.5 overflow-x-auto lg:overflow-visible no-scrollbar pb-1 -mx-1 px-1 snap-x">
            {secondaryDispatches.map((item) => {
              const isSelected = formData.destination === item.destination;
              return (
                <button
                  key={item.destination}
                  type="button"
                  onClick={() => handleExampleClick(item.destination)}
                  className={`group relative shrink-0 w-44 lg:w-auto snap-start text-left rounded-2xl overflow-hidden border transition-all duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
                    isSelected
                      ? 'border-persimmon ring-2 ring-persimmon/30 shadow-md'
                      : 'border-leaf-rule hover:border-matcha-deep'
                  }`}
                >
                  <div className="relative h-28 w-full bg-matcha-deep overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={item.destination}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink-900/85 via-ink-900/20 to-transparent" />
                    <span className="absolute top-2 left-2 font-mono text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-paper-card/90 text-matcha-deep font-semibold backdrop-blur-sm">
                      {item.tag.split(' · ')[0]}
                    </span>
                    <div className="absolute bottom-2 left-2.5 right-2.5">
                      <p className="font-serif text-[15px] text-white leading-tight">
                        {item.destination}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quiet Editorial Colophon (Desktop) */}
        <div className="hidden lg:flex items-center justify-between pt-3 border-t border-leaf-rule font-mono text-[11px] text-ink-muted">
          <span>VERIFIED PLACES</span>
          <span className="text-leaf-rule">·</span>
          <span>MULTI-CITY RAIL</span>
          <span className="text-leaf-rule">·</span>
          <span className="text-persimmon font-semibold">PIN &amp; SWAP LIVE</span>
        </div>
      </div>

      {/* Right Column: Iconic Luxury Boarding Pass */}
      <div className="lg:col-span-7">
        <div className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_28px_60px_-30px_rgba(16,26,18,0.22)] overflow-hidden">
          {/* 1. Deep Matcha Airline Band */}
          <div className="bg-matcha-deep text-white px-5 sm:px-7 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <svg className="w-4 h-4 text-acid-mint shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
              </svg>
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] font-semibold text-white truncate">
                TRIPGEN · BOARDING PASS
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 transition-colors inline-flex items-center gap-1.5 shrink-0"
            >
              <UploadIcon className="w-3.5 h-3.5 text-acid-mint" />
              Import booking
            </button>
          </div>

          {/* 2. Live IATA Route Header + 4-Column Boarding Metadata Strip */}
          <div className="px-5 sm:px-7 pt-5 pb-4 bg-cream-canvas/45 border-b border-leaf-rule space-y-4">
            <div className="flex items-center justify-between gap-3">
              {/* Origin Code */}
              <div className="min-w-0">
                <p className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-ink-900 leading-none">
                  {routeOrigin.code}
                </p>
                <p className="text-xs text-ink-muted mt-1 truncate max-w-[110px] sm:max-w-[150px]">
                  {routeOrigin.name}
                </p>
              </div>

              {/* Animated Flight Arc Track */}
              <div className="flex-1 flex items-center gap-2 px-1 sm:px-3 min-w-[80px]" aria-hidden="true">
                <span className="w-2 h-2 rounded-full border-2 border-matcha-deep bg-paper-card shrink-0" />
                <div className="flex-1 border-t border-dashed border-leaf-rule relative flex items-center justify-center">
                  <span className="bg-cream-canvas px-1.5 text-persimmon">
                    <svg className="w-4 h-4 rotate-90" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
                    </svg>
                  </span>
                </div>
                <span className="w-2 h-2 rounded-full bg-persimmon shrink-0" />
              </div>

              {/* Destination Code */}
              <div className="text-right min-w-0">
                <p className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-matcha-deep leading-none">
                  {routeDest.code}
                </p>
                <p className="text-xs text-ink-muted mt-1 truncate max-w-[120px] sm:max-w-[170px]">
                  {routeDest.name}
                </p>
              </div>
            </div>

            {/* Crisp 4-Column Ticket Metadata Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-leaf-rule/80">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">DATES</p>
                <p className="font-mono text-xs font-semibold text-ink-900 mt-0.5 truncate">
                  {formData.startDate && formData.endDate
                    ? `${formatShortDate(formData.startDate)}–${formatShortDate(formData.endDate)}`
                    : 'FLEXIBLE'}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">DURATION</p>
                <p className="font-mono text-xs font-semibold text-ink-900 mt-0.5">
                  {totalSelectedDays > 0 ? `${totalSelectedDays} DAYS` : 'OPEN'}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">PASSENGERS</p>
                <p className="font-mono text-xs font-semibold text-ink-900 mt-0.5">
                  0{formData.travelers.count} PAX
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">CLASS</p>
                <p className="font-mono text-xs font-semibold text-matcha-deep mt-0.5">
                  {selectedPace.toUpperCase()} · {BUDGET_SYMBOLS[selectedBudget]}
                </p>
              </div>
            </div>
          </div>

          {/* 3. Interactive Composer Fields */}
          <div className="px-5 sm:px-7 py-4 space-y-3.5">
            {/* Destination */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                  Destination
                </label>
                <button
                  type="button"
                  onClick={handleAddCityLeg}
                  className="min-h-[44px] px-3 py-1 rounded-full text-xs font-semibold text-matcha-deep bg-acid-mint/70 hover:bg-acid-mint transition-colors inline-flex items-center gap-1"
                >
                  <span aria-hidden="true">+</span>
                  {isMultiCity ? 'Add stop' : 'Add city'}
                </button>
              </div>

              {!isMultiCity ? (
                <div
                  className={`rounded-2xl border transition-colors bg-cream-canvas/55 ${
                    errors.destination
                      ? 'border-persimmon bg-persimmon-soft/40'
                      : 'border-leaf-rule focus-within:border-matcha-deep focus-within:bg-white'
                  }`}
                >
                  <div className="relative flex items-center">
                    <div
                      className={`pl-3.5 pr-2 pointer-events-none ${
                        errors.destination ? 'text-persimmon' : 'text-matcha-deep'
                      }`}
                    >
                      <PinIcon className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={formData.destination}
                      onChange={(e) => handleChange('destination', e.target.value)}
                      placeholder="Where to? e.g. Kyoto, Lisbon & Porto..."
                      aria-label="Destination"
                      className="w-full min-h-[48px] bg-transparent font-serif text-xl text-ink-900 py-2.5 pr-12 outline-none placeholder:font-sans placeholder:text-sm placeholder:text-ink-muted"
                    />
                    {formData.destination && (
                      <button
                        type="button"
                        onClick={() => handleChange('destination', '')}
                        aria-label="Clear destination"
                        className="absolute right-1 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-ink-muted hover:text-ink-900 hover:bg-matcha-inset transition-colors"
                      >
                        <CloseIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-leaf-rule bg-cream-canvas/60 p-2.5 space-y-2">
                  {computedLegs.map((leg, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 bg-paper-card rounded-xl px-3 py-1.5 border border-leaf-rule"
                    >
                      <span className="w-6 h-6 rounded-full bg-matcha-deep text-white font-mono text-[11px] font-semibold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>

                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={leg.destination}
                          onChange={(e) => handleUpdateLegCity(idx, e.target.value)}
                          placeholder={idx === 0 ? 'First city (e.g. Rome)' : 'Next city (e.g. London)'}
                          aria-label={`Stop ${idx + 1} city`}
                          className="w-full min-h-[38px] bg-transparent font-serif text-lg text-ink-900 outline-none placeholder:font-sans placeholder:text-sm placeholder:text-ink-muted"
                        />
                        {leg.startDate && leg.endDate && (
                          <span className="block font-mono text-[10px] text-ink-muted leading-tight">
                            {leg.startDate === leg.endDate
                              ? formatShortDate(leg.startDate)
                              : `${formatShortDate(leg.startDate)} – ${formatShortDate(leg.endDate)}`}
                          </span>
                        )}
                      </div>

                      {computedLegs.length >= 3 && totalSelectedDays >= computedLegs.length ? (
                        <div className="flex items-center gap-1 bg-cream-canvas rounded-full p-0.5 border border-leaf-rule shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLockedLegStep(idx, -1)}
                            aria-label={`Decrease days in stop ${idx + 1}`}
                            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-ink-900 hover:bg-matcha-inset transition-colors"
                          >
                            −
                          </button>
                          <span className="min-w-[2.25rem] text-center font-mono text-xs font-semibold text-ink-900">
                            {leg.days}d
                          </span>
                          <button
                            type="button"
                            onClick={() => handleLockedLegStep(idx, 1)}
                            aria-label={`Increase days in stop ${idx + 1}`}
                            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-ink-900 hover:bg-matcha-inset transition-colors"
                          >
                            +
                          </button>
                        </div>
                      ) : (
                        totalSelectedDays >= 2 && (
                          <span className="font-mono text-xs font-semibold text-matcha-deep bg-acid-mint px-2.5 py-1 rounded-full shrink-0">
                            {leg.days}d
                          </span>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveLeg(idx)}
                        aria-label={`Remove stop ${idx + 1}`}
                        className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-ink-muted hover:text-persimmon hover:bg-persimmon-soft transition-colors shrink-0"
                      >
                        <CloseIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  {computedLegs.length === 2 && totalSelectedDays >= 2 && (
                    <LiquidSplitSlider
                      leftLabel={computedLegs[0].destination.trim() || 'Stop 1'}
                      rightLabel={computedLegs[1].destination.trim() || 'Stop 2'}
                      leftDays={computedLegs[0].days}
                      rightDays={computedLegs[1].days}
                      totalDays={totalSelectedDays}
                      onChangeLeftDays={handleTwoCitySliderChange}
                    />
                  )}

                  {computedLegs.length >= 3 && totalSelectedDays >= computedLegs.length && (
                    <div className="flex items-center justify-between px-1 pt-0.5">
                      <span className="font-mono text-[11px] text-ink-muted">
                        Locked to {totalSelectedDays} days total
                      </span>
                      <button
                        type="button"
                        onClick={handleEvenSplit}
                        className="min-h-[44px] px-3 font-mono text-[11px] font-semibold text-persimmon hover:text-ink-900 transition-colors"
                      >
                        Even split
                      </button>
                    </div>
                  )}

                  {totalSelectedDays < 2 && (
                    <p className="text-xs text-ink-muted px-1">
                      Pick dates below — days auto-split with a visual balance bar.
                    </p>
                  )}
                </div>
              )}

              {errors.destination && (
                <p className="text-persimmon text-xs font-medium pl-1">{errors.destination}</p>
              )}
            </div>

            {/* Imported Booking Confirmation Strip */}
            {importedBadges.length > 0 && (
              <div className="bg-acid-mint/60 border border-matcha-deep/25 rounded-2xl px-4 py-2.5 animate-fade-in">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-matcha-deep">
                    Pre-filled from booking
                  </span>
                  <button
                    type="button"
                    onClick={() => setImportedBadges([])}
                    aria-label="Dismiss import notice"
                    className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-matcha-deep hover:bg-white/60"
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {importedBadges.map((item, idx) => (
                    <span
                      key={idx}
                      className="text-xs font-medium text-ink-900 bg-white border border-leaf-rule px-2.5 py-0.5 rounded-full"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* When */}
            <div className="space-y-1">
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                When
              </label>
              <DateRangePicker
                startDate={formData.startDate}
                endDate={formData.endDate}
                onChange={handleDateRangeChange}
                error={errors.dates}
              />
            </div>

            {/* Rhythm & Budget (Spring-Gliding Leica Dials) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                  Rhythm
                </label>
                <div
                  role="radiogroup"
                  aria-label="Travel pace"
                  className="grid grid-cols-3 gap-1 p-1 rounded-full bg-matcha-inset border border-leaf-rule"
                >
                  {TRIP_PACES.map((pace) => {
                    const active = selectedPace === pace;
                    return (
                      <button
                        key={pace}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handleChange('pace', pace)}
                        className={`relative min-h-[44px] px-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                          active ? 'text-white' : 'text-ink-700 hover:text-ink-900'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="planner-pace-dial"
                            transition={prefersReduced ? { duration: 0.1 } : SPRING_SNAPPY}
                            className="absolute inset-0 rounded-full bg-matcha-deep shadow-sm"
                          />
                        )}
                        <span className="relative z-10">{pace}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                  Budget
                </label>
                <div
                  role="radiogroup"
                  aria-label="Travel budget"
                  className="grid grid-cols-3 gap-1 p-1 rounded-full bg-matcha-inset border border-leaf-rule"
                >
                  {TRIP_BUDGETS.map((budget) => {
                    const active = selectedBudget === budget;
                    return (
                      <button
                        key={budget}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={budget}
                        aria-label={budget}
                        onClick={() => handleChange('budget', budget)}
                        className={`relative min-h-[44px] px-2 rounded-full font-mono text-sm font-semibold transition-colors whitespace-nowrap ${
                          active ? 'text-acid-mint' : 'text-ink-700 hover:text-ink-900'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="planner-budget-dial"
                            transition={prefersReduced ? { duration: 0.1 } : SPRING_SNAPPY}
                            className="absolute inset-0 rounded-full bg-ink-900 shadow-sm"
                          />
                        )}
                        <span className="relative z-10">{BUDGET_SYMBOLS[budget]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Travelers + Ages */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                  Travelers
                </label>
                <div className="flex items-center gap-1.5 bg-matcha-inset rounded-full p-0.5 border border-leaf-rule">
                  <button
                    type="button"
                    onClick={() => handleTravelerCount(-1)}
                    aria-label="Decrease travelers"
                    className="min-w-[44px] min-h-[44px] rounded-full bg-paper-card text-ink-900 flex items-center justify-center hover:bg-matcha-deep hover:text-white transition-colors font-semibold text-base"
                  >
                    −
                  </button>
                  <span className="w-7 text-center font-mono font-semibold text-ink-900 text-sm">
                    {formData.travelers.count}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTravelerCount(1)}
                    aria-label="Increase travelers"
                    className="min-w-[44px] min-h-[44px] rounded-full bg-paper-card text-ink-900 flex items-center justify-center hover:bg-matcha-deep hover:text-white transition-colors font-semibold text-base"
                  >
                    +
                  </button>
                </div>
              </div>

              {formData.travelers.count > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    Ages
                  </span>
                  {Array.from({ length: formData.travelers.count }).map((_, idx) => (
                    <div key={idx} className="relative">
                      <select
                        value={currentAgesArray[idx] || '25'}
                        onChange={(e) => handleAgeChange(idx, e.target.value)}
                        aria-label={`Traveler ${idx + 1} age`}
                        className="appearance-none min-h-[44px] bg-cream-canvas border border-leaf-rule text-ink-900 font-mono text-sm font-semibold py-2 pl-3 pr-7 rounded-xl focus:outline-none focus:border-matcha-deep focus:bg-white cursor-pointer transition-colors"
                      >
                        {ageOptions.map((age) => (
                          <option key={age} value={age}>
                            {age}
                          </option>
                        ))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-ink-muted">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Travel Notes */}
            <div className="space-y-1">
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                Travel Notes
              </label>
              <textarea
                value={formData.preferences}
                onChange={(e) => handleChange('preferences', e.target.value)}
                placeholder="Neighborhood vibes, dietary notes, rail vs. flights, or places you can't miss..."
                rows={1}
                className="w-full bg-cream-canvas/60 border border-leaf-rule focus:border-matcha-deep focus:bg-white rounded-2xl px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-muted resize-none outline-none transition-colors"
              />
            </div>
          </div>

          {/* 4. Authentic Perforated Tear-Off Line (Separating Main Ticket from Barcode & Boarding Stub) */}
          <div className="relative flex items-center bg-paper-card" aria-hidden="true">
            <span className="w-4 h-7 -ml-2 rounded-r-full bg-cream-canvas border-r border-y border-leaf-rule shrink-0" />
            <div className="flex-1 border-t-2 border-dashed border-leaf-rule mx-2" />
            <span className="w-4 h-7 -mr-2 rounded-l-full bg-cream-canvas border-l border-y border-leaf-rule shrink-0" />
          </div>

          {/* 5. Detachable Boarding Stub: Vector Barcode + Persimmon CTA */}
          <div className="px-5 sm:px-7 py-4 bg-cream-canvas/35 flex flex-col sm:flex-row items-center justify-between gap-4">
            {/* Authentic Vector Barcode & Gate Stamp */}
            <div className="hidden sm:flex items-center gap-3 shrink-0" aria-hidden="true">
              <svg className="h-10 w-24 text-ink-900/85" viewBox="0 0 96 40" fill="currentColor">
                <rect x="0" y="0" width="3" height="40" />
                <rect x="5" y="0" width="1.5" height="40" />
                <rect x="9" y="0" width="4" height="40" />
                <rect x="16" y="0" width="2" height="40" />
                <rect x="20" y="0" width="1.5" height="40" />
                <rect x="24" y="0" width="3.5" height="40" />
                <rect x="30" y="0" width="1.5" height="40" />
                <rect x="34" y="0" width="2" height="40" />
                <rect x="39" y="0" width="4.5" height="40" />
                <rect x="46" y="0" width="1.5" height="40" />
                <rect x="50" y="0" width="3" height="40" />
                <rect x="55" y="0" width="2" height="40" />
                <rect x="60" y="0" width="1.5" height="40" />
                <rect x="64" y="0" width="4" height="40" />
                <rect x="71" y="0" width="2" height="40" />
                <rect x="76" y="0" width="1.5" height="40" />
                <rect x="80" y="0" width="3.5" height="40" />
                <rect x="86" y="0" width="1.5" height="40" />
                <rect x="90" y="0" width="4" height="40" />
              </svg>
              <div className="font-mono text-[10px] leading-snug text-ink-muted">
                <p className="text-ink-900 font-semibold">GATE TG-01</p>
                <p>SEQ 001 · AI</p>
              </div>
            </div>

            <MagneticCTA
              variant="persimmon"
              size="lg"
              onClick={validateAndSubmit}
              disabled={isLoading}
              dataTestId="generate-trip-btn"
              className="w-full sm:flex-1"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2.5">
                  <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Composing Itinerary...
                </span>
              ) : (
                <>
                  <span>Generate Itinerary</span>
                  <ArrowRightIcon className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </MagneticCTA>
          </div>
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