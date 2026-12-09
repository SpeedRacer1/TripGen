import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { MultiCitySplitBar } from './ds/LiquidSplitSlider';
import { PassportStampGrid } from './ds/PassportStamps';
import {
  ArrowRightIcon,
  CloseIcon,
  PinIcon,
  UploadIcon,
} from './ds/EditorialIcons';
import { toIata } from '../utils/iata';
import {
  getCityIllustrationUrl,
  ROUTE_SEGMENT_PALETTE,
} from '../utils/cityIllustrations';

interface TripFormProps {
  formData: TripFormData;
  setFormData: React.Dispatch<React.SetStateAction<TripFormData>>;
  onSubmit: () => void;
  isLoading: boolean;
  userSettings: UserSettings;
  onPreviewSample?: () => void;
}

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
  onPreviewSample,
}) => {
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [showImportModal, setShowImportModal] = useState(false);
  const [importedBadges, setImportedBadges] = useState<string[]>([]);
  const [hasTrackedFormStart, setHasTrackedFormStart] = useState(false);
  const boardingPassRef = useRef<HTMLDivElement>(null);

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

  // Unified locked-total multi-city seam drag handler (works for 2, 3, 4+ cities)
  const handleMultiCitySplitChange = (handleIdx: number, nextLeftDays: number) => {
    if (!formData.legs || formData.legs.length < 2 || totalSelectedDays < formData.legs.length) {
      return;
    }
    if (handleIdx < 0 || handleIdx >= formData.legs.length - 1) return;
    const next = formData.legs.map((l) => ({ ...l }));
    const pairSum = Math.max(1, next[handleIdx].days) + Math.max(1, next[handleIdx + 1].days);
    const clampedLeft = Math.max(1, Math.min(pairSum - 1, nextLeftDays));
    if (clampedLeft === next[handleIdx].days) return;
    next[handleIdx].days = clampedLeft;
    next[handleIdx + 1].days = pairSum - clampedLeft;
    syncMultiCityState(next, formData.startDate, true);
  };

  // Drag-and-drop reorder handler for city cards
  const handleReorderLegs = (fromIdx: number, toIdx: number) => {
    if (!formData.legs || fromIdx === toIdx) return;
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= formData.legs.length || toIdx >= formData.legs.length) {
      return;
    }
    const next = [...formData.legs];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    syncMultiCityState(next, formData.startDate, true);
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

  const handleExampleClick = (example: string, dayCount?: number) => {
    clearError('destination');
    clearError('dates');
    const parts = example
      .split(/\s*&\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    const hasExistingDates = Boolean(formData.startDate && formData.endDate && totalSelectedDays > 0);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const targetDays = hasExistingDates ? totalSelectedDays : Math.max(1, dayCount || 6);
    const effectiveStart = hasExistingDates ? formData.startDate : addDaysIso(todayIso, 14);
    const effectiveEnd = hasExistingDates
      ? formData.endDate
      : addDaysIso(effectiveStart, targetDays - 1);

    if (parts.length >= 2) {
      const even = splitEvenly(
        parts.map((city) => ({ destination: city, days: 1 })),
        targetDays
      );
      const withDates = computeLegsWithDates(even, effectiveStart);
      const joinedDestination = withDates
        .map((l) => l.destination.trim())
        .filter(Boolean)
        .join(' & ');
      setFormData((prev) => ({
        ...prev,
        destination: joinedDestination,
        startDate: effectiveStart,
        endDate: withDates[withDates.length - 1]?.endDate || effectiveEnd,
        legs: withDates,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        destination: example,
        startDate: effectiveStart,
        endDate: effectiveEnd,
        legs: undefined,
      }));
    }

    trackEvent('sample_route_selected', { source: 'passport_stamp' });

    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      boardingPassRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  const DAY_TIME_WINDOWS: Array<'Morning' | 'Afternoon' | 'Evening'> = ['Morning', 'Afternoon', 'Evening'];

  const AGE_GROUP_META: Array<{
    key: 'adults' | 'seniors' | 'teens' | 'kids' | 'toddlers';
    label: string;
    hint: string;
  }> = [
    { key: 'adults', label: 'Adults', hint: '18–64' },
    { key: 'seniors', label: 'Seniors', hint: '65+' },
    { key: 'teens', label: 'Teens', hint: '13–17' },
    { key: 'kids', label: 'Kids', hint: '4–12' },
    { key: 'toddlers', label: 'Toddlers', hint: '0–3' },
  ];

  const deriveAgeGroups = () => {
    if (formData.travelers.ageGroups) return formData.travelers.ageGroups;
    const parsed = formData.travelers.ages
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n) && n > 0);
    if (parsed.length === 0) {
      return { adults: Math.max(1, formData.travelers.count || 1), seniors: 0, teens: 0, kids: 0, toddlers: 0 };
    }
    const groups = { adults: 0, seniors: 0, teens: 0, kids: 0, toddlers: 0 };
    for (const age of parsed) {
      if (age >= 65) groups.seniors += 1;
      else if (age >= 18) groups.adults += 1;
      else if (age >= 13) groups.teens += 1;
      else if (age >= 4) groups.kids += 1;
      else groups.toddlers += 1;
    }
    return groups;
  };

  const ageGroups = deriveAgeGroups();

  const formatAgeGroupsSummary = (g: typeof ageGroups): string => {
    const parts: string[] = [];
    if (g.adults > 0) parts.push(`${g.adults} Adult${g.adults > 1 ? 's' : ''} (18–64)`);
    if (g.seniors > 0) parts.push(`${g.seniors} Senior${g.seniors > 1 ? 's' : ''} (65+)`);
    if (g.teens > 0) parts.push(`${g.teens} Teen${g.teens > 1 ? 's' : ''} (13–17)`);
    if (g.kids > 0) parts.push(`${g.kids} Kid${g.kids > 1 ? 's' : ''} (4–12)`);
    if (g.toddlers > 0) parts.push(`${g.toddlers} Toddler${g.toddlers > 1 ? 's' : ''} (0–3)`);
    return parts.join(', ') || '1 Adult (18–64)';
  };

  const handleAgeGroupDelta = (
    key: 'adults' | 'seniors' | 'teens' | 'kids' | 'toddlers',
    delta: number
  ) => {
    const current = deriveAgeGroups();
    const total = current.adults + current.seniors + current.teens + current.kids + current.toddlers;
    if (delta > 0 && total >= 20) return;
    if (delta < 0 && (current[key] <= 0 || total <= 1)) return;

    const next = { ...current, [key]: Math.max(0, current[key] + delta) };
    const nextTotal = next.adults + next.seniors + next.teens + next.kids + next.toddlers;
    const summary = formatAgeGroupsSummary(next);
    const hasKids = next.kids > 0 || next.toddlers > 0 || next.teens > 0;
    const nextMode =
      nextTotal === 1
        ? AdventureMode.SOLO
        : hasKids
        ? AdventureMode.FAMILY
        : AdventureMode.MIXED;

    setFormData((prev) => ({
      ...prev,
      travelers: { count: nextTotal, ages: summary, ageGroups: next },
      mode: nextMode,
    }));
  };

  const prefersReduced = useReducedMotion();
  const [showNotes, setShowNotes] = useState<boolean>(() => Boolean(formData.preferences?.trim()));
  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [showFlightTiming, setShowFlightTiming] = useState<boolean>(false);
  const [showTravelersPopover, setShowTravelersPopover] = useState<boolean>(false);
  const [dragLegIdx, setDragLegIdx] = useState<number | null>(null);
  const [dragOverLegIdx, setDragOverLegIdx] = useState<number | null>(null);
  const [trashActive, setTrashActive] = useState<boolean>(false);
  const [failedVisualUrls, setFailedVisualUrls] = useState<Record<string, boolean>>({});
  const legInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const prevLegCountRef = useRef<number>(computedLegs.length);

  // Auto-focus newly added empty city stop when user clicks "+ Add city"
  useEffect(() => {
    if (computedLegs.length > prevLegCountRef.current) {
      const lastIdx = computedLegs.length - 1;
      if (!computedLegs[lastIdx]?.destination.trim()) {
        legInputRefs.current[lastIdx]?.focus();
      }
    }
    prevLegCountRef.current = computedLegs.length;
  }, [computedLegs.length]);

  const getCityVisualUrl = (cityName: string): string | null => {
    const candidate = getCityIllustrationUrl(cityName);
    if (!candidate || failedVisualUrls[candidate]) return null;
    return candidate;
  };

  const toggleStripPopover = (which: 'dates' | 'travelers' | 'timing') => {
    setShowDatePicker((prev) => (which === 'dates' ? !prev : false));
    setShowTravelersPopover((prev) => (which === 'travelers' ? !prev : false));
    setShowFlightTiming((prev) => (which === 'timing' ? !prev : false));
  };

  const stripDateLabel = useMemo(() => {
    if (!formData.startDate) return '';
    if (!formData.endDate || formData.endDate === formData.startDate) {
      return `${formatShortDate(formData.startDate)} – Return`;
    }
    return `${formatShortDate(formData.startDate)} – ${formatShortDate(formData.endDate)}`;
  }, [formData.startDate, formData.endDate]);

  const TIME_SHORT_MAP: Record<'Morning' | 'Afternoon' | 'Evening', string> = {
    Morning: 'AM',
    Afternoon: 'Mid',
    Evening: 'PM',
  };
  const flightTimingShort = `${TIME_SHORT_MAP[formData.arrivalTime || 'Morning']} → ${TIME_SHORT_MAP[formData.departureTime || 'Evening']}`;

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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_1fr] gap-6 lg:gap-x-11 lg:gap-y-6 items-start animate-fade-in-up">
      {/* 1. Editorial Masthead (Top on mobile & top-left on desktop) */}
      <div className="order-1 lg:order-none lg:col-span-5 lg:col-start-1 lg:row-start-1 space-y-2.5">
        <h1
          data-testid="trip-form-heading"
          className="font-sans font-semibold text-4xl sm:text-[44px] lg:text-[48px] leading-[1.04] tracking-[-0.035em] text-ink-900"
        >
          Plan Your Trip
        </h1>

        <p className="font-sans text-[15px] sm:text-base text-ink-700 leading-relaxed max-w-md">
          Multi-city routes, verified places, and daily walking cadence —{' '}
          <span className="text-matcha-deep font-medium">
            composed around how you travel.
          </span>
        </p>

        <div className="pt-1 flex flex-wrap items-center gap-2.5">
          <div className="relative group inline-flex">
            <a
              href={`https://wa.me/${(((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WHATSAPP_NUMBER) || '15108795603').replace(/[^0-9]/g, '')}?text=${encodeURIComponent('Hi TripGen! Help me plan a trip: ')}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Text your destination & dates — or forward a flight or hotel PDF — to plan a trip on WhatsApp"
              onClick={() => trackEvent('whatsapp_planner_cta_clicked', { location: 'hero_pill' })}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full bg-acid-mint/90 hover:bg-matcha-deep border border-matcha-deep/20 text-xs font-mono uppercase tracking-[0.12em] font-semibold text-matcha-deep hover:text-white transition-colors shadow-xs"
            >
              <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.78 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.14.11-1.84-.11-.42-.13-.97-.32-1.67-.62-2.94-1.27-4.86-4.24-5.01-4.44-.15-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.17 1.03-2.46.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.29.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.64-.07.17-.2.74-.86.93-1.15.2-.29.39-.24.66-.15.27.1 1.72.81 2.01.96.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
              </svg>
              <span>Plan via WhatsApp</span>
            </a>
            <div
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-2 w-64 rounded-2xl bg-ink-900 text-white text-xs leading-relaxed px-3.5 py-2.5 shadow-lg z-30"
            >
              Text your destination &amp; dates — or forward a flight/hotel PDF — to build a trip on WhatsApp.
            </div>
          </div>
        </div>
      </div>

      {/* 2. Passport Stamp Sample Routes (Below Boarding Pass on mobile; below Masthead on desktop) */}
      <div className="order-3 lg:order-none lg:col-span-5 lg:col-start-1 lg:row-start-2">
        <PassportStampGrid
          selectedDestination={formData.destination}
          onSelect={handleExampleClick}
        />
      </div>

      {/* 3. Streamlined Luxury Boarding Pass (Immediately after headline on mobile; right column on desktop) */}
      <div
        ref={boardingPassRef}
        className="order-2 lg:order-none lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:row-span-2 scroll-mt-24"
      >
        <div className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_28px_60px_-30px_rgba(16,26,18,0.22)] overflow-hidden">
          {/* 1. Deep Matcha Airline Band */}
          <div className="bg-matcha-deep text-white px-5 sm:px-7 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <svg className="w-4 h-4 text-acid-mint shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
              </svg>
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] font-semibold text-white truncate">
                BOARDING PASS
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

          {/* 2. Clean Sculptural Live IATA Route Display */}
          <div className="px-5 sm:px-7 py-5 bg-cream-canvas/45 border-b border-leaf-rule">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-ink-900 leading-none">
                  {routeOrigin.code}
                </p>
                <p className="text-xs text-ink-muted mt-1 truncate max-w-[110px] sm:max-w-[150px]">
                  {routeOrigin.name}
                </p>
              </div>

              <div className="flex-1 flex items-center gap-2 px-1 sm:px-3 min-w-[80px]" aria-hidden="true">
                <span className="w-2 h-2 rounded-full border-2 border-matcha-deep bg-paper-card shrink-0" />
                <span className="flex-1 border-t border-dashed border-leaf-rule" />
                <span className="text-persimmon shrink-0">
                  <svg className="w-4 h-4 rotate-90" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
                  </svg>
                </span>
                <span className="flex-1 border-t border-dashed border-leaf-rule" />
                <span className="w-2 h-2 rounded-full bg-persimmon shrink-0" />
              </div>

              <div className="text-right min-w-0">
                <p className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-matcha-deep leading-none">
                  {routeDest.code}
                </p>
                <p className="text-xs text-ink-muted mt-1 truncate max-w-[120px] sm:max-w-[170px]">
                  {routeDest.name}
                </p>
              </div>
            </div>
          </div>

          {/* 3. B3 Illustrated Editorial Composer Fields */}
          <div className="px-5 sm:px-7 py-5 space-y-4">
            {/* Destination / Multi-City Illustrated Route */}
            <div className="space-y-1.5">
              <div
                className={`rounded-2xl p-3.5 space-y-3 transition-colors ${
                  errors.destination
                    ? 'bg-persimmon-soft/45 ring-1 ring-persimmon'
                    : 'bg-cream-canvas'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold truncate">
                      {isMultiCity ? `Route · ${computedLegs.length} stops` : 'Destination'}
                    </span>
                    {isMultiCity && (
                      <span className="text-[11px] text-ink-muted hidden sm:inline truncate">
                        · drag cards to reorder, handles to split
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCityLeg}
                    disabled={isMultiCity && computedLegs.length >= 6}
                    className="min-h-[44px] px-3.5 rounded-full text-xs font-semibold text-matcha-deep bg-acid-mint/85 hover:bg-acid-mint transition-colors inline-flex items-center gap-1 shrink-0 disabled:opacity-40"
                  >
                    <span aria-hidden="true">+</span>
                    <span>Add city</span>
                  </button>
                </div>

                {!isMultiCity ? (
                  (() => {
                    const singleVisual = getCityVisualUrl(formData.destination);
                    const hasVisual = Boolean(singleVisual);
                    return (
                      /* Single persistent container & input — never unmounts while typing */
                      <div
                        className={`group relative rounded-2xl overflow-hidden transition-all duration-300 ${
                          hasVisual
                            ? 'h-28 shadow-sm'
                            : 'min-h-[52px] border border-leaf-rule bg-paper-card focus-within:border-matcha-deep'
                        }`}
                      >
                        {singleVisual && (
                          <>
                            <img
                              src={singleVisual}
                              alt={formData.destination}
                              onError={() =>
                                setFailedVisualUrls((prev) => ({ ...prev, [singleVisual]: true }))
                              }
                              className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none animate-fade-in"
                            />
                            <div
                              aria-hidden="true"
                              className="absolute inset-0 pointer-events-none"
                              style={{
                                background:
                                  'linear-gradient(180deg, rgba(16,26,18,0.06) 0%, rgba(16,26,18,0.18) 45%, rgba(16,26,18,0.78) 100%)',
                              }}
                            />
                          </>
                        )}

                        {formData.destination && (
                          <button
                            type="button"
                            onClick={() => handleChange('destination', '')}
                            aria-label="Clear destination"
                            className={`absolute top-1 right-1 z-20 min-w-[44px] min-h-[44px] flex items-center justify-center transition-opacity ${
                              hasVisual
                                ? 'sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                                : 'text-ink-muted hover:text-ink-900'
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                                hasVisual
                                  ? 'bg-ink-900/55 backdrop-blur-sm text-white hover:bg-persimmon'
                                  : 'hover:bg-matcha-inset text-ink-muted hover:text-ink-900'
                              }`}
                            >
                              <CloseIcon className="w-3 h-3" />
                            </span>
                          </button>
                        )}

                        <div
                          className={`relative z-10 h-full flex gap-2 ${
                            hasVisual
                              ? 'items-end justify-between p-3 pr-11'
                              : 'items-center px-3.5 py-1.5 pr-11'
                          }`}
                        >
                          {!hasVisual && (
                            <div
                              className={`pointer-events-none shrink-0 ${
                                errors.destination ? 'text-persimmon' : 'text-matcha-deep'
                              }`}
                            >
                              <PinIcon className="w-4 h-4" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <input
                              type="text"
                              value={formData.destination}
                              onChange={(e) => handleChange('destination', e.target.value)}
                              placeholder="Where to? e.g. Lisbon, Chennai, Vegas..."
                              aria-label="Destination"
                              className={`w-full bg-transparent font-sans outline-none truncate ${
                                hasVisual
                                  ? 'text-white font-semibold text-lg leading-tight placeholder:text-white/75 drop-shadow-sm'
                                  : 'min-h-[40px] font-medium text-base text-ink-900 placeholder:font-normal placeholder:text-sm placeholder:text-ink-muted'
                              }`}
                            />
                            {hasVisual && stripDateLabel && (
                              <span className="block font-mono text-[11px] text-white/85 mt-0.5">
                                {stripDateLabel}
                              </span>
                            )}
                          </div>

                          {hasVisual && totalSelectedDays > 0 && (
                            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-full bg-paper-card/90 backdrop-blur-sm text-matcha-deep shrink-0">
                              {totalSelectedDays} {totalSelectedDays === 1 ? 'day' : 'days'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  /* Multi-city cards (curated/CDN gouache illustration or Editorial Luggage-Tag fallback) */
                  <>
                    <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2.5">
                      {computedLegs.map((leg, idx) => {
                        const tone = ROUTE_SEGMENT_PALETTE[idx % ROUTE_SEGMENT_PALETTE.length];
                        const legVisual = getCityVisualUrl(leg.destination);
                        const hasVisual = Boolean(legVisual);
                        const legCode = leg.destination.trim()
                          ? toIata(leg.destination, '')
                          : '';
                        const isDragging = dragLegIdx === idx;
                        const isDragOver = dragOverLegIdx === idx && dragLegIdx !== idx;
                        const dateStr =
                          leg.startDate && leg.endDate
                            ? leg.startDate === leg.endDate
                              ? formatShortDate(leg.startDate)
                              : `${formatShortDate(leg.startDate)} – ${formatShortDate(leg.endDate)}`
                            : '';

                        return (
                          <div
                            key={idx}
                            draggable
                            onDragStart={(e) => {
                              setDragLegIdx(idx);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', String(idx));
                            }}
                            onDragEnd={() => {
                              setDragLegIdx(null);
                              setDragOverLegIdx(null);
                              setTrashActive(false);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragLegIdx !== null && dragLegIdx !== idx) {
                                setDragOverLegIdx(idx);
                              }
                            }}
                            onDragLeave={() => {
                              if (dragOverLegIdx === idx) setDragOverLegIdx(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (dragLegIdx !== null && dragLegIdx !== idx) {
                                handleReorderLegs(dragLegIdx, idx);
                              }
                              setDragLegIdx(null);
                              setDragOverLegIdx(null);
                              setTrashActive(false);
                            }}
                            style={
                              hasVisual
                                ? undefined
                                : {
                                    background: tone.cardGrad,
                                    borderColor: tone.cardBorder,
                                  }
                            }
                            className={`group relative flex-1 min-w-[128px] h-24 rounded-2xl overflow-hidden cursor-grab active:cursor-grabbing transition-all ${
                              hasVisual
                                ? 'shadow-sm'
                                : 'border focus-within:ring-2 focus-within:ring-matcha-deep/35'
                            } ${isDragging ? 'opacity-45 scale-[0.97]' : ''} ${
                              isDragOver
                                ? 'ring-2 ring-matcha-deep ring-offset-2 -translate-y-0.5'
                                : ''
                            }`}
                          >
                            {legVisual ? (
                              <>
                                <img
                                  src={legVisual}
                                  alt={leg.destination || `Stop ${idx + 1}`}
                                  onError={() =>
                                    setFailedVisualUrls((prev) => ({ ...prev, [legVisual]: true }))
                                  }
                                  className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none animate-fade-in"
                                />
                                <div
                                  aria-hidden="true"
                                  className="absolute inset-0 pointer-events-none"
                                  style={{
                                    background:
                                      'linear-gradient(180deg, rgba(16,26,18,0.04) 0%, rgba(16,26,18,0.16) 48%, rgba(16,26,18,0.78) 100%)',
                                  }}
                                />
                              </>
                            ) : (
                              /* Warm Editorial Luggage-Tag Texture + IATA Watermark */
                              <>
                                <svg
                                  aria-hidden="true"
                                  viewBox="0 0 240 120"
                                  fill="none"
                                  preserveAspectRatio="xMidYMid slice"
                                  className="absolute inset-0 w-full h-full pointer-events-none select-none opacity-[0.16]"
                                >
                                  <path
                                    d="M-20 95 C 35 65, 80 115, 145 78 C 195 50, 225 75, 260 45"
                                    stroke={tone.cardStroke}
                                    strokeWidth="1.2"
                                  />
                                  <path
                                    d="M-15 72 C 45 40, 95 92, 160 55 C 205 30, 235 55, 265 25"
                                    stroke={tone.cardStroke}
                                    strokeWidth="1.2"
                                  />
                                  <path
                                    d="M-10 48 C 55 18, 108 68, 175 30 C 215 8, 240 28, 265 8"
                                    stroke={tone.cardStroke}
                                    strokeWidth="1.2"
                                  />
                                  <circle
                                    cx="192"
                                    cy="36"
                                    r="24"
                                    stroke={tone.cardStroke}
                                    strokeWidth="1"
                                    strokeDasharray="3 3"
                                  />
                                </svg>
                                {legCode ? (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none select-none absolute top-2 right-3 font-mono text-2xl font-bold tracking-tight"
                                    style={{ color: tone.cardStroke, opacity: 0.16 }}
                                  >
                                    {legCode}
                                  </span>
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none select-none absolute top-2.5 right-3 font-mono text-[11px] font-semibold uppercase tracking-[0.14em]"
                                    style={{ color: tone.cardStroke, opacity: 0.38 }}
                                  >
                                    STOP {idx + 1}
                                  </span>
                                )}
                              </>
                            )}

                            {/* Day pill with tiny segment color dot */}
                            {totalSelectedDays >= 2 && (
                              <span
                                className={`absolute top-2 left-2 z-10 font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                  hasVisual
                                    ? 'bg-paper-card/90 backdrop-blur-sm text-ink-900 shadow-sm'
                                    : 'bg-paper-card/80 backdrop-blur-sm text-ink-900'
                                }`}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: tone.bg }}
                                />
                                <span>{leg.days}d</span>
                              </span>
                            )}

                            {/* Hover-only subtle floating remove control (44px touch target) */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveLeg(idx);
                              }}
                              aria-label={`Remove stop ${idx + 1}${leg.destination ? ` (${leg.destination})` : ''}`}
                              className="absolute top-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-start justify-end p-2 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                            >
                              <span
                                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center transition-colors ${
                                  hasVisual
                                    ? 'bg-ink-900/55 backdrop-blur-sm text-white hover:bg-persimmon'
                                    : 'bg-ink-900/75 text-white hover:bg-persimmon'
                                }`}
                              >
                                −
                              </span>
                            </button>

                            {/* Bottom editable city name + dates */}
                            <div className="absolute inset-x-0 bottom-0 p-2.5 z-10">
                              <input
                                ref={(el) => {
                                  legInputRefs.current[idx] = el;
                                }}
                                type="text"
                                value={leg.destination}
                                onChange={(e) => handleUpdateLegCity(idx, e.target.value)}
                                placeholder={idx === 0 ? 'First city' : 'Next city...'}
                                aria-label={`Stop ${idx + 1} city`}
                                className={`w-full bg-transparent font-sans font-semibold text-sm leading-tight outline-none capitalize truncate ${
                                  hasVisual
                                    ? 'text-white placeholder:text-white/75 drop-shadow-sm'
                                    : 'text-ink-900 placeholder:normal-case placeholder:font-normal placeholder:text-ink-muted'
                                }`}
                              />
                              {dateStr && (
                                <span
                                  className={`block font-mono text-[10px] mt-0.5 truncate ${
                                    hasVisual ? 'text-white/85' : 'text-ink-muted'
                                  }`}
                                >
                                  {dateStr}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Drag-to-Remove Drop Zone (visible only while dragging a city card) */}
                    {dragLegIdx !== null && (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setTrashActive(true);
                        }}
                        onDragLeave={() => setTrashActive(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          const toRemove = dragLegIdx;
                          setDragLegIdx(null);
                          setDragOverLegIdx(null);
                          setTrashActive(false);
                          if (toRemove !== null) handleRemoveLeg(toRemove);
                        }}
                        className={`rounded-xl border-2 border-dashed px-3 py-2 text-center text-xs font-semibold transition-colors ${
                          trashActive
                            ? 'border-persimmon bg-persimmon-soft text-persimmon'
                            : 'border-persimmon/50 bg-persimmon-soft/55 text-persimmon'
                        }`}
                      >
                        Drop city here to remove
                      </div>
                    )}

                    {/* Unified Multi-Handle Timeline Bar (2, 3, 4+ stops) */}
                    {totalSelectedDays >= computedLegs.length ? (
                      <MultiCitySplitBar
                        segments={computedLegs.map((leg, idx) => ({
                          label: leg.destination.trim() || `Stop ${idx + 1}`,
                          days: leg.days,
                          color: ROUTE_SEGMENT_PALETTE[idx % ROUTE_SEGMENT_PALETTE.length].bg,
                        }))}
                        totalDays={totalSelectedDays}
                        onChangeSplit={handleMultiCitySplitChange}
                      />
                    ) : (
                      <p className="text-xs text-ink-muted px-0.5">
                        Pick dates below to split days across stops.
                      </p>
                    )}
                  </>
                )}
              </div>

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
                    className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-matcha-deep hover:bg-white/60"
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

            {/* Unified Boarding Strip: Dates | Travelers | Flight Timing */}
            <div className="space-y-2.5">
              <div
                className={`rounded-2xl sm:rounded-full border bg-paper-card flex flex-wrap sm:flex-nowrap items-center divide-y sm:divide-y-0 sm:divide-x divide-leaf-rule shadow-sm overflow-hidden transition-colors ${
                  errors.dates ? 'border-persimmon' : 'border-leaf-rule'
                }`}
              >
                {/* Segment 1: Dates */}
                <button
                  type="button"
                  onClick={() => toggleStripPopover('dates')}
                  aria-expanded={showDatePicker}
                  aria-label="Select travel dates"
                  className={`flex-1 min-w-[160px] min-h-[46px] px-4 flex items-center justify-between gap-2 text-left transition-colors ${
                    showDatePicker ? 'bg-matcha-inset/60' : 'hover:bg-cream-canvas'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <svg
                      className={`w-4 h-4 shrink-0 ${
                        showDatePicker ? 'text-persimmon' : 'text-matcha-deep'
                      }`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <path d="M16 2v4M8 2v4M3 10h18" />
                    </svg>
                    <span
                      className={`text-sm truncate ${
                        stripDateLabel ? 'font-semibold text-ink-900' : 'font-normal text-ink-muted'
                      }`}
                    >
                      {stripDateLabel || 'Select dates'}
                    </span>
                  </span>
                  {totalSelectedDays > 0 && (
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-acid-mint text-matcha-deep shrink-0">
                      {totalSelectedDays}d
                    </span>
                  )}
                </button>

                {/* Segment 2: Travelers */}
                <button
                  type="button"
                  onClick={() => toggleStripPopover('travelers')}
                  aria-expanded={showTravelersPopover}
                  aria-label={`Travelers: ${formData.travelers.count}`}
                  className={`min-h-[46px] px-4 flex items-center gap-1.5 text-sm font-semibold text-ink-900 transition-colors shrink-0 ${
                    showTravelersPopover ? 'bg-matcha-inset/60' : 'hover:bg-cream-canvas'
                  }`}
                >
                  <svg
                    className="w-4 h-4 text-matcha-deep shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                  </svg>
                  <span>{formData.travelers.count}</span>
                  <span className="text-[10px] text-ink-muted" aria-hidden="true">
                    {showTravelersPopover ? '▴' : '▾'}
                  </span>
                </button>

                {/* Segment 3: Flight Timing */}
                <button
                  type="button"
                  onClick={() => toggleStripPopover('timing')}
                  aria-expanded={showFlightTiming}
                  aria-label={`Flight timing: Arrive ${formData.arrivalTime || 'Morning'}, Depart ${formData.departureTime || 'Evening'}`}
                  className={`min-h-[46px] px-4 flex items-center gap-1.5 text-xs font-semibold text-ink-700 transition-colors shrink-0 ${
                    showFlightTiming ? 'bg-matcha-inset/60 text-matcha-deep' : 'hover:bg-cream-canvas'
                  }`}
                >
                  <span className="text-matcha-deep" aria-hidden="true">✈</span>
                  <span className="whitespace-nowrap">{flightTimingShort}</span>
                  <span className="text-[10px] text-ink-muted" aria-hidden="true">
                    {showFlightTiming ? '▴' : '▾'}
                  </span>
                </button>
              </div>

              {errors.dates && (
                <p className="text-persimmon text-xs font-medium pl-1">{errors.dates}</p>
              )}

              {/* Popover 1: Date Range Calendar */}
              <DateRangePicker
                startDate={formData.startDate}
                endDate={formData.endDate}
                onChange={handleDateRangeChange}
                error={errors.dates}
                isOpen={showDatePicker}
                onOpenChange={setShowDatePicker}
                hideTrigger
              />

              {/* Popover 2: Travelers Age Groups */}
              {showTravelersPopover && (
                <div className="rounded-2xl bg-paper-card border border-matcha-deep/30 p-4 shadow-[0_14px_30px_-18px_rgba(16,26,18,0.22)] divide-y divide-dashed divide-leaf-rule animate-fade-in">
                  {AGE_GROUP_META.map(({ key, label, hint }) => {
                    const count = ageGroups[key];
                    return (
                      <div key={key} className="py-2.5 first:pt-0 last:pb-2 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-ink-900">{label}</p>
                          <p className="font-mono text-[11px] text-ink-muted">Ages {hint}</p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleAgeGroupDelta(key, -1)}
                            disabled={count === 0 || formData.travelers.count <= 1}
                            aria-label={`Decrease ${label}`}
                            className="min-w-[44px] min-h-[44px] rounded-full bg-matcha-inset border border-leaf-rule text-ink-900 flex items-center justify-center hover:bg-matcha-deep hover:text-white transition-colors font-semibold text-base disabled:opacity-35 disabled:hover:bg-matcha-inset disabled:hover:text-ink-900"
                          >
                            −
                          </button>
                          <span className="font-mono text-sm font-semibold text-ink-900 text-center min-w-[20px]">
                            {count}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAgeGroupDelta(key, 1)}
                            disabled={formData.travelers.count >= 20}
                            aria-label={`Increase ${label}`}
                            className="min-w-[44px] min-h-[44px] rounded-full bg-matcha-inset border border-leaf-rule text-ink-900 flex items-center justify-center hover:bg-matcha-deep hover:text-white transition-colors font-semibold text-base disabled:opacity-35"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div className="pt-3 flex items-center justify-between">
                    <span className="font-mono text-[11px] text-ink-muted">
                      {formData.travelers.count} traveler{formData.travelers.count > 1 ? 's' : ''} total
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTravelersPopover(false)}
                      className="min-h-[44px] px-4 rounded-full bg-matcha-deep text-white text-xs font-semibold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              {/* Popover 3: Flight Timing */}
              {showFlightTiming && (
                <div className="rounded-2xl bg-paper-card border border-matcha-deep/30 p-4 shadow-[0_14px_30px_-18px_rgba(16,26,18,0.22)] space-y-3 animate-fade-in">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-dashed border-leaf-rule">
                    <div>
                      <p className="text-xs font-semibold text-ink-900">Day 1 Arrival</p>
                      <p className="text-[11px] text-ink-muted">Shapes how full Day 1 is</p>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Day 1 arrival time window"
                      className="grid grid-cols-3 gap-0.5 p-[3px] min-h-[46px] rounded-full bg-matcha-inset"
                    >
                      {DAY_TIME_WINDOWS.map((win) => {
                        const active = (formData.arrivalTime || 'Morning') === win;
                        return (
                          <button
                            key={win}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => handleChange('arrivalTime', win)}
                            className={`min-h-[44px] px-3 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                              active ? 'bg-matcha-deep text-white shadow-sm' : 'text-ink-700 hover:text-ink-900'
                            }`}
                          >
                            {win}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-ink-900">Final Day Departure</p>
                      <p className="text-[11px] text-ink-muted">Shapes how full your last day is</p>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Final day departure time window"
                      className="grid grid-cols-3 gap-0.5 p-[3px] min-h-[46px] rounded-full bg-matcha-inset"
                    >
                      {DAY_TIME_WINDOWS.map((win) => {
                        const active = (formData.departureTime || 'Evening') === win;
                        return (
                          <button
                            key={win}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => handleChange('departureTime', win)}
                            className={`min-h-[44px] px-3 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                              active ? 'bg-matcha-deep text-white shadow-sm' : 'text-ink-700 hover:text-ink-900'
                            }`}
                          >
                            {win}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setShowFlightTiming(false)}
                      className="min-h-[44px] px-4 rounded-full bg-matcha-deep text-white text-xs font-semibold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Single Sleek Vibe Row: Pace Dots + Budget (Uniform 46px height) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div
                role="radiogroup"
                aria-label="Travel pace"
                className="flex-1 grid grid-cols-3 gap-0.5 p-[3px] min-h-[46px] rounded-full bg-matcha-inset"
              >
                {TRIP_PACES.map((pace, idx) => {
                  const active = selectedPace === pace;
                  const shortLabel = pace === 'Relaxed' ? 'Slow' : pace;
                  const dotCount = pace === 'Relaxed' ? 1 : pace === 'Balanced' ? 2 : 3;
                  const paceNote =
                    pace === 'Relaxed'
                      ? '3 stops/day · Unhurried highlights + café & rest buffer'
                      : pace === 'Packed'
                      ? '4–5 stops/day · Full 9 AM–9 PM sightseeing, tightly clustered'
                      : '3–4 stops/day · Must-see icons with natural breathing room';
                  const tooltipAlign =
                    idx === 0
                      ? 'left-0'
                      : idx === TRIP_PACES.length - 1
                      ? 'right-0'
                      : 'left-1/2 -translate-x-1/2';
                  return (
                    <button
                      key={pace}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={paceNote}
                      onClick={() => handleChange('pace', pace)}
                      className={`group relative min-h-[44px] px-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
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
                      <span className="relative z-10 flex items-center gap-0.5" aria-hidden="true">
                        {Array.from({ length: dotCount }).map((_, d) => (
                          <span
                            key={d}
                            className={`w-1.5 h-1.5 rounded-full bg-current ${active ? '' : 'opacity-70'}`}
                          />
                        ))}
                      </span>
                      <span className="relative z-10">{shortLabel}</span>
                      <span
                        role="tooltip"
                        className={`pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute ${tooltipAlign} bottom-full mb-2 w-56 rounded-xl bg-ink-900 text-white text-[11px] font-normal leading-snug px-3 py-2 shadow-lg whitespace-normal text-left z-30`}
                      >
                        {paceNote}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                role="radiogroup"
                aria-label="Travel budget"
                className="sm:w-44 grid grid-cols-3 gap-0.5 p-[3px] min-h-[46px] rounded-full bg-matcha-inset shrink-0"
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

            {/* Quiet Travel Notes Toggle */}
            {!showNotes ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowNotes(true)}
                  className="min-h-[44px] px-3 rounded-full font-mono text-[11px] font-semibold text-ink-muted hover:text-matcha-deep hover:bg-acid-mint/40 transition-colors"
                >
                  + Add travel notes
                </button>
              </div>
            ) : (
              <div className="space-y-1 animate-fade-in">
                <div className="flex items-center justify-between">
                  <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                    Travel Notes
                  </label>
                  {!formData.preferences.trim() && (
                    <button
                      type="button"
                      onClick={() => setShowNotes(false)}
                      className="min-h-[44px] px-2 font-mono text-[10px] uppercase text-ink-muted hover:text-ink-900"
                    >
                      Hide
                    </button>
                  )}
                </div>
                <textarea
                  value={formData.preferences}
                  onChange={(e) => handleChange('preferences', e.target.value)}
                  placeholder="Neighborhood vibes, dietary notes, rail vs. flights, or places you can't miss..."
                  rows={2}
                  className="w-full bg-cream-canvas/60 border border-leaf-rule focus:border-matcha-deep focus:bg-white rounded-2xl px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-muted resize-none outline-none transition-colors"
                />
              </div>
            )}
          </div>

          {/* 4. Perforated Tear-Off Line */}
          <div className="relative flex items-center bg-paper-card" aria-hidden="true">
            <span className="w-4 h-7 -ml-2 rounded-r-full bg-cream-canvas border-r border-y border-leaf-rule shrink-0" />
            <div className="flex-1 border-t-2 border-dashed border-leaf-rule mx-2" />
            <span className="w-4 h-7 -mr-2 rounded-l-full bg-cream-canvas border-l border-y border-leaf-rule shrink-0" />
          </div>

          {/* 5. Detachable Boarding Stub: Vector Barcode + Persimmon CTA */}
          <div className="px-5 sm:px-7 py-4 bg-cream-canvas/35 flex flex-col sm:flex-row items-center justify-between gap-4">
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
                <p>SEQ 001</p>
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