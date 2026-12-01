import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  GeneratedResponse,
  TripOption,
  TripFormData,
  TripLeg,
  ActivityDetail,
  ActivityPeriod,
  DaySchedule,
  Accommodation,
} from '../types';
import { swapActivity } from '../services/geminiService';
import L from 'leaflet';
import * as XLSX from 'xlsx';
import { trackEvent } from '../services/analyticsService';
import { TiltPostcard } from './ds/TiltPostcard';
import { ShimmerFolio } from './ds/ShimmerFolio';
import {
  ArrowRightIcon,
  BedIcon,
  BookmarkIcon,
  CameraIcon,
  CheckIcon,
  CopyIcon,
  NoteIcon,
  PinIcon,
  SparkIcon,
  SunIcon,
  TrainIcon,
} from './ds/EditorialIcons';

interface ItineraryDisplayProps {
  data: GeneratedResponse;
  formData: TripFormData;
  onReset: () => void;
  onBack: () => void;
  onRefine: (instructions: string) => void;
  onSave: () => void;
  isSaved: boolean;
  getShareLink: () => Promise<string>;
  isStreaming?: boolean;
  isGeneratingOption2?: boolean;
  onGenerateOption2?: () => void;
  onTogglePin?: (
    optionIndex: number,
    dayIndex: number,
    period: ActivityPeriod,
    activityIndex: number
  ) => void;
  onReplaceActivity?: (
    optionIndex: number,
    dayIndex: number,
    period: ActivityPeriod,
    activityIndex: number,
    replacement: ActivityDetail
  ) => void;
}

const DAY_COLORS = [
  '#166534', // Matcha Deep
  '#FF4B1F', // Persimmon
  '#0F766E', // Botanical Teal
  '#28382B', // Forest Ink
  '#C2410C', // Burnt Terracotta
  '#3F6212', // Moss Olive
  '#9F1239', // Editorial Carmine
  '#1E3A8A', // Slate Indigo
];

function getDayColor(dayIndex: number): string {
  return DAY_COLORS[dayIndex % DAY_COLORS.length];
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function getSafeMapsUrl(act: ActivityDetail, destination: string): string {
  if (isSafeHttpUrl(act.mapsUrl)) {
    return act.mapsUrl!.trim();
  }
  const query = [act.title, act.location, destination]
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function formatRatingCount(count?: number): string {
  if (typeof count !== 'number' || count <= 0) return '';
  if (count >= 1000) return `(${(count / 1000).toFixed(1)}k)`;
  return `(${count})`;
}

function parseIsoDateLocal(dateStr?: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return new Date(year, month - 1, day);
}

function formatShortDate(dateStr?: string): string {
  const parsed = parseIsoDateLocal(dateStr);
  if (parsed) {
    return `${parsed.getMonth() + 1}/${parsed.getDate()}`;
  }
  return dateStr?.trim() || '';
}

function formatReadableDate(dateStr?: string): string {
  const parsed = parseIsoDateLocal(dateStr);
  if (parsed) {
    return parsed.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }
  return dateStr?.trim() || '';
}

function formatDateRange(start?: string, end?: string): string {
  const s = parseIsoDateLocal(start);
  const e = parseIsoDateLocal(end);
  if (s && e) {
    const startFmt = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endFmt = e.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${startFmt} – ${endFmt}`;
  }
  return '';
}

function getDayCityMap(schedule: DaySchedule[], legs?: TripLeg[]): (string | null)[] {
  if (!legs || legs.length < 2) {
    return schedule.map(() => null);
  }
  const expanded: string[] = [];
  legs.forEach((leg) => {
    const count = Math.max(1, Math.round(leg.days || 1));
    for (let i = 0; i < count; i++) {
      expanded.push(leg.destination);
    }
  });
  const fallbackCity = legs[legs.length - 1]?.destination || null;
  return schedule.map((_, idx) => expanded[idx] || fallbackCity);
}

interface FlattenedStop {
  period: ActivityPeriod;
  periodLabel: string;
  activityIndex: number;
  activity: ActivityDetail;
  stopNumber: number;
}

function flattenDayStops(day: DaySchedule): FlattenedStop[] {
  const periods: Array<{ key: ActivityPeriod; label: string; items: ActivityDetail[] }> = [
    { key: 'morning', label: 'Morning', items: day.morning || [] },
    { key: 'afternoon', label: 'Afternoon', items: day.afternoon || [] },
    { key: 'evening', label: 'Evening', items: day.evening || [] },
  ];
  const stops: FlattenedStop[] = [];
  let counter = 1;
  periods.forEach(({ key, label, items }) => {
    items.forEach((activity, activityIndex) => {
      stops.push({
        period: key,
        periodLabel: label,
        activityIndex,
        activity,
        stopNumber: counter++,
      });
    });
  });
  return stops;
}

function summarizeWeatherSnippet(text?: string): string {
  if (!text) return 'Seasonal conditions';
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const firstSentence = cleaned.split(/[.!?]/)[0]?.trim() || cleaned;
  return firstSentence.length > 34 ? `${firstSentence.slice(0, 33).trim()}…` : firstSentence;
}

function summarizeStaysSnippet(accommodations?: Accommodation[]): string {
  if (!accommodations || accommodations.length === 0) return 'Curated options';
  return `${accommodations.length} curated ${accommodations.length === 1 ? 'tier' : 'tiers'}`;
}

// Graceful Place Photo with automatic fallback
const PlacePhoto: React.FC<{
  photoUrl?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  compact?: boolean;
}> = ({ photoUrl, alt, className = '', fallbackClassName = '', compact = false }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (photoUrl && isSafeHttpUrl(photoUrl) && !failed) {
    return (
      <img
        src={photoUrl}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return (
    <div
      className={`bg-gradient-to-br from-matcha-inset via-cream-canvas to-acid-mint/50 flex flex-col items-center justify-center text-matcha-deep/45 select-none ${fallbackClassName}`}
    >
      <CameraIcon className={compact ? 'w-7 h-7' : 'w-11 h-11'} />
    </div>
  );
};

interface SwapTarget {
  dayIndex: number;
  day: DaySchedule;
  period: ActivityPeriod;
  activityIndex: number;
  activity: ActivityDetail;
}

interface HighlightActivity {
  activity: ActivityDetail;
  dayIndex: number;
  dayLabel: string;
  city: string | null;
}

// Editorial Action Button Component
const ActionButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title?: string;
}> = ({ icon, label, onClick, active, disabled, title }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    aria-label={title || label}
    className={`flex flex-col items-center gap-1.5 group min-w-[52px] min-h-[44px] ${
      disabled ? 'opacity-40 cursor-not-allowed' : ''
    }`}
  >
    <div
      className={`w-11 h-11 rounded-full flex items-center justify-center transition-all duration-200 border ${
        active
          ? 'bg-persimmon text-white border-persimmon ring-4 ring-persimmon-soft shadow-sm'
          : disabled
          ? 'bg-cream-canvas text-ink-muted border-leaf-rule'
          : 'bg-cream-canvas text-ink-900 border-leaf-rule shadow-sm group-hover:bg-matcha-deep group-hover:text-white group-hover:border-matcha-deep'
      }`}
    >
      {icon}
    </div>
    <span
      className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors ${
        active ? 'text-persimmon' : disabled ? 'text-ink-muted' : 'text-ink-muted group-hover:text-ink-900'
      }`}
    >
      {label}
    </span>
  </button>
);

export const ItineraryDisplay: React.FC<ItineraryDisplayProps> = ({
  data,
  formData,
  onReset,
  onBack,
  onRefine,
  onSave,
  isSaved,
  getShareLink,
  isStreaming = false,
  isGeneratingOption2 = false,
  onGenerateOption2,
  onTogglePin,
  onReplaceActivity,
}) => {
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [showRefineModal, setShowRefineModal] = useState(false);
  const [refineText, setRefineText] = useState('');

  // Unified Day Selection (0..N-1 = Focused Day, null = All Days overview + full trip map)
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(0);
  const [hoveredStopIndex, setHoveredStopIndex] = useState<number | null>(null);

  // Surgical Swap Modal state
  const [swapTarget, setSwapTarget] = useState<SwapTarget | null>(null);
  const [swapNote, setSwapNote] = useState('');
  const [swapAlternatives, setSwapAlternatives] = useState<ActivityDetail[]>([]);
  const [isLoadingSwap, setIsLoadingSwap] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersByStopRef = useRef<Map<number, { marker: L.Marker; baseZ: number }>>(new Map());
  const dayPillRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const prevOptionsLengthRef = useRef(data.options.length);

  // Auto-switch to Option 2 as soon as it starts streaming in
  useEffect(() => {
    if (data.options.length > prevOptionsLengthRef.current && data.options.length >= 2) {
      setSelectedOptionIndex(1);
    } else if (selectedOptionIndex >= data.options.length) {
      setSelectedOptionIndex(0);
    }
    prevOptionsLengthRef.current = data.options.length;
  }, [data.options.length, selectedOptionIndex]);

  // Reset day focus when switching options
  useEffect(() => {
    setSelectedDayIndex(0);
    setHoveredStopIndex(null);
  }, [selectedOptionIndex]);

  const selectedOption: TripOption = data.options[selectedOptionIndex] || data.options[0];
  const schedule = selectedOption?.schedule || [];

  // Guard selectedDayIndex if schedule shrinks or changes
  useEffect(() => {
    if (selectedDayIndex !== null && schedule.length > 0 && selectedDayIndex >= schedule.length) {
      setSelectedDayIndex(0);
    }
  }, [selectedDayIndex, schedule.length]);

  // Close Share / Refine modals on Escape key
  useEffect(() => {
    if (!showShareModal && !showRefineModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowShareModal(false);
        setShowRefineModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showShareModal, showRefineModal]);

  const dayCityMap = useMemo(
    () => getDayCityMap(schedule, formData.legs),
    [schedule, formData.legs]
  );

  // Generate Link when modal opens
  useEffect(() => {
    if (showShareModal && !generatedLink) {
      setIsGeneratingLink(true);
      getShareLink().then((link) => {
        setGeneratedLink(link);
        setIsGeneratingLink(false);
      });
    }
  }, [showShareModal, generatedLink, getShareLink]);

  // Toast Timer
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Day-synced Leaflet Map with clean white-cased route lines and grounded drop-shadow pins
  useEffect(() => {
    if (isStreaming) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
    markersByStopRef.current.clear();

    if (!mapContainerRef.current || !selectedOption) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView([0, 0], 2);
    mapInstanceRef.current = map;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '&copy; Esri &copy; OpenStreetMap contributors',
        maxZoom: 19,
      }
    ).addTo(map);

    const allMarkers: L.Layer[] = [];
    const focusedMarkers: L.Layer[] = [];

    schedule.forEach((day, dayIdx) => {
      const color = getDayColor(dayIdx);
      const isAllMode = selectedDayIndex === null;
      const isFocused = isAllMode || selectedDayIndex === dayIdx;
      const stops = flattenDayStops(day);
      const routeLatLngs: [number, number][] = [];

      stops.forEach(({ activity: act, stopNumber }, stopIdx) => {
        if (
          !act.coordinates ||
          typeof act.coordinates.lat !== 'number' ||
          typeof act.coordinates.lng !== 'number' ||
          !Number.isFinite(act.coordinates.lat) ||
          !Number.isFinite(act.coordinates.lng)
        ) {
          return;
        }

        const latLng: [number, number] = [act.coordinates.lat, act.coordinates.lng];
        routeLatLngs.push(latLng);

        const size = isFocused ? 30 : 20;
        const opacity = isFocused ? 1 : 0.36;
        const baseZ = isFocused ? 500 + stopIdx : stopIdx;

        const icon = L.divIcon({
          className: 'tripgen-day-pin',
          html: `<div data-pin-inner="true" style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#ffffff;border:2.5px solid #ffffff;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',ui-monospace,monospace;font-weight:700;font-size:${isFocused ? 11 : 9}px;box-shadow:0 3px 10px rgba(16,26,18,0.28);opacity:${opacity};transition:transform 160ms cubic-bezier(0.22,1,0.36,1);">${stopNumber}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker(latLng, {
          icon,
          zIndexOffset: baseZ,
        }).addTo(map);

        // Safe DOM popup (no innerHTML with untrusted content)
        const popupWrap = document.createElement('div');
        popupWrap.style.minWidth = '180px';
        popupWrap.style.fontFamily = "'Instrument Sans', system-ui, sans-serif";

        const badge = document.createElement('div');
        badge.textContent = `${day.day} · STOP ${stopNumber}`;
        badge.style.fontFamily = "'IBM Plex Mono', ui-monospace, monospace";
        badge.style.fontSize = '10px';
        badge.style.fontWeight = '600';
        badge.style.textTransform = 'uppercase';
        badge.style.letterSpacing = '0.1em';
        badge.style.color = color;
        badge.style.marginBottom = '3px';
        popupWrap.appendChild(badge);

        const titleEl = document.createElement('div');
        titleEl.textContent = act.title;
        titleEl.style.fontWeight = '600';
        titleEl.style.color = '#101A12';
        titleEl.style.fontSize = '13px';
        popupWrap.appendChild(titleEl);

        if (act.location) {
          const locEl = document.createElement('div');
          locEl.textContent = act.location;
          locEl.style.fontSize = '11px';
          locEl.style.color = '#4E6152';
          locEl.style.marginTop = '2px';
          popupWrap.appendChild(locEl);
        }

        if (typeof act.rating === 'number') {
          const ratingEl = document.createElement('div');
          ratingEl.textContent = `★ ${act.rating.toFixed(1)} ${formatRatingCount(act.userRatingCount)}`;
          ratingEl.style.fontFamily = "'IBM Plex Mono', ui-monospace, monospace";
          ratingEl.style.fontSize = '11px';
          ratingEl.style.fontWeight = '600';
          ratingEl.style.color = '#FF4B1F';
          ratingEl.style.marginTop = '4px';
          popupWrap.appendChild(ratingEl);
        }

        const linkEl = document.createElement('a');
        linkEl.href = getSafeMapsUrl(act, formData.destination);
        linkEl.target = '_blank';
        linkEl.rel = 'noreferrer';
        linkEl.textContent = 'Open in Google Maps ↗';
        linkEl.style.display = 'inline-block';
        linkEl.style.marginTop = '6px';
        linkEl.style.fontSize = '11px';
        linkEl.style.fontWeight = '600';
        linkEl.style.color = '#166534';
        popupWrap.appendChild(linkEl);

        marker.bindPopup(popupWrap);

        // Bi-directional hover sync for the focused day
        if (!isAllMode && selectedDayIndex === dayIdx) {
          markersByStopRef.current.set(stopIdx, { marker, baseZ });
          marker.on('mouseover', () => setHoveredStopIndex(stopIdx));
          marker.on('mouseout', () => setHoveredStopIndex((prev) => (prev === stopIdx ? null : prev)));
        }

        allMarkers.push(marker);
        if (isFocused) {
          focusedMarkers.push(marker);
        }
      });

      if (routeLatLngs.length >= 2) {
        if (isFocused && !isAllMode) {
          // Clean white-cased solid route line (Apple Maps / Airbnb style)
          L.polyline(routeLatLngs, {
            color: '#ffffff',
            weight: 6,
            opacity: 0.9,
            lineJoin: 'round',
            lineCap: 'round',
          }).addTo(map);
          L.polyline(routeLatLngs, {
            color,
            weight: 3,
            opacity: 0.88,
            lineJoin: 'round',
            lineCap: 'round',
          }).addTo(map);
        } else {
          L.polyline(routeLatLngs, {
            color,
            weight: isAllMode ? 2.5 : 2,
            opacity: isAllMode ? 0.55 : 0.2,
            dashArray: '5, 7',
            lineJoin: 'round',
          }).addTo(map);
        }
      }
    });

    const targetMarkers =
      selectedDayIndex !== null && focusedMarkers.length > 0 ? focusedMarkers : allMarkers;

    if (targetMarkers.length > 0) {
      const group = L.featureGroup(targetMarkers);
      map.fitBounds(group.getBounds(), { padding: [42, 42], maxZoom: 15 });
    }

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 60);

    return () => {
      window.clearTimeout(resizeTimer);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      markersByStopRef.current.clear();
    };
  }, [selectedOptionIndex, data, isStreaming, selectedDayIndex, formData.destination, schedule]);

  // Lightweight hover emphasis on Leaflet pins without remounting the map
  useEffect(() => {
    markersByStopRef.current.forEach(({ marker, baseZ }, stopIdx) => {
      const isHovered = hoveredStopIndex === stopIdx;
      marker.setZIndexOffset(isHovered ? 1200 : baseZ);
      const el = marker.getElement();
      const inner = el?.querySelector('[data-pin-inner="true"]') as HTMLElement | null;
      if (inner) {
        inner.style.transform = isHovered ? 'scale(1.12)' : 'scale(1)';
      }
    });
  }, [hoveredStopIndex]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      const offset = 96;
      const elementPosition = el.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - offset;
      window.scrollTo({ top: offsetPosition, behavior: 'smooth' });
    }
  };

  const handleSelectDay = (dayIdx: number | null, scrollToCourse = false) => {
    setSelectedDayIndex(dayIdx);
    setHoveredStopIndex(null);
    if (dayIdx !== null) {
      const pill = dayPillRefs.current[dayIdx];
      pill?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
    if (scrollToCourse) {
      scrollToSection('daily-log');
    }
  };

  const handleStepDay = (delta: number) => {
    if (schedule.length === 0) return;
    if (selectedDayIndex === null) {
      handleSelectDay(0);
      return;
    }
    const next = Math.max(0, Math.min(schedule.length - 1, selectedDayIndex + delta));
    handleSelectDay(next);
  };

  const fetchSwapAlternatives = async (target: SwapTarget, noteOverride?: string) => {
    setIsLoadingSwap(true);
    setSwapError(null);
    setSwapAlternatives([]);

    try {
      const dayActivities = [
        ...(target.day.morning || []),
        ...(target.day.afternoon || []),
        ...(target.day.evening || []),
      ].map((a) => ({ title: a.title, location: a.location, pinned: a.pinned }));

      const otherTripTitles: string[] = [];
      schedule.forEach((d) => {
        [...(d.morning || []), ...(d.afternoon || []), ...(d.evening || [])].forEach((a) => {
          if (a.title) otherTripTitles.push(a.title);
        });
      });

      const alternatives = await swapActivity({
        destination: formData.destination,
        pace: formData.pace,
        budget: formData.budget,
        mode: formData.mode,
        preferences: formData.preferences,
        dayLabel: target.day.day,
        date: target.day.date,
        period: target.period,
        currentActivity: target.activity,
        dayActivities,
        otherTripTitles,
        userNote: (noteOverride ?? swapNote).trim() || undefined,
      });

      setSwapAlternatives(alternatives);
    } catch (err: any) {
      setSwapError(err?.message || 'Could not scout nearby alternatives.');
    } finally {
      setIsLoadingSwap(false);
    }
  };

  const handleOpenSwapModal = (
    dayIndex: number,
    day: DaySchedule,
    period: ActivityPeriod,
    activityIndex: number,
    activity: ActivityDetail
  ) => {
    const target: SwapTarget = { dayIndex, day, period, activityIndex, activity };
    setSwapTarget(target);
    setSwapNote('');
    fetchSwapAlternatives(target, '');
  };

  const handleSelectReplacement = (replacement: ActivityDetail) => {
    if (!swapTarget || !onReplaceActivity) return;
    onReplaceActivity(
      selectedOptionIndex,
      swapTarget.dayIndex,
      swapTarget.period,
      swapTarget.activityIndex,
      replacement
    );
    setSwapTarget(null);
    setSwapAlternatives([]);
    setSwapNote('');
    setToastMessage(`Swapped in ${replacement.title}`);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    data.options.forEach((opt, idx) => {
      const rows = [];
      rows.push(['Date', 'Day', 'Time of Day', 'Activity', 'Location', 'Rating', 'Description', 'Maps Link']);
      opt.schedule.forEach((day) => {
        const processSlot = (slotName: string, items: ActivityDetail[]) => {
          items.forEach((item) =>
            rows.push([
              day.date,
              day.day,
              slotName,
              item.title,
              item.location,
              typeof item.rating === 'number' ? item.rating.toFixed(1) : '',
              item.description,
              getSafeMapsUrl(item, formData.destination),
            ])
          );
        };
        processSlot('Morning', day.morning);
        processSlot('Afternoon', day.afternoon);
        processSlot('Evening', day.evening);
      });
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, `Option ${idx + 1}`);
    });
    XLSX.writeFile(wb, `${selectedOption.tripTitle.substring(0, 20)}_Plan.xlsx`);
    trackEvent('trip_exported');
    setToastMessage('Excel file downloaded');
  };

  const copyShareLink = () => {
    navigator.clipboard.writeText(generatedLink).then(() => setToastMessage('Link copied to clipboard!'));
  };

  const shareViaNative = () => {
    if (navigator.share) {
      navigator
        .share({
          title: selectedOption.tripTitle,
          text: `Check out this trip to ${formData.destination}!`,
          url: generatedLink,
        })
        .catch(console.error);
    } else {
      setToastMessage('Share not supported on this device');
    }
  };

  const shareViaWhatsApp = () => {
    const text = `Check out this trip to ${formData.destination}: ${generatedLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const shareViaMessenger = () => {
    window.location.href = `fb-messenger://share/?link=${encodeURIComponent(generatedLink)}`;
  };

  // Unique Visual Highlights carrying dayIndex so clicking jumps straight to that day
  const uniqueHighlights = useMemo<HighlightActivity[]>(() => {
    const collected: HighlightActivity[] = [];
    schedule.forEach((day, dayIdx) => {
      const city = dayCityMap[dayIdx] || null;
      const items = [...(day.morning || []), ...(day.afternoon || []), ...(day.evening || [])];
      items.forEach((activity) => {
        collected.push({
          activity,
          dayIndex: dayIdx,
          dayLabel: day.day,
          city,
        });
      });
    });
    const seen = new Set<string>();
    const deduped = collected.filter(({ activity }) => {
      const key = `${activity.title}|${activity.location}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // Prioritize activities with real photos first
    deduped.sort((a, b) => Number(Boolean(b.activity.photoUrl)) - Number(Boolean(a.activity.photoUrl)));
    return deduped.slice(0, 10);
  }, [schedule, dayCityMap]);

  const activeDay = selectedDayIndex !== null ? schedule[selectedDayIndex] : null;
  const activeDayStops = useMemo(
    () => (activeDay ? flattenDayStops(activeDay) : []),
    [activeDay]
  );
  const activeDayColor = selectedDayIndex !== null ? getDayColor(selectedDayIndex) : '#166534';
  const activeDayCity = selectedDayIndex !== null ? dayCityMap[selectedDayIndex] : null;
  const dateRangeLabel = formatDateRange(formData.startDate, formData.endDate);
  const budgetSymbol =
    formData.budget === 'Budget' ? '$' : formData.budget === 'Luxury' ? '$$$' : '$$';

  // Close open modals on Escape for WCAG keyboard accessibility
  useEffect(() => {
    if (!swapTarget && !showShareModal && !showRefineModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwapTarget(null);
        setShowShareModal(false);
        setShowRefineModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [swapTarget, showShareModal, showRefineModal]);

  // Grouped days for the "All Days" overview mode
  const groupedDays = useMemo(() => {
    const hasMultiCity = formData.legs && formData.legs.length >= 2;
    if (!hasMultiCity) {
      return [{ city: null as string | null, items: schedule.map((day, idx) => ({ day, idx })) }];
    }
    const groups: Array<{ city: string | null; items: Array<{ day: DaySchedule; idx: number }> }> = [];
    schedule.forEach((day, idx) => {
      const city = dayCityMap[idx];
      const last = groups[groups.length - 1];
      if (last && last.city === city) {
        last.items.push({ day, idx });
      } else {
        groups.push({ city, items: [{ day, idx }] });
      }
    });
    return groups;
  }, [schedule, dayCityMap, formData.legs]);

  return (
    <div className="w-full max-w-7xl mx-auto pb-28 px-1 sm:px-2 relative">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed top-24 left-1/2 transform -translate-x-1/2 bg-ink-900 text-paper-card px-5 py-3 rounded-full shadow-xl z-[70] animate-fade-in-up border border-matcha-deep flex items-center gap-2"
        >
          <CheckIcon className="w-4 h-4 text-acid-mint shrink-0" />
          <span className="font-mono text-xs font-semibold uppercase tracking-widest">
            {toastMessage}
          </span>
        </div>
      )}

      {/* Progressive Streaming Status Banner */}
      {isStreaming && (
        <div className="flex justify-center mb-5 animate-fade-in">
          <div className="inline-flex items-center gap-2.5 bg-ink-900 text-acid-mint px-5 py-2.5 rounded-full shadow-lg border border-matcha-deep font-mono text-[11px] font-semibold uppercase tracking-widest">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-persimmon border-t-transparent animate-spin" />
            <span>
              {schedule.length === 0
                ? 'Composing Day 1...'
                : `Composing remaining days (${schedule.length} ready)...`}
            </span>
          </div>
        </div>
      )}

      <div className="space-y-8 animate-fade-in-up">
        {/* ========================================================= */}
        {/* 1. EDITORIAL COVER HEADER + ACTIONS + DOSSIER STRIP       */}
        {/* ========================================================= */}
        <header
          id="overview"
          className="relative bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_12px_36px_-18px_rgba(16,26,18,0.12)] overflow-hidden"
        >
          {/* Top Matcha Deep Masthead Strip (matches Boarding Pass header language) */}
          <div className="bg-matcha-deep text-white px-4 sm:px-8 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={onBack}
                className="min-w-[44px] min-h-[44px] rounded-full bg-white/15 border border-white/20 text-white hover:bg-white hover:text-matcha-deep flex items-center justify-center shrink-0 transition-colors"
                title="Back to Planner"
                aria-label="Back to Planner"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
              </button>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
                {data.options.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedOptionIndex(idx)}
                    className={`whitespace-nowrap min-h-[44px] px-3.5 sm:px-4 py-2 rounded-full font-mono text-xs font-semibold uppercase tracking-wider transition-all shrink-0 ${
                      selectedOptionIndex === idx
                        ? 'bg-paper-card text-matcha-deep shadow-sm'
                        : 'bg-white/12 text-white border border-white/25 hover:bg-white/20'
                    }`}
                  >
                    Edition {idx === 0 ? 'I' : 'II'}
                  </button>
                ))}

                {data.options.length === 1 && onGenerateOption2 && (
                  <button
                    type="button"
                    onClick={onGenerateOption2}
                    disabled={isStreaming || isGeneratingOption2}
                    className="whitespace-nowrap min-h-[44px] px-3.5 sm:px-4 py-2 rounded-full font-mono text-xs font-semibold uppercase tracking-wider transition-all border border-dashed border-acid-mint/70 text-acid-mint bg-white/10 hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shrink-0"
                  >
                    {isGeneratingOption2 ? (
                      <>
                        <span className="inline-block w-3 h-3 rounded-full border-2 border-acid-mint border-t-transparent animate-spin" />
                        Composing Edition II...
                      </>
                    ) : (
                      '+ Compare Edition II'
                    )}
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onReset}
              className="min-h-[44px] px-2.5 sm:px-3 shrink-0 font-mono text-[11px] font-semibold uppercase tracking-wider text-acid-mint hover:text-white transition-colors"
            >
              <span className="sm:hidden">Reset</span>
              <span className="hidden sm:inline">Reset Planner</span>
            </button>
          </div>

          <div className="relative z-10 p-5 sm:p-8 pb-6 space-y-6">
            {/* Main Hero Row: Title & Summary + Circular ActionButtons */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {formData.legs && formData.legs.length >= 2 ? (
                    formData.legs.map((leg, i) => (
                      <React.Fragment key={`${leg.destination}-${i}`}>
                        {i > 0 && <span className="text-persimmon font-mono font-bold">→</span>}
                        <span className="font-mono uppercase tracking-wider text-[11px] px-3 py-1 rounded-full bg-acid-mint text-matcha-deep font-semibold border border-leaf-rule">
                          {leg.destination} · {leg.days}d
                        </span>
                      </React.Fragment>
                    ))
                  ) : (
                    formData.destination && (
                      <span className="font-mono uppercase tracking-wider text-[11px] px-3 py-1 rounded-full bg-acid-mint text-matcha-deep font-semibold border border-leaf-rule">
                        {formData.destination}
                      </span>
                    )
                  )}
                  {dateRangeLabel && (
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-cream-canvas border border-leaf-rule text-ink-700 font-medium">
                      {dateRangeLabel}
                    </span>
                  )}
                  {(formData.pace || formData.budget) && (
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-cream-canvas border border-leaf-rule text-ink-700 font-medium">
                      {[formData.pace, formData.budget ? budgetSymbol : null].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl font-sans font-semibold text-ink-900 tracking-tight leading-[1.12]">
                  {selectedOption.tripTitle}
                </h1>
                <p className="text-sm sm:text-[15px] text-ink-700 font-sans leading-relaxed">
                  {selectedOption.summary}
                </p>
              </div>

              {/* Action Buttons */}
              <div
                data-testid="itinerary-actions"
                data-streaming={isStreaming ? 'true' : 'false'}
                className="flex items-center gap-4 sm:gap-5 shrink-0 pt-1 lg:pt-0"
              >
                <ActionButton
                  disabled={isStreaming}
                  title={isStreaming ? 'Available once itinerary finishes generating' : 'Refine itinerary'}
                  icon={
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                    </svg>
                  }
                  label="Refine"
                  onClick={() => setShowRefineModal(true)}
                />
                <ActionButton
                  disabled={isStreaming}
                  title={isStreaming ? 'Available once itinerary finishes generating' : 'Share itinerary'}
                  icon={
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                    </svg>
                  }
                  label="Share"
                  onClick={() => setShowShareModal(true)}
                />
                <ActionButton
                  active={isSaved}
                  disabled={isStreaming}
                  title={isStreaming ? 'Available once itinerary finishes generating' : isSaved ? 'Saved' : 'Save itinerary'}
                  icon={
                    <svg className="w-5 h-5" fill={isSaved ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                    </svg>
                  }
                  label={isSaved ? 'Saved' : 'Save'}
                  onClick={onSave}
                />
                <ActionButton
                  disabled={isStreaming}
                  title={isStreaming ? 'Available once itinerary finishes generating' : 'Export to Excel'}
                  icon={
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                  }
                  label="Export"
                  onClick={handleExportExcel}
                />
              </div>
            </div>
          </div>

          {/* Integrated 4-Column Editorial Dossier Strip with symmetric hairlines */}
          <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-px bg-leaf-rule border-t border-dashed border-leaf-rule">
            <button
              type="button"
              onClick={() => scrollToSection('essentials')}
              className="min-h-[60px] px-3.5 sm:px-5 py-3.5 text-left bg-cream-canvas hover:bg-matcha-inset/60 transition-colors flex items-center gap-2.5 sm:gap-3 group"
            >
              <span className="w-9 h-9 rounded-xl bg-acid-mint text-matcha-deep border border-leaf-rule flex items-center justify-center shrink-0">
                <SunIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted group-hover:text-matcha-deep transition-colors">
                  Conditions
                </div>
                <div className="text-xs font-semibold text-ink-900 truncate mt-0.5">
                  {summarizeWeatherSnippet(selectedOption.travelTips?.weatherExpectations)}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('visual-log')}
              className="min-h-[60px] px-3.5 sm:px-5 py-3.5 text-left bg-cream-canvas hover:bg-matcha-inset/60 transition-colors flex items-center gap-2.5 sm:gap-3 group"
            >
              <span className="w-9 h-9 rounded-xl bg-persimmon-soft text-persimmon border border-persimmon/20 flex items-center justify-center shrink-0">
                <CameraIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted group-hover:text-persimmon transition-colors">
                  Highlights
                </div>
                <div className="text-xs font-semibold text-ink-900 truncate mt-0.5">
                  {uniqueHighlights.length} curated sights
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('accommodations')}
              className="min-h-[60px] px-3.5 sm:px-5 py-3.5 text-left bg-cream-canvas hover:bg-matcha-inset/60 transition-colors flex items-center gap-2.5 sm:gap-3 group"
            >
              <span className="w-9 h-9 rounded-xl bg-acid-mint text-matcha-deep border border-leaf-rule flex items-center justify-center shrink-0">
                <BedIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted group-hover:text-matcha-deep transition-colors">
                  Stays
                </div>
                <div className="text-xs font-semibold text-ink-900 truncate mt-0.5">
                  {summarizeStaysSnippet(selectedOption.accommodations)}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('essentials')}
              className="min-h-[60px] px-3.5 sm:px-5 py-3.5 text-left bg-cream-canvas hover:bg-matcha-inset/60 transition-colors flex items-center gap-2.5 sm:gap-3 group"
            >
              <span className="w-9 h-9 rounded-xl bg-matcha-inset text-ink-900 border border-leaf-rule flex items-center justify-center shrink-0">
                <NoteIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted group-hover:text-ink-900 transition-colors">
                  Travel Notes
                </div>
                <div className="text-xs font-semibold text-ink-900 truncate mt-0.5">
                  Budget, etiquette &amp; {selectedOption.resources?.length || 0} guides
                </div>
              </div>
            </button>
          </div>
        </header>

        {/* ========================================================= */}
        {/* 2. SINGLE UNIFIED DAY STRIP + A1 SPLIT-VIEW               */}
        {/* ========================================================= */}
        <section id="daily-log" className="space-y-5 scroll-mt-24">
          {/* Unified Day Strip (The ONLY itinerary control bar) */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 flex-1">
              <button
                type="button"
                onClick={() => handleSelectDay(null)}
                className={`shrink-0 min-h-[44px] px-4 py-2 rounded-full font-mono text-xs font-semibold uppercase tracking-wider border transition-all ${
                  selectedDayIndex === null
                    ? 'bg-matcha-deep text-white border-matcha-deep shadow-sm'
                    : 'bg-paper-card text-ink-900 border-leaf-rule hover:border-matcha-deep'
                }`}
              >
                All {schedule.length}d
              </button>

              {schedule.map((day, idx) => {
                const city = dayCityMap[idx];
                const prevCity = idx > 0 ? dayCityMap[idx - 1] : null;
                const showCityHeader = Boolean(city && city !== prevCity);
                const active = selectedDayIndex === idx;
                const color = getDayColor(idx);
                const shortDate = formatShortDate(day.date);

                return (
                  <React.Fragment key={`${day.day}-${idx}`}>
                    {showCityHeader && (
                      <button
                        type="button"
                        onClick={() => handleSelectDay(idx)}
                        className="shrink-0 min-h-[44px] px-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-persimmon hover:underline"
                        title={`Jump to ${city}`}
                      >
                        {city}
                      </button>
                    )}
                    <button
                      ref={(el) => {
                        dayPillRefs.current[idx] = el;
                      }}
                      type="button"
                      onClick={() => handleSelectDay(idx)}
                      className={`shrink-0 min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                        active
                          ? 'bg-matcha-deep text-white border-matcha-deep shadow-sm'
                          : 'bg-paper-card text-ink-900 border-leaf-rule hover:border-matcha-deep'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                        style={{ backgroundColor: color }}
                      />
                      <span>{day.day}</span>
                      {shortDate && (
                        <span
                          className={`font-mono text-[11px] ${
                            active ? 'text-acid-mint' : 'text-ink-muted'
                          } font-normal`}
                        >
                          {shortDate}
                        </span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {schedule.length > 1 && (
              <div className="hidden sm:flex items-center gap-1.5 shrink-0 pl-2 border-l border-leaf-rule">
                <button
                  type="button"
                  onClick={() => handleStepDay(-1)}
                  disabled={selectedDayIndex === 0}
                  aria-label="Previous day"
                  className="min-w-[44px] min-h-[44px] rounded-full bg-paper-card border border-leaf-rule text-ink-900 hover:border-matcha-deep hover:bg-matcha-inset/60 disabled:opacity-35 flex items-center justify-center text-base font-semibold shadow-sm transition-all"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => handleStepDay(1)}
                  disabled={selectedDayIndex !== null && selectedDayIndex >= schedule.length - 1}
                  aria-label="Next day"
                  className="min-w-[44px] min-h-[44px] rounded-full bg-paper-card border border-leaf-rule text-ink-900 hover:border-matcha-deep hover:bg-matcha-inset/60 disabled:opacity-35 flex items-center justify-center text-base font-semibold shadow-sm transition-all"
                >
                  ›
                </button>
              </div>
            )}
          </div>

          {/* A1 Split-View Grid: Left Itinerary (7 cols) + Right Sticky Leaflet Map (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Focused Day Stops OR All-Days Scannable Overview */}
            <div className="lg:col-span-7 space-y-4 min-w-0">
              {selectedDayIndex === null ? (
                /* ALL DAYS OVERVIEW — Editorial Day Dossier Rows */
                <div className="space-y-7">
                  {groupedDays.map((group, gIdx) => (
                    <div key={`${group.city || 'trip'}-${gIdx}`} className="space-y-3">
                      {group.city && (
                        <div className="flex items-baseline justify-between px-1">
                          <h2 className="font-sans text-xl font-semibold tracking-tight text-ink-900">
                            {group.city}
                          </h2>
                          <span className="font-mono text-[11px] text-ink-muted uppercase tracking-wider font-semibold">
                            {group.items.length} {group.items.length === 1 ? 'day' : 'days'}
                          </span>
                        </div>
                      )}

                      <div className="space-y-3">
                        {group.items.map(({ day, idx }) => {
                          const color = getDayColor(idx);
                          const stops = flattenDayStops(day);
                          const photoStops = stops.slice(0, 3);
                          return (
                            <button
                              key={`${day.day}-${idx}`}
                              type="button"
                              onClick={() => handleSelectDay(idx)}
                              className="w-full bg-paper-card rounded-3xl border border-leaf-rule hover:border-matcha-deep hover:shadow-md p-4 text-left transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                            >
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: color }}
                                  />
                                  <span className="font-semibold text-sm text-ink-900">
                                    {day.day}
                                  </span>
                                  <span className="font-mono text-xs text-ink-muted">
                                    {formatReadableDate(day.date)}
                                  </span>
                                </div>

                                {stops.length > 0 ? (
                                  <div className="space-y-0.5 text-xs text-ink-700">
                                    {stops.slice(0, 3).map((s, sIdx) => (
                                      <div key={`${s.activity.title}-${sIdx}`} className="truncate">
                                        <span className="font-mono text-ink-muted font-semibold mr-1.5">
                                          {s.stopNumber}.
                                        </span>
                                        <span
                                          className={
                                            sIdx === 0
                                              ? 'font-semibold text-ink-900 group-hover:text-matcha-deep transition-colors'
                                              : ''
                                          }
                                        >
                                          {s.activity.title}
                                        </span>
                                      </div>
                                    ))}
                                    {stops.length > 3 && (
                                      <div className="font-mono text-[11px] text-ink-muted pl-4">
                                        +{stops.length - 3} more{' '}
                                        {stops.length - 3 === 1 ? 'stop' : 'stops'}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="text-xs text-ink-muted italic">
                                    Open exploration day
                                  </div>
                                )}
                              </div>

                              {/* 3-Photo Mini Strip */}
                              {photoStops.length > 0 && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {photoStops.map((s, pIdx) => (
                                    <div
                                      key={`${s.activity.title}-thumb-${pIdx}`}
                                      className="w-16 h-16 rounded-xl overflow-hidden bg-matcha-inset border border-leaf-rule shrink-0 group-hover:scale-[1.03] transition-transform"
                                    >
                                      <PlacePhoto
                                        photoUrl={s.activity.photoUrl}
                                        alt={s.activity.title}
                                        className="w-full h-full object-cover"
                                        fallbackClassName="w-full h-full"
                                        compact
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : activeDay ? (
                /* FOCUSED DAY VIEW */
                <>
                  {/* Clean Editorial Day Header */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className="w-12 h-12 rounded-2xl flex flex-col items-center justify-center text-white font-semibold shadow-sm shrink-0 border border-white/25"
                        style={{ backgroundColor: activeDayColor }}
                      >
                        <span className="font-mono text-[9px] uppercase tracking-widest opacity-85 leading-none">
                          Day
                        </span>
                        <span className="font-mono text-xl font-bold leading-tight">
                          {selectedDayIndex + 1}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-medium text-ink-muted flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{formatReadableDate(activeDay.date)}</span>
                          {activeDayCity && (
                            <>
                              <span>·</span>
                              <span className="text-matcha-deep font-semibold">{activeDayCity}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            {activeDayStops.length}{' '}
                            {activeDayStops.length === 1 ? 'stop' : 'stops'}
                          </span>
                        </div>
                        <h2 className="font-sans text-2xl font-semibold tracking-tight text-ink-900 leading-tight mt-0.5 truncate flex items-center gap-2.5 flex-wrap">
                          <span>{activeDay.day}</span>
                          {activeDay.mainTransport ? (
                            <span className="font-mono text-[11px] font-medium text-ink-muted hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cream-canvas border border-leaf-rule">
                              <TrainIcon className="w-3.5 h-3.5 text-matcha-deep shrink-0" />
                              <span>{activeDay.mainTransport}</span>
                            </span>
                          ) : null}
                        </h2>
                      </div>
                    </div>
                  </div>

                  {/* Flush, Cleanly Aligned Photo-Forward Stop Cards */}
                  {activeDayStops.length > 0 ? (
                    <div className="space-y-3.5">
                      {activeDayStops.map(({ period, periodLabel, activityIndex, activity: act, stopNumber }, stopIdx) => {
                        const mapsUrl = getSafeMapsUrl(act, formData.destination);
                        const hasSeparateWebsite =
                          isSafeHttpUrl(act.link) && act.link.trim() !== mapsUrl;
                        const isHovered = hoveredStopIndex === stopIdx;

                        return (
                          <div
                            key={`${act.title}-${period}-${activityIndex}`}
                            onMouseEnter={() => setHoveredStopIndex(stopIdx)}
                            onMouseLeave={() => setHoveredStopIndex((prev) => (prev === stopIdx ? null : prev))}
                            className={`bg-paper-card border rounded-3xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-150 flex flex-col sm:flex-row ${
                              act.pinned
                                ? 'border-persimmon bg-persimmon-soft/20'
                                : 'border-leaf-rule'
                            }`}
                            style={{
                              borderColor: isHovered ? activeDayColor : undefined,
                              transform: isHovered ? 'translateY(-1px)' : undefined,
                            }}
                          >
                            {/* Photo Panel with Integrated Stop Number + Period Pill */}
                            <div className="sm:w-44 h-40 sm:h-auto shrink-0 relative bg-matcha-inset overflow-hidden">
                              <PlacePhoto
                                photoUrl={act.photoUrl}
                                alt={act.title}
                                className="w-full h-full object-cover"
                                fallbackClassName="w-full h-full min-h-[150px]"
                                compact
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-ink-900/80 via-transparent to-ink-900/35 pointer-events-none" />

                              <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full bg-ink-900/80 backdrop-blur-sm text-white font-mono text-[10px] uppercase tracking-wider font-semibold">
                                  <span
                                    className="w-5 h-5 rounded-full text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0"
                                    style={{ backgroundColor: activeDayColor }}
                                  >
                                    {stopNumber}
                                  </span>
                                  <span>{periodLabel}</span>
                                </span>

                                {typeof act.rating === 'number' && (
                                  <span className="px-2 py-0.5 rounded-full bg-ink-900/85 backdrop-blur-sm text-white font-mono text-[11px] font-semibold shrink-0 inline-flex items-center gap-0.5">
                                    <span className="text-persimmon">★</span>
                                    <span>{act.rating.toFixed(1)}</span>
                                  </span>
                                )}
                              </div>

                              {act.location && (
                                <div className="absolute bottom-2.5 left-3 right-3 text-[11px] text-white/95 font-medium truncate inline-flex items-center gap-1">
                                  <PinIcon className="w-3 h-3 text-acid-mint shrink-0" />
                                  <span className="truncate">{act.location}</span>
                                </div>
                              )}
                            </div>

                            {/* Card Body */}
                            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3 min-w-0">
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="font-sans font-semibold text-base text-ink-900 leading-snug">
                                    {act.title}
                                  </h3>
                                  {act.pinned && (
                                    <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider bg-persimmon-soft text-persimmon px-2.5 py-0.5 rounded-full border border-persimmon/30">
                                      Pinned
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted mt-1">
                                  {typeof act.userRatingCount === 'number' && act.userRatingCount > 0 && (
                                    <span className="font-mono text-[11px]">
                                      {formatRatingCount(act.userRatingCount)} reviews
                                    </span>
                                  )}
                                  {act.verified && (
                                    <span
                                      className="font-mono text-[10px] text-matcha-deep font-semibold bg-acid-mint px-2 py-0.5 rounded-full border border-leaf-rule"
                                      title="Verified via Google Places"
                                    >
                                      ✓ Verified
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs sm:text-sm text-ink-700 leading-relaxed mt-2">
                                  {act.description}
                                </p>
                              </div>

                              {/* Links & Pin/Swap Controls */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-leaf-rule/70">
                                <div className="flex items-center gap-3">
                                  <a
                                    href={mapsUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold text-matcha-deep hover:text-persimmon transition-colors"
                                  >
                                    Open in Maps ↗
                                  </a>
                                  {hasSeparateWebsite && (
                                    <a
                                      href={act.link}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="min-h-[44px] inline-flex items-center text-xs font-semibold text-ink-muted hover:text-ink-900 transition-colors"
                                    >
                                      Info →
                                    </a>
                                  )}
                                </div>

                                {!isStreaming && (onTogglePin || onReplaceActivity) && (
                                  <div className="flex items-center gap-1.5">
                                    {onTogglePin && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onTogglePin(selectedOptionIndex, selectedDayIndex, period, activityIndex)
                                        }
                                        className={`min-h-[44px] px-3.5 py-2 rounded-full font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors flex items-center gap-1.5 border ${
                                          act.pinned
                                            ? 'bg-persimmon text-white border-persimmon shadow-sm'
                                            : 'bg-cream-canvas text-ink-900 border-leaf-rule hover:border-matcha-deep hover:bg-matcha-inset/60'
                                        }`}
                                        title={act.pinned ? 'Unpin stop' : 'Pin favorite stop'}
                                      >
                                        <BookmarkIcon className="w-3.5 h-3.5" />
                                        {act.pinned ? 'Pinned' : 'Pin'}
                                      </button>
                                    )}
                                    {onReplaceActivity && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleOpenSwapModal(
                                            selectedDayIndex,
                                            activeDay,
                                            period,
                                            activityIndex,
                                            act
                                          )
                                        }
                                        className="min-h-[44px] px-3.5 py-2 rounded-full font-mono text-[10px] font-semibold uppercase tracking-wider bg-cream-canvas text-ink-900 border border-leaf-rule hover:bg-matcha-deep hover:text-white hover:border-matcha-deep transition-colors flex items-center gap-1.5"
                                        title="Swap this stop for nearby alternatives"
                                      >
                                        <svg
                                          className="w-3.5 h-3.5"
                                          fill="none"
                                          stroke="currentColor"
                                          viewBox="0 0 24 24"
                                          aria-hidden="true"
                                        >
                                          <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="2"
                                            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                                          />
                                        </svg>
                                        Swap
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-paper-card border border-leaf-rule rounded-3xl p-8 text-center text-sm text-ink-muted italic">
                      Open day for spontaneous exploration.
                    </div>
                  )}
                </>
              ) : isStreaming ? (
                <div className="space-y-4">
                  <ShimmerFolio dayNumber={1} />
                  <ShimmerFolio dayNumber={2} label="Sequencing neighborhood stops & dining..." />
                </div>
              ) : (
                <div className="bg-paper-card border border-leaf-rule rounded-3xl p-10 text-center text-sm text-ink-muted">
                  No schedule items yet.
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Live Sticky Leaflet Route Map */}
            <div id="map" className="lg:col-span-5 lg:sticky lg:top-20 scroll-mt-24">
              <div className="bg-paper-card border border-leaf-rule rounded-3xl overflow-hidden shadow-[0_12px_36px_-18px_rgba(16,26,18,0.14)] flex flex-col">
                <div className="px-5 py-3.5 border-b border-leaf-rule flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeDayColor }}
                    />
                    <span className="font-mono text-xs font-semibold text-ink-900 truncate">
                      {selectedDayIndex === null
                        ? `Route Map · ${formData.destination}`
                        : `${activeDay?.day || `Day ${selectedDayIndex + 1}`} Route${activeDayCity ? ` · ${activeDayCity}` : ''}`}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-ink-muted shrink-0">
                    {selectedDayIndex === null
                      ? `${schedule.length} days`
                      : `${activeDayStops.length} linked ${activeDayStops.length === 1 ? 'stop' : 'stops'}`}
                  </span>
                </div>

                <div className="editorial-map relative w-full h-72 sm:h-80 lg:h-[500px] bg-matcha-inset z-0">
                  {isStreaming ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 text-ink-muted">
                      <div className="w-8 h-8 rounded-full border-2 border-leaf-rule border-t-persimmon animate-spin mb-3" />
                      <p className="font-mono text-xs font-semibold uppercase tracking-widest text-matcha-deep">
                        Plotting route coordinates...
                      </p>
                    </div>
                  ) : (
                    <div ref={mapContainerRef} className="w-full h-full z-0" />
                  )}

                  {/* Subtle Bottom Transit Pill inside Map */}
                  {!isStreaming && (activeDay?.mainTransport || selectedDayIndex === null) && (
                    <div className="absolute bottom-3 left-3 right-3 z-[400] pointer-events-none">
                      <div className="bg-paper-card/95 backdrop-blur-md border border-leaf-rule rounded-2xl px-3.5 py-2 text-xs flex items-center justify-between shadow-sm">
                        <span className="truncate font-semibold text-ink-900 inline-flex items-center gap-1.5 min-w-0">
                          {selectedDayIndex === null ? (
                            `Showing all ${schedule.length} days`
                          ) : (
                            <>
                              <TrainIcon className="w-3.5 h-3.5 text-matcha-deep shrink-0" />
                              <span className="truncate">{activeDay?.mainTransport}</span>
                            </>
                          )}
                        </span>
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted font-semibold shrink-0 ml-2">
                          {selectedDayIndex === null ? 'Click any pin' : 'Hover a stop'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ========================================================= */}
        {/* 3. VISUAL HIGHLIGHTS (Editorial Photo Mosaic)             */}
        {/* ========================================================= */}
        {uniqueHighlights.length > 0 && (
          <section id="visual-log" className="space-y-4 pt-6 border-t border-leaf-rule scroll-mt-24">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-matcha-deep">
                  Curated Sights
                </span>
                <h2 className="font-sans text-2xl font-semibold tracking-tight text-ink-900">
                  Visual Highlights
                </h2>
              </div>
              <span className="font-mono text-[11px] text-ink-muted hidden sm:inline">
                Click any highlight to jump to its day
              </span>
            </div>

            {uniqueHighlights.length >= 5 ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                {/* Large Hero Highlight */}
                {(() => {
                  const hero = uniqueHighlights[0];
                  return (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectDay(hero.dayIndex, true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectDay(hero.dayIndex, true);
                        }
                      }}
                      className="md:col-span-6 h-64 md:h-80 rounded-[1.75rem] overflow-hidden relative group text-left shadow-sm cursor-pointer border border-leaf-rule"
                    >
                      <div className="absolute inset-0 group-hover:scale-105 transition-transform duration-500">
                        <PlacePhoto
                          photoUrl={hero.activity.photoUrl}
                          alt={hero.activity.title}
                          className="w-full h-full object-cover"
                          fallbackClassName="w-full h-full"
                        />
                      </div>
                      <span className="absolute top-4 left-4 px-3 py-1 rounded-full bg-paper-card/95 backdrop-blur-sm text-ink-900 font-mono text-[11px] font-semibold uppercase tracking-wider shadow-sm">
                        {hero.dayLabel}
                        {hero.city ? ` · ${hero.city}` : ''}
                      </span>
                      <div className="absolute top-4 right-4 flex items-center gap-1.5">
                        {typeof hero.activity.rating === 'number' && (
                          <span className="px-2.5 py-1 rounded-full bg-ink-900/85 backdrop-blur-sm text-white font-mono text-xs font-semibold inline-flex items-center gap-1">
                            <span className="text-persimmon">★</span>
                            <span>{hero.activity.rating.toFixed(1)}</span>
                          </span>
                        )}
                        <a
                          href={getSafeMapsUrl(hero.activity, formData.destination)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="px-2.5 py-1 rounded-full bg-paper-card/95 text-matcha-deep hover:bg-persimmon hover:text-white font-mono text-[11px] font-semibold transition-colors shadow-sm"
                          title="Open in Google Maps"
                        >
                          Maps ↗
                        </a>
                      </div>
                      <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-ink-900/95 via-ink-900/60 to-transparent pt-20 text-white">
                        <div className="font-sans text-xl font-semibold tracking-tight leading-snug">
                          {hero.activity.title}
                        </div>
                        <div className="text-xs text-white/90 mt-1 inline-flex items-center gap-1">
                          <PinIcon className="w-3.5 h-3.5 text-acid-mint shrink-0" />
                          <span>{hero.activity.location}</span>
                        </div>
                        {hero.activity.photoAttribution && (
                          <p className="font-mono text-[10px] text-white/70 mt-1 truncate">
                            Photo: {hero.activity.photoAttribution}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* 4 Mosaic Cards */}
                <div className="md:col-span-6 grid grid-cols-2 gap-3.5">
                  {uniqueHighlights.slice(1, 5).map((item, idx) => (
                    <div
                      key={`${item.activity.title}-${idx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectDay(item.dayIndex, true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectDay(item.dayIndex, true);
                        }
                      }}
                      className="h-40 md:h-[153px] rounded-2xl overflow-hidden relative group text-left shadow-sm cursor-pointer border border-leaf-rule"
                    >
                      <div className="absolute inset-0 group-hover:scale-105 transition-transform duration-500">
                        <PlacePhoto
                          photoUrl={item.activity.photoUrl}
                          alt={item.activity.title}
                          className="w-full h-full object-cover"
                          fallbackClassName="w-full h-full"
                          compact
                        />
                      </div>
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                        {typeof item.activity.rating === 'number' && (
                          <span className="px-2 py-0.5 rounded-full bg-ink-900/85 text-white font-mono text-[11px] font-semibold inline-flex items-center gap-0.5">
                            <span className="text-persimmon">★</span>
                            <span>{item.activity.rating.toFixed(1)}</span>
                          </span>
                        )}
                        <a
                          href={getSafeMapsUrl(item.activity, formData.destination)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="px-2 py-0.5 rounded-full bg-paper-card/95 text-matcha-deep hover:bg-persimmon hover:text-white font-mono text-[10px] font-semibold transition-colors"
                          title="Open in Google Maps"
                        >
                          ↗
                        </a>
                      </div>
                      <div className="absolute inset-x-0 bottom-0 p-3.5 bg-gradient-to-t from-ink-900/95 via-ink-900/60 to-transparent pt-14 text-white">
                        <div className="font-mono text-[10px] uppercase tracking-wider font-semibold text-acid-mint">
                          {item.dayLabel}
                          {item.city ? ` · ${item.city}` : ''}
                        </div>
                        <div className="font-sans font-semibold text-sm leading-tight line-clamp-2 mt-0.5">
                          {item.activity.title}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {uniqueHighlights.map((item, idx) => (
                  <div
                    key={`${item.activity.title}-${idx}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectDay(item.dayIndex, true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectDay(item.dayIndex, true);
                      }
                    }}
                    className="h-60 rounded-2xl overflow-hidden relative group text-left shadow-sm cursor-pointer border border-leaf-rule"
                  >
                    <div className="absolute inset-0 group-hover:scale-105 transition-transform duration-500">
                      <PlacePhoto
                        photoUrl={item.activity.photoUrl}
                        alt={item.activity.title}
                        className="w-full h-full object-cover"
                        fallbackClassName="w-full h-full"
                      />
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-ink-900/95 via-ink-900/60 to-transparent pt-16 text-white">
                      <div className="font-mono text-[10px] uppercase tracking-wider font-semibold text-acid-mint">
                        {item.dayLabel}
                      </div>
                      <div className="font-sans font-semibold text-base leading-tight mt-0.5">
                        {item.activity.title}
                      </div>
                      <div className="text-xs text-white/80 mt-0.5 truncate">
                        {item.activity.location}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ========================================================= */}
        {/* 4. RECOMMENDED STAYS                                      */}
        {/* ========================================================= */}
        {selectedOption.accommodations && selectedOption.accommodations.length > 0 && (
          <section id="accommodations" className="space-y-4 pt-6 border-t border-leaf-rule scroll-mt-24">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-matcha-deep">
                Where to Stay
              </span>
              <h2 className="font-sans text-2xl font-semibold tracking-tight text-ink-900">
                Recommended Stays
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {selectedOption.accommodations.map((acc, i) => {
                const matchesBudget = formData.budget && acc.type === formData.budget;
                return (
                  <div
                    key={i}
                    className={`bg-paper-card p-6 rounded-3xl flex flex-col justify-between transition-all ${
                      matchesBudget
                        ? 'border-2 border-matcha-deep shadow-md'
                        : 'border border-leaf-rule hover:border-matcha-deep/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] px-2.5 py-1 rounded-full font-semibold uppercase tracking-wide bg-acid-mint text-matcha-deep">
                            {acc.type}
                          </span>
                          {matchesBudget && (
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-persimmon-soft text-persimmon font-semibold">
                              Matches {budgetSymbol}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs font-semibold text-ink-900 shrink-0">
                          {acc.estimatedCost}
                        </span>
                      </div>
                      <h3 className="font-sans font-semibold text-xl tracking-tight text-ink-900 mb-2">
                        {acc.name}
                      </h3>
                      <p className="text-xs sm:text-sm text-ink-700 leading-relaxed">
                        {acc.description}
                      </p>
                    </div>
                    <a
                      href={`https://www.booking.com/searchresults.html?ss=${encodeURIComponent(acc.name + ' ' + formData.destination)}`}
                      target="_blank"
                      rel="noreferrer"
                      className={`mt-5 flex items-center justify-center min-h-[44px] w-full text-center py-2.5 rounded-full text-xs font-semibold tracking-wide transition-colors ${
                        matchesBudget
                          ? 'bg-persimmon text-white hover:bg-persimmon-hover'
                          : 'bg-cream-canvas border border-leaf-rule text-ink-900 hover:bg-matcha-deep hover:text-white hover:border-matcha-deep'
                      }`}
                    >
                      Check Availability ↗
                    </a>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ========================================================= */}
        {/* 5. BEFORE YOU GO: CONDITIONS, LOCAL NOTES & FURTHER READING */}
        {/* ========================================================= */}
        <section id="essentials" className="space-y-4 pt-6 border-t border-leaf-rule scroll-mt-24">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-matcha-deep">
              Before You Go
            </span>
            <h2 className="font-sans text-2xl font-semibold tracking-tight text-ink-900">
              Travel Notes &amp; Guides
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Conditions + Packing Chips */}
            <div className="lg:col-span-4 bg-paper-card border border-leaf-rule rounded-3xl p-6 space-y-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-acid-mint text-matcha-deep border border-leaf-rule flex items-center justify-center shrink-0">
                  <SunIcon className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-sm text-ink-900">Conditions</h3>
                  <div className="font-mono text-[11px] text-ink-muted">Weather &amp; Packing</div>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-ink-700 whitespace-pre-line leading-relaxed">
                {selectedOption.travelTips?.weatherExpectations}
              </p>
              {selectedOption.travelTips?.whatToPack &&
                selectedOption.travelTips.whatToPack.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedOption.travelTips.whatToPack.slice(0, 6).map((item, idx) => (
                      <span
                        key={`${item}-${idx}`}
                        className="px-2.5 py-1 rounded-full bg-cream-canvas border border-leaf-rule text-xs font-medium text-ink-900"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
            </div>

            {/* Local Notes */}
            <div className="lg:col-span-5 bg-paper-card border border-leaf-rule rounded-3xl p-6 space-y-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-persimmon-soft text-persimmon border border-persimmon/20 flex items-center justify-center shrink-0">
                  <NoteIcon className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-sm text-ink-900">Local Notes</h3>
                  <div className="font-mono text-[11px] text-ink-muted">Cost, Etiquette &amp; Dining</div>
                </div>
              </div>
              <div className="space-y-2 text-xs sm:text-sm text-ink-700 leading-relaxed">
                {selectedOption.travelTips?.typicalPricing && (
                  <p>
                    <span className="font-semibold text-ink-900">Cost:</span>{' '}
                    {selectedOption.travelTips.typicalPricing}
                  </p>
                )}
                {selectedOption.travelTips?.languageAndEtiquette && (
                  <p>
                    <span className="font-semibold text-ink-900">Etiquette:</span>{' '}
                    {selectedOption.travelTips.languageAndEtiquette}
                  </p>
                )}
                {selectedOption.travelTips?.foodAndDrink && (
                  <p>
                    <span className="font-semibold text-ink-900">Food:</span>{' '}
                    {selectedOption.travelTips.foodAndDrink}
                  </p>
                )}
                {selectedOption.travelTips?.moneySavingTips && (
                  <p>
                    <span className="font-semibold text-ink-900">Tip:</span>{' '}
                    {selectedOption.travelTips.moneySavingTips}
                  </p>
                )}
              </div>
            </div>

            {/* Further Reading Card */}
            <div
              id="resources"
              className="lg:col-span-3 bg-ink-900 text-paper-card rounded-3xl p-6 space-y-3 scroll-mt-24"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-sans font-semibold text-lg text-acid-mint">Further Reading</h3>
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/60 font-semibold">
                  Vetted
                </span>
              </div>
              <div className="space-y-2">
                {selectedOption.resources && selectedOption.resources.length > 0 ? (
                  selectedOption.resources.map((res, i) => (
                    <a
                      key={i}
                      href={res.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block p-3 rounded-2xl bg-white/10 hover:bg-white/15 transition-colors"
                    >
                      <p className="font-semibold text-xs leading-snug text-white">{res.title}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-acid-mint mt-0.5">
                        {res.source} ↗
                      </p>
                    </a>
                  ))
                ) : (
                  <p className="text-xs text-white/65 italic">No external guides attached.</p>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Alternative Stops Swap Modal */}
      {swapTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwapTarget(null);
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-ink-900/65 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-paper-card p-6 md:p-8 rounded-3xl shadow-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto relative border border-leaf-rule">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <span className="inline-block font-mono text-[11px] font-semibold uppercase tracking-widest text-matcha-deep mb-1">
                  Alternative Stops · {swapTarget.day.day} ({swapTarget.period})
                </span>
                <h3 className="text-xl md:text-2xl font-sans font-semibold tracking-tight text-ink-900">
                  Replace &ldquo;{swapTarget.activity.title}&rdquo;
                </h3>
                <p className="text-xs text-ink-muted mt-1 inline-flex items-center gap-1">
                  <PinIcon className="w-3.5 h-3.5 text-persimmon" />
                  <span>{swapTarget.activity.location}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                aria-label="Close swap modal"
                className="min-w-[44px] min-h-[44px] rounded-full bg-cream-canvas hover:bg-matcha-inset text-ink-900 flex items-center justify-center shrink-0 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Optional Steering Input */}
            <div className="flex flex-col sm:flex-row gap-2 mb-6">
              <input
                type="text"
                value={swapNote}
                onChange={(e) => setSwapNote(e.target.value)}
                placeholder="Optional preference (e.g. quieter, indoor, great coffee...)"
                className="flex-1 min-h-[44px] bg-cream-canvas border border-leaf-rule focus:border-matcha-deep rounded-full px-4 py-2.5 text-sm text-ink-900 outline-none"
              />
              <button
                type="button"
                disabled={isLoadingSwap}
                onClick={() => fetchSwapAlternatives(swapTarget, swapNote)}
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-persimmon text-white text-xs font-semibold tracking-wide hover:bg-persimmon-hover disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isLoadingSwap ? 'Finding...' : 'Find 3 Alternatives'}
              </button>
            </div>

            {/* Results */}
            {isLoadingSwap ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="w-10 h-10 rounded-full border-4 border-leaf-rule border-t-persimmon animate-spin mb-4" />
                <p className="font-mono text-xs font-semibold uppercase tracking-widest text-matcha-deep">
                  Finding 3 nearby alternatives...
                </p>
              </div>
            ) : swapError ? (
              <div className="bg-persimmon-soft/50 border border-persimmon/30 text-ink-900 p-4 rounded-2xl text-sm text-center">
                <p className="mb-3">{swapError}</p>
                <button
                  type="button"
                  onClick={() => fetchSwapAlternatives(swapTarget, swapNote)}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-matcha-deep text-white font-mono text-xs font-semibold uppercase tracking-widest hover:bg-matcha-hover transition-colors"
                >
                  Try Again
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {swapAlternatives.map((alt, idx) => (
                  <div
                    key={`${alt.title}-${idx}`}
                    className="rounded-2xl border border-leaf-rule hover:border-matcha-deep bg-cream-canvas/60 p-4 transition-all flex flex-col sm:flex-row gap-4"
                  >
                    <div className="w-full sm:w-32 h-32 sm:h-auto rounded-xl overflow-hidden shrink-0 bg-matcha-inset border border-leaf-rule relative">
                      <PlacePhoto
                        photoUrl={alt.photoUrl}
                        alt={alt.title}
                        className="w-full h-full object-cover"
                        fallbackClassName="w-full h-full min-h-[110px]"
                        compact
                      />
                    </div>
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-sans font-semibold text-ink-900 text-base leading-snug">
                            {alt.title}
                          </h4>
                          {typeof alt.rating === 'number' && (
                            <span className="shrink-0 font-mono text-xs font-semibold text-ink-900 inline-flex items-center gap-0.5">
                              <span className="text-persimmon">★</span>
                              <span>
                                {alt.rating.toFixed(1)} {formatRatingCount(alt.userRatingCount)}
                              </span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 mb-2 inline-flex items-center gap-1">
                          <PinIcon className="w-3 h-3 text-matcha-deep shrink-0" />
                          <span>{alt.location}</span>
                        </p>
                        <p className="text-sm text-ink-700 leading-relaxed mb-3">{alt.description}</p>
                      </div>
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-leaf-rule/70">
                        <a
                          href={getSafeMapsUrl(alt, formData.destination)}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[44px] inline-flex items-center text-xs font-semibold text-matcha-deep hover:text-persimmon transition-colors"
                        >
                          Preview on Maps ↗
                        </a>
                        <button
                          type="button"
                          onClick={() => handleSelectReplacement(alt)}
                          className="min-h-[44px] px-5 py-2.5 rounded-full bg-persimmon text-white hover:bg-persimmon-hover font-mono text-xs font-semibold uppercase tracking-wider transition-colors"
                        >
                          Choose This Stop
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Share & Refine Modals */}
      {(showShareModal || showRefineModal) && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowShareModal(false);
              setShowRefineModal(false);
            }
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-ink-900/60 backdrop-blur-sm animate-fade-in-up"
        >
          <div className="bg-paper-card p-6 sm:p-8 rounded-3xl shadow-2xl max-w-md w-full relative border border-leaf-rule">
            {showShareModal ? (
              <div className="space-y-5">
                <div className="text-center">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                    POSTCARD DISPATCH
                  </p>
                  <h3 data-testid="share-modal-heading" className="text-2xl font-sans font-semibold tracking-tight text-ink-900 mt-0.5">
                    Share Itinerary
                  </h3>
                </div>

                <TiltPostcard
                  title={selectedOption.tripTitle}
                  subtitle={`${schedule.length} days · Curated stops & verified routes`}
                  routeStamp={formData.destination.toUpperCase()}
                  metaStamp={`${schedule.length} DAYS`}
                  imageUrl={uniqueHighlights[0]?.activity?.photoUrl || null}
                />

                {isGeneratingLink ? (
                  <div className="flex flex-col items-center justify-center py-4">
                    <div className="animate-spin rounded-full h-7 w-7 border-2 border-leaf-rule border-t-persimmon mb-3" />
                    <p className="font-mono text-xs text-ink-muted uppercase tracking-widest">
                      Preparing dispatch link...
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="bg-cream-canvas p-3 rounded-2xl text-xs text-ink-700 break-all font-mono border border-leaf-rule">
                      {generatedLink}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={copyShareLink}
                        aria-label="Copy share link"
                        className="min-h-[44px] px-4 py-2.5 rounded-full bg-persimmon text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-persimmon-hover transition-colors"
                      >
                        <CopyIcon className="w-4 h-4" />
                        Copy Link
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const summaryLines = [
                            `${selectedOption.tripTitle} (${formData.destination})`,
                            ...schedule.slice(0, 5).map((d) => {
                              const lead = d.morning?.[0]?.title || d.afternoon?.[0]?.title || d.evening?.[0]?.title || 'Explore';
                              return `• ${d.day}: ${lead}`;
                            }),
                            '',
                            generatedLink,
                          ].join('\n');
                          navigator.clipboard?.writeText(summaryLines).catch(() => {});
                          setToastMessage('Editorial summary copied!');
                          setTimeout(() => setToastMessage(null), 2400);
                        }}
                        aria-label="Copy editorial summary"
                        className="min-h-[44px] px-4 py-2.5 rounded-full bg-matcha-deep text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-matcha-hover transition-colors"
                      >
                        <CheckIcon className="w-4 h-4" />
                        Copy Summary
                      </button>
                    </div>

                    <div className="flex justify-center gap-4 pt-1">
                      <button
                        type="button"
                        onClick={shareViaWhatsApp}
                        aria-label="Share via WhatsApp"
                        className="min-w-[48px] min-h-[48px] rounded-full bg-cream-canvas border border-leaf-rule flex items-center justify-center hover:border-matcha-deep transition-colors"
                        title="Share via WhatsApp"
                      >
                        <svg className="w-6 h-6 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.008-.57-.008-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={shareViaMessenger}
                        aria-label="Share via Messenger"
                        className="min-w-[48px] min-h-[48px] rounded-full bg-cream-canvas border border-leaf-rule flex items-center justify-center hover:border-matcha-deep transition-colors"
                        title="Share via Messenger"
                      >
                        <svg className="w-6 h-6 text-[#0084FF]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 2C6.486 2 2 6.132 2 11.235c0 2.903 1.667 5.503 4.295 7.172.22.14.373.375.373.65v2.175a.69.69 0 001.07.575l2.766-1.758a.986.986 0 01.536-.157c.307.03.62.046.938.046 5.514 0 10-4.133 10-9.235C22 6.132 17.514 2 12 2zm1.26 12.355l-2.455-2.614-4.782 2.62c-.528.29-1.127-.406-.777-.905l5.05-7.203c.27-.384.79-.475 1.166-.204l2.454 1.766 4.67-2.558c.535-.292 1.134.42.775.922l-4.99 6.966a.822.822 0 01-1.11.21z" />
                        </svg>
                      </button>

                      {typeof navigator !== 'undefined' && !!navigator.share && (
                        <button
                          type="button"
                          onClick={shareViaNative}
                          aria-label="More share options"
                          className="min-w-[48px] min-h-[48px] rounded-full bg-cream-canvas border border-leaf-rule flex items-center justify-center hover:border-matcha-deep transition-colors"
                          title="More Options"
                        >
                          <svg className="w-5 h-5 text-ink-900" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z" />
                          </svg>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowShareModal(false)}
                      className="w-full min-h-[44px] text-ink-muted font-mono text-xs uppercase tracking-widest hover:text-ink-900 transition-colors"
                    >
                      Close
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                  EDIT EDITION
                </p>
                <h3 className="text-2xl font-sans font-semibold tracking-tight text-ink-900 mt-0.5 mb-2">Refine Itinerary</h3>
                <p className="text-xs text-ink-muted mb-4">
                  Pinned stops stay locked unless you ask to change them.
                </p>
                <textarea
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  className="w-full bg-cream-canvas border border-leaf-rule p-4 rounded-2xl text-base text-ink-900 placeholder:text-ink-muted mb-4 focus:border-matcha-deep focus:bg-white outline-none transition-colors"
                  placeholder="e.g. Fewer museums, more neighborhood cafés and scenic walks..."
                  rows={4}
                />
                <button
                  type="button"
                  onClick={() => {
                    onRefine(refineText);
                    setShowRefineModal(false);
                    setRefineText('');
                  }}
                  className="w-full min-h-[48px] bg-persimmon text-white py-3.5 rounded-full font-semibold text-sm hover:bg-persimmon-hover transition-colors mb-2"
                >
                  Update Itinerary
                </button>
                <button
                  type="button"
                  onClick={() => setShowRefineModal(false)}
                  className="w-full min-h-[44px] text-ink-muted font-mono text-xs uppercase tracking-widest hover:text-ink-900 transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};