import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  GeneratedResponse,
  TripOption,
  TripFormData,
  ActivityDetail,
  ActivityPeriod,
  DaySchedule,
} from '../types';
import { swapActivity } from '../services/geminiService';
import L from 'leaflet';
import * as XLSX from 'xlsx';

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
  '#d4af37', // Gold
  '#c2410c', // Terracotta
  '#0d9488', // Ocean Teal
  '#2563eb', // Royal Cobalt
  '#7c3aed', // Deep Plum
  '#15803d', // Forest Emerald
  '#be123c', // Compass Crimson
  '#0369a1', // Nautical Cerulean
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
      className={`bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 flex flex-col items-center justify-center text-gold-500/40 select-none ${fallbackClassName}`}
    >
      <svg
        className={compact ? 'w-8 h-8' : 'w-14 h-14'}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.2"
          d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 0v3m0 14v3M2 12h3m14 0h3m-5.657-5.657l-2.121 5.657-5.657 2.121 2.121-5.657 5.657-2.121z"
        />
      </svg>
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

// Collapsible Day Card Component
const DayCard: React.FC<{
  day: DaySchedule;
  dayIndex: number;
  dayColor: string;
  destination: string;
  isOpen: boolean;
  isSyncedOnMap: boolean;
  isStreaming: boolean;
  onToggleOpen: () => void;
  onFocusOnMap: () => void;
  onTogglePin?: (period: ActivityPeriod, activityIndex: number) => void;
  onOpenSwap?: (period: ActivityPeriod, activityIndex: number, activity: ActivityDetail) => void;
}> = ({
  day,
  dayColor,
  destination,
  isOpen,
  isSyncedOnMap,
  isStreaming,
  onToggleOpen,
  onFocusOnMap,
  onTogglePin,
  onOpenSwap,
}) => {
  const periods: Array<{ key: ActivityPeriod; label: string; items: ActivityDetail[] }> = [
    { key: 'morning', label: 'Morning', items: day.morning || [] },
    { key: 'afternoon', label: 'Afternoon', items: day.afternoon || [] },
    { key: 'evening', label: 'Evening', items: day.evening || [] },
  ];

  return (
    <div
      className={`bg-white rounded-[2rem] shadow-lg overflow-hidden border transition-all ${
        isSyncedOnMap ? 'border-gold-500/70 ring-2 ring-gold-500/20' : 'border-gray-100'
      } hover:shadow-xl`}
    >
      <div
        className="bg-navy-900 p-5 md:p-6 flex items-center justify-between cursor-pointer group"
        onClick={onToggleOpen}
      >
        <div className="flex items-center flex-wrap gap-2">
          <span
            className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white/30"
            style={{ backgroundColor: dayColor }}
          />
          <span className="text-gold-500 font-bold text-xl md:text-2xl font-serif">{day.day}</span>
          <span className="text-white/60 text-xs md:text-sm uppercase tracking-widest">{day.date}</span>
          {day.mainTransport && (
            <span className="ml-1 text-[10px] font-bold bg-white/10 text-white px-3 py-1 rounded-full hidden sm:inline-block">
              {day.mainTransport}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onFocusOnMap();
            }}
            className="px-3 py-1.5 min-h-[36px] rounded-full text-[10px] font-bold uppercase tracking-widest bg-white/10 text-white/80 hover:bg-gold-500 hover:text-navy-900 transition-colors hidden sm:inline-flex items-center gap-1.5"
            title="Show this day on the chart"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Chart
          </button>
          <div className={`transform transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}>
            <svg className="w-6 h-6 text-gold-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
            </svg>
          </div>
        </div>
      </div>

      {/* Collapsible Content */}
      <div className={`transition-all duration-500 ease-in-out overflow-hidden ${isOpen ? 'max-h-[4000px] opacity-100' : 'max-h-0 opacity-0'}`}>
        <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-gray-100 p-4 md:p-6">
          {periods.map(({ key, label, items }) => (
            <div key={key} className="p-3 md:p-5">
              <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-4">{label}</h4>
              {items.length > 0 ? (
                items.map((act, i) => {
                  const mapsUrl = getSafeMapsUrl(act, destination);
                  const hasSeparateWebsite =
                    isSafeHttpUrl(act.link) && act.link.trim() !== mapsUrl;
                  return (
                    <div
                      key={`${act.title}-${i}`}
                      className={`mb-5 last:mb-0 rounded-2xl p-3.5 transition-all border ${
                        act.pinned
                          ? 'border-gold-500 bg-parchment-100/80 shadow-sm'
                          : 'border-gray-100 bg-gray-50/40 hover:border-gray-200 hover:bg-white'
                      }`}
                    >
                      {act.photoUrl && isSafeHttpUrl(act.photoUrl) && (
                        <div className="relative h-32 w-full rounded-xl overflow-hidden mb-3 bg-navy-900">
                          <PlacePhoto
                            photoUrl={act.photoUrl}
                            alt={act.title}
                            className="w-full h-full object-cover"
                            fallbackClassName="w-full h-full"
                            compact
                          />
                          {typeof act.rating === 'number' && (
                            <span className="absolute top-2 right-2 bg-navy-900/85 backdrop-blur-sm text-gold-500 text-[10px] font-bold px-2 py-0.5 rounded-full">
                              ★ {act.rating.toFixed(1)} {formatRatingCount(act.userRatingCount)}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="font-bold text-navy-900 leading-snug">
                          {act.title}
                        </div>
                        {act.pinned && (
                          <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider bg-gold-500/20 text-navy-900 px-2 py-0.5 rounded-full border border-gold-500/40">
                            Pinned
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 mb-2">
                        <span>📍 {act.location}</span>
                        {!act.photoUrl && typeof act.rating === 'number' && (
                          <span className="text-gold-600 font-bold">
                            ★ {act.rating.toFixed(1)} {formatRatingCount(act.userRatingCount)}
                          </span>
                        )}
                        {act.verified && (
                          <span
                            className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded"
                            title="Verified via Google Places"
                          >
                            Verified
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-gray-600 leading-relaxed mb-3">{act.description}</p>

                      {/* Links & Surgical Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                        <div className="flex items-center gap-3">
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-navy-700 hover:text-gold-600 transition-colors inline-flex items-center gap-1"
                          >
                            Maps ↗
                          </a>
                          {hasSeparateWebsite && (
                            <a
                              href={act.link}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-bold text-gray-400 hover:text-navy-900 transition-colors"
                            >
                              Info &rarr;
                            </a>
                          )}
                        </div>

                        {!isStreaming && (onTogglePin || onOpenSwap) && (
                          <div className="flex items-center gap-1.5">
                            {onTogglePin && (
                              <button
                                type="button"
                                onClick={() => onTogglePin(key, i)}
                                className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-1 border ${
                                  act.pinned
                                    ? 'bg-gold-500 text-navy-900 border-gold-500 shadow-sm'
                                    : 'bg-white text-navy-700 border-gray-200 hover:border-gold-500'
                                }`}
                                title={act.pinned ? 'Unpin stop' : 'Pin favorite stop'}
                              >
                                <svg className="w-3.5 h-3.5" fill={act.pinned ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                                </svg>
                                {act.pinned ? 'Pinned' : 'Pin'}
                              </button>
                            )}
                            {onOpenSwap && (
                              <button
                                type="button"
                                onClick={() => onOpenSwap(key, i, act)}
                                className="min-h-[36px] px-2.5 py-1 rounded-xl text-[10px] font-bold uppercase tracking-wider bg-white text-navy-700 border border-gray-200 hover:bg-navy-900 hover:text-gold-500 hover:border-navy-900 transition-all flex items-center gap-1"
                                title="Swap this stop for nearby alternatives"
                              >
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                                Swap
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-gray-300 italic">Free time</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// Action Button Component
const ActionButton: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void; active?: boolean }> = ({
  icon,
  label,
  onClick,
  active,
}) => (
  <button type="button" onClick={onClick} className="flex flex-col items-center gap-2 group min-w-[60px]">
    <div
      className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300 shadow-md ${
        active
          ? 'bg-gold-500 text-navy-900 ring-4 ring-gold-100'
          : 'bg-white text-navy-900 group-hover:bg-navy-900 group-hover:text-gold-500'
      }`}
    >
      {icon}
    </div>
    <span
      className={`text-[10px] font-bold uppercase tracking-widest transition-colors ${
        active ? 'text-navy-900' : 'text-gray-400 group-hover:text-navy-900'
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
  const [activeSection, setActiveSection] = useState('overview');

  // Day-synced map & collapsible day state
  const [openDays, setOpenDays] = useState<Record<number, boolean>>({ 0: true });
  const [syncedDayIndex, setSyncedDayIndex] = useState<number | null>(0);

  // Surgical Swap Modal state
  const [swapTarget, setSwapTarget] = useState<SwapTarget | null>(null);
  const [swapNote, setSwapNote] = useState('');
  const [swapAlternatives, setSwapAlternatives] = useState<ActivityDetail[]>([]);
  const [isLoadingSwap, setIsLoadingSwap] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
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
    setOpenDays({ 0: true });
    setSyncedDayIndex(0);
  }, [selectedOptionIndex]);

  const selectedOption: TripOption = data.options[selectedOptionIndex] || data.options[0];

  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY + 200;
      const sections = ['overview', 'daily-log', 'visual-log', 'accommodations', 'resources', 'map'];
      for (const section of sections) {
        const element = document.getElementById(section);
        if (
          element &&
          element.offsetTop <= scrollPosition &&
          element.offsetTop + element.offsetHeight > scrollPosition
        ) {
          setActiveSection(section);
          break;
        }
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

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

  // Day-synced Leaflet Map with color-coded pins and route polylines
  useEffect(() => {
    if (isStreaming) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
    if (!mapContainerRef.current || !selectedOption) return;

    const map = L.map(mapContainerRef.current).setView([0, 0], 2);
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const allMarkers: L.Layer[] = [];
    const focusedMarkers: L.Layer[] = [];

    selectedOption.schedule.forEach((day, dayIdx) => {
      const color = getDayColor(dayIdx);
      const isFocused = syncedDayIndex === null || syncedDayIndex === dayIdx;
      const dayActivities = [...(day.morning || []), ...(day.afternoon || []), ...(day.evening || [])];
      const routeLatLngs: [number, number][] = [];

      dayActivities.forEach((act, stopIdx) => {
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

        const size = isFocused ? 28 : 20;
        const opacity = isFocused ? 1 : 0.4;

        const icon = L.divIcon({
          className: 'tripgen-day-pin',
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#ffffff;border:2px solid #0a192f;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${isFocused ? 11 : 9}px;box-shadow:0 2px 6px rgba(10,25,47,0.45);opacity:${opacity};">${stopIdx + 1}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker(latLng, {
          icon,
          zIndexOffset: isFocused ? 500 + stopIdx : stopIdx,
        }).addTo(map);

        // Safe DOM popup (no innerHTML with untrusted content)
        const popupWrap = document.createElement('div');
        popupWrap.style.minWidth = '160px';

        const badge = document.createElement('div');
        badge.textContent = `${day.day} • Stop ${stopIdx + 1}`;
        badge.style.fontSize = '10px';
        badge.style.fontWeight = '700';
        badge.style.textTransform = 'uppercase';
        badge.style.letterSpacing = '0.08em';
        badge.style.color = color;
        badge.style.marginBottom = '2px';
        popupWrap.appendChild(badge);

        const titleEl = document.createElement('div');
        titleEl.textContent = act.title;
        titleEl.style.fontWeight = '700';
        titleEl.style.color = '#0a192f';
        titleEl.style.fontSize = '13px';
        popupWrap.appendChild(titleEl);

        if (act.location) {
          const locEl = document.createElement('div');
          locEl.textContent = act.location;
          locEl.style.fontSize = '11px';
          locEl.style.color = '#64748b';
          locEl.style.marginTop = '2px';
          popupWrap.appendChild(locEl);
        }

        if (typeof act.rating === 'number') {
          const ratingEl = document.createElement('div');
          ratingEl.textContent = `★ ${act.rating.toFixed(1)} ${formatRatingCount(act.userRatingCount)}`;
          ratingEl.style.fontSize = '11px';
          ratingEl.style.fontWeight = '700';
          ratingEl.style.color = '#b4941f';
          ratingEl.style.marginTop = '3px';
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
        linkEl.style.fontWeight = '700';
        linkEl.style.color = '#0a192f';
        popupWrap.appendChild(linkEl);

        marker.bindPopup(popupWrap);
        allMarkers.push(marker);
        if (isFocused) {
          focusedMarkers.push(marker);
        }
      });

      if (routeLatLngs.length >= 2) {
        L.polyline(routeLatLngs, {
          color,
          weight: isFocused ? 4 : 2,
          opacity: isFocused ? 0.9 : 0.25,
          dashArray: isFocused ? undefined : '6, 8',
          lineJoin: 'round',
        }).addTo(map);
      }
    });

    const targetMarkers =
      syncedDayIndex !== null && focusedMarkers.length > 0 ? focusedMarkers : allMarkers;

    if (targetMarkers.length > 0) {
      const group = L.featureGroup(targetMarkers);
      map.fitBounds(group.getBounds(), { padding: [45, 45], maxZoom: 15 });
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [selectedOptionIndex, data, isStreaming, syncedDayIndex, formData.destination]);

  const handleToggleDay = (dayIdx: number) => {
    setOpenDays((prev) => {
      const nextOpen = !prev[dayIdx];
      if (nextOpen) {
        setSyncedDayIndex(dayIdx);
      }
      return { ...prev, [dayIdx]: nextOpen };
    });
  };

  const handleFocusDayOnMap = (dayIdx: number) => {
    setOpenDays((prev) => ({ ...prev, [dayIdx]: true }));
    setSyncedDayIndex(dayIdx);
    scrollToSection('map');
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
      selectedOption.schedule.forEach((d) => {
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

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) {
      const offset = 120;
      const elementPosition = el.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - offset;
      window.scrollTo({ top: offsetPosition, behavior: 'smooth' });
    }
  };

  const navItems = [
    { id: 'overview', label: 'Briefing' },
    { id: 'daily-log', label: 'Course' },
    { id: 'visual-log', label: 'Sights' },
    { id: 'accommodations', label: 'Berths' },
    { id: 'resources', label: 'Intel' },
    { id: 'map', label: 'Chart' },
  ];

  const uniqueActivities = useMemo(() => {
    const allActivities: ActivityDetail[] = [];
    selectedOption.schedule.forEach((day) => {
      allActivities.push(...(day.morning || []), ...(day.afternoon || []), ...(day.evening || []));
    });
    const seen = new Set<string>();
    const deduped = allActivities.filter((act) => {
      const key = `${act.title}|${act.location}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // Prioritize activities with real photos first in Visual Highlights
    deduped.sort((a, b) => Number(Boolean(b.photoUrl)) - Number(Boolean(a.photoUrl)));
    return deduped.slice(0, 10);
  }, [selectedOption]);

  return (
    <div className="w-full max-w-6xl mx-auto pb-32 relative">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-24 left-1/2 transform -translate-x-1/2 bg-navy-900 text-white px-6 py-3 rounded-full shadow-2xl z-[70] animate-fade-in-up border border-gold-500/50 flex items-center gap-2">
          <svg className="w-5 h-5 text-gold-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path>
          </svg>
          <span className="text-xs font-bold uppercase tracking-widest">{toastMessage}</span>
        </div>
      )}

      {/* Header Row: Back Button + Options */}
      <div className="relative flex items-center justify-center mb-8 px-4">
        <button
          type="button"
          onClick={onBack}
          className="absolute left-0 text-navy-700 hover:text-gold-600 p-2 rounded-full hover:bg-white/50 transition-all z-20"
          title="Back to Planner"
        >
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
          </svg>
        </button>

        {/* Option Pills */}
        <div className="flex gap-2 md:gap-3 overflow-x-auto no-scrollbar py-2 max-w-[75%] md:max-w-none justify-start md:justify-center px-2 items-center">
          {data.options.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedOptionIndex(idx)}
              className={`whitespace-nowrap px-4 md:px-6 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all duration-300 transform hover:scale-105
                ${
                  selectedOptionIndex === idx
                    ? 'bg-navy-900 text-gold-500 shadow-lg ring-2 ring-offset-2 ring-navy-900'
                    : 'bg-white text-navy-600 hover:bg-gray-50 shadow-sm'
                }`}
            >
              Option {idx + 1}
            </button>
          ))}

          {/* Lazy Option 2 Button */}
          {data.options.length === 1 && onGenerateOption2 && (
            <button
              type="button"
              onClick={onGenerateOption2}
              disabled={isStreaming || isGeneratingOption2}
              className="whitespace-nowrap px-4 md:px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all duration-300 border-2 border-dashed border-gold-500 text-navy-900 bg-parchment-100 hover:bg-gold-500 hover:text-navy-900 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isGeneratingOption2 ? (
                <>
                  <span className="inline-block w-3 h-3 rounded-full border-2 border-navy-900 border-t-transparent animate-spin" />
                  Charting Option 2...
                </>
              ) : (
                '+ Option 2'
              )}
            </button>
          )}
        </div>
      </div>

      {/* Progressive Streaming Status Banner */}
      {isStreaming && (
        <div className="flex justify-center mb-6 animate-fade-in">
          <div className="inline-flex items-center gap-2.5 bg-navy-900/95 text-gold-500 px-5 py-2 rounded-full shadow-lg border border-gold-500/30 text-[11px] font-bold uppercase tracking-widest">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-gold-500 border-t-transparent animate-spin" />
            <span>
              {selectedOption.schedule.length === 0
                ? 'Charting Day 1...'
                : `Charting remaining days (${selectedOption.schedule.length} ready)...`}
            </span>
          </div>
        </div>
      )}

      {/* Floating Dock Nav */}
      <div className="sticky top-20 md:top-6 z-40 flex justify-center mb-10 pointer-events-none transition-[top]">
        <div className="pointer-events-auto bg-navy-900/90 backdrop-blur-md rounded-full p-1.5 shadow-2xl flex space-x-1 border border-white/10 overflow-x-auto max-w-[95vw] no-scrollbar">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className={`px-5 py-2.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all duration-300 whitespace-nowrap
                ${
                  activeSection === item.id
                    ? 'bg-gold-500 text-navy-900 shadow-md transform scale-105'
                    : 'text-gray-400 hover:text-white hover:bg-white/10'
                }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-8 animate-fade-in-up">
        {/* Overview Card */}
        <div
          id="overview"
          className="bg-white p-8 md:p-10 rounded-[2.5rem] shadow-xl border border-gray-100 text-center relative overflow-hidden group"
        >
          <div className="relative z-10">
            {/* Trip Parameter Badges */}
            <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
              {formData.legs && formData.legs.length >= 2 ? (
                formData.legs.map((leg, i) => (
                  <span
                    key={`${leg.destination}-${i}`}
                    className="px-3 py-1 rounded-full bg-navy-900 text-gold-500 text-xs font-semibold"
                  >
                    {leg.destination} · {leg.days}d
                  </span>
                ))
              ) : (
                formData.destination && (
                  <span className="px-3 py-1 rounded-full bg-navy-900 text-gold-500 text-xs font-semibold">
                    {formData.destination}
                  </span>
                )
              )}
              {formData.pace && (
                <span className="px-3 py-1 rounded-full bg-parchment-200 text-navy-800 text-xs font-semibold">
                  {formData.pace}
                </span>
              )}
              {formData.budget && (
                <span className="px-3 py-1 rounded-full bg-parchment-200 text-navy-800 text-xs font-bold">
                  {formData.budget === 'Budget' ? '$' : formData.budget === 'Luxury' ? '$$$' : '$$'}
                </span>
              )}
            </div>

            <h2 className="text-3xl md:text-5xl font-serif font-bold text-navy-900 mb-6 tracking-tight leading-tight">
              {selectedOption.tripTitle}
            </h2>
            <p className="text-base md:text-lg text-gray-600 font-sans max-w-3xl mx-auto leading-relaxed">
              {selectedOption.summary}
            </p>

            {/* Icon Action Buttons Row */}
            <div className="mt-8 flex items-center justify-center gap-6 md:gap-10">
              <ActionButton
                icon={
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"></path>
                  </svg>
                }
                label="Refine"
                onClick={() => setShowRefineModal(true)}
              />
              <ActionButton
                icon={
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"></path>
                  </svg>
                }
                label="Share"
                onClick={() => {
                  setShowShareModal(true);
                  setGeneratedLink('');
                }}
              />
              <ActionButton
                active={isSaved}
                icon={
                  <svg className="w-5 h-5" fill={isSaved ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"></path>
                  </svg>
                }
                label={isSaved ? 'Saved' : 'Save'}
                onClick={onSave}
              />
              <ActionButton
                icon={
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path>
                  </svg>
                }
                label="Export"
                onClick={handleExportExcel}
              />
            </div>

            <button
              type="button"
              onClick={onReset}
              className="mt-8 text-red-400 hover:text-red-600 text-[10px] font-bold uppercase tracking-widest opacity-60 hover:opacity-100 transition-opacity"
            >
              Reset Planner
            </button>
          </div>
          <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-gold-500/10 to-transparent rounded-bl-full -mr-16 -mt-16"></div>
        </div>

        {/* Travel Tips Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-8 rounded-[2rem] shadow-lg border border-gray-100 hover:shadow-xl transition-shadow">
            <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center text-2xl mb-4">🌤️</div>
            <h4 className="font-bold text-navy-900 mb-2">Conditions</h4>
            <p className="text-gray-600 text-sm whitespace-pre-line leading-relaxed">
              {selectedOption.travelTips.weatherExpectations}
            </p>
          </div>
          <div className="bg-white p-8 rounded-[2rem] shadow-lg border border-gray-100 hover:shadow-xl transition-shadow">
            <div className="w-12 h-12 bg-gold-100 rounded-2xl flex items-center justify-center text-2xl mb-4">💡</div>
            <h4 className="font-bold text-navy-900 mb-2">Captain&apos;s Notes</h4>
            <div className="space-y-2 text-sm text-gray-600">
              <p>
                <span className="font-bold text-navy-700">Cost:</span> {selectedOption.travelTips.typicalPricing}
              </p>
              <p>
                <span className="font-bold text-navy-700">Etiquette:</span>{' '}
                {selectedOption.travelTips.languageAndEtiquette}
              </p>
              <p>
                <span className="font-bold text-navy-700">Food:</span> {selectedOption.travelTips.foodAndDrink}
              </p>
            </div>
          </div>
        </div>

        {/* Daily Log - Collapsible & Map-Synced */}
        <div id="daily-log" className="space-y-6 scroll-mt-32">
          {selectedOption.schedule.map((day, idx) => (
            <DayCard
              key={`${day.day}-${idx}`}
              day={day}
              dayIndex={idx}
              dayColor={getDayColor(idx)}
              destination={formData.destination}
              isOpen={Boolean(openDays[idx])}
              isSyncedOnMap={syncedDayIndex === idx}
              isStreaming={isStreaming}
              onToggleOpen={() => handleToggleDay(idx)}
              onFocusOnMap={() => handleFocusDayOnMap(idx)}
              onTogglePin={
                onTogglePin
                  ? (period, actIdx) => onTogglePin(selectedOptionIndex, idx, period, actIdx)
                  : undefined
              }
              onOpenSwap={
                onReplaceActivity
                  ? (period, actIdx, act) => handleOpenSwapModal(idx, day, period, actIdx, act)
                  : undefined
              }
            />
          ))}
        </div>

        {/* Visual Highlights */}
        <div id="visual-log" className="py-6 scroll-mt-32">
          <h3 className="text-navy-900 font-serif font-bold text-2xl mb-6 ml-4">Visual Highlights</h3>
          <div className="flex overflow-x-auto snap-x snap-mandatory space-x-6 pb-8 px-4 custom-scrollbar">
            {uniqueActivities.map((act, i) => (
              <a
                key={`${act.title}-${i}`}
                href={getSafeMapsUrl(act, formData.destination)}
                target="_blank"
                rel="noreferrer"
                className="snap-center shrink-0 w-72 h-80 bg-white shadow-lg rounded-[2rem] overflow-hidden border border-gray-100 relative group"
              >
                <div className="absolute inset-0 group-hover:scale-105 transition-transform duration-500">
                  <PlacePhoto
                    photoUrl={act.photoUrl}
                    alt={act.title}
                    className="w-full h-full object-cover"
                    fallbackClassName="w-full h-full"
                  />
                </div>
                {typeof act.rating === 'number' && (
                  <div className="absolute top-4 right-4 bg-navy-900/85 backdrop-blur-sm text-gold-500 text-[11px] font-bold px-2.5 py-1 rounded-full shadow-md">
                    ★ {act.rating.toFixed(1)}
                  </div>
                )}
                <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-navy-900/95 via-navy-900/60 to-transparent pt-24">
                  <p className="font-bold text-white text-lg leading-tight">{act.title}</p>
                  <p className="text-xs text-white/75 uppercase tracking-wider mt-1">{act.location}</p>
                  {act.photoAttribution && (
                    <p className="text-[10px] text-white/50 mt-1 truncate">Photo: {act.photoAttribution}</p>
                  )}
                </div>
              </a>
            ))}
          </div>
        </div>

        {/* Accommodations */}
        <div id="accommodations" className="scroll-mt-32">
          <h3 className="text-navy-900 font-serif font-bold text-2xl mb-6 ml-4">Recommended Stays</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {selectedOption.accommodations?.map((acc, i) => (
              <div
                key={i}
                className="bg-white p-8 rounded-[2.5rem] shadow-lg border border-gray-100 hover:-translate-y-2 transition-transform duration-300"
              >
                <div className="flex justify-between items-start mb-4">
                  <span
                    className={`text-[10px] px-3 py-1 rounded-full font-bold uppercase tracking-wide
                      ${
                        acc.type === 'Budget'
                          ? 'bg-green-100 text-green-700'
                          : acc.type === 'Luxury'
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-blue-100 text-blue-700'
                      }`}
                  >
                    {acc.type}
                  </span>
                  <span className="text-xs font-bold text-gold-600">{acc.estimatedCost}</span>
                </div>
                <h4 className="font-bold text-xl text-navy-900 mb-2">{acc.name}</h4>
                <p className="text-sm text-gray-600 mb-6 leading-relaxed">{acc.description}</p>
                <a
                  href={`https://www.booking.com/searchresults.html?ss=${encodeURIComponent(acc.name + ' ' + formData.destination)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block w-full text-center py-3 rounded-xl bg-gray-50 text-navy-900 text-xs font-bold uppercase tracking-widest hover:bg-navy-900 hover:text-white transition-colors"
                >
                  Check Availability
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* Resources & Day-Synced Map */}
        <div className="grid md:grid-cols-3 gap-8">
          <div id="resources" className="md:col-span-1 bg-navy-900 text-white p-8 rounded-[2.5rem] shadow-xl">
            <h3 className="font-serif font-bold text-2xl mb-6 text-gold-500">Intel</h3>
            <div className="space-y-4">
              {selectedOption.resources?.map((res, i) => (
                <a
                  key={i}
                  href={res.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block p-4 rounded-2xl bg-white/10 hover:bg-white/20 transition-colors"
                >
                  <p className="font-bold text-sm mb-1">{res.title}</p>
                  <p className="text-[10px] uppercase tracking-widest opacity-60">{res.source}</p>
                </a>
              ))}
            </div>
          </div>

          <div
            id="map"
            className="md:col-span-2 bg-white p-4 rounded-[2.5rem] shadow-xl border border-gray-100 flex flex-col relative z-0 scroll-mt-32"
          >
            {/* Day-Synced Map Controls */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-3 px-1">
              <button
                type="button"
                onClick={() => setSyncedDayIndex(null)}
                className={`shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border ${
                  syncedDayIndex === null
                    ? 'bg-navy-900 text-gold-500 border-navy-900 shadow-sm'
                    : 'bg-parchment-100 text-navy-700 border-parchment-200 hover:border-gold-500'
                }`}
              >
                All Days
              </button>
              {selectedOption.schedule.map((day, idx) => {
                const color = getDayColor(idx);
                const active = syncedDayIndex === idx;
                return (
                  <button
                    key={`map-day-${idx}`}
                    type="button"
                    onClick={() => {
                      setSyncedDayIndex(idx);
                      setOpenDays((prev) => ({ ...prev, [idx]: true }));
                    }}
                    className={`shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border inline-flex items-center gap-2 ${
                      active
                        ? 'bg-navy-900 text-white border-navy-900 shadow-sm'
                        : 'bg-white text-navy-700 border-gray-200 hover:border-navy-900'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    {day.day}
                  </button>
                );
              })}
            </div>

            <div className="w-full h-96 md:h-[26rem] rounded-[2rem] overflow-hidden relative z-0">
              <div ref={mapContainerRef} className="w-full h-full z-0"></div>
            </div>
          </div>
        </div>
      </div>

      {/* Surgical Swap Activity Modal */}
      {swapTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-navy-900/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white p-6 md:p-8 rounded-[2rem] shadow-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto relative border border-parchment-200">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-gold-600 mb-1">
                  Surgical Swap • {swapTarget.day.day} ({swapTarget.period})
                </span>
                <h3 className="text-xl md:text-2xl font-serif font-bold text-navy-900">
                  Replace &ldquo;{swapTarget.activity.title}&rdquo;
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  📍 {swapTarget.activity.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                aria-label="Close swap modal"
                className="w-11 h-11 rounded-full bg-gray-100 hover:bg-gray-200 text-navy-900 flex items-center justify-center shrink-0 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                className="flex-1 min-h-[44px] bg-parchment-100 border border-parchment-200 focus:border-gold-500 rounded-xl px-4 py-2.5 text-sm text-navy-900 outline-none"
              />
              <button
                type="button"
                disabled={isLoadingSwap}
                onClick={() => fetchSwapAlternatives(swapTarget, swapNote)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-navy-900 text-gold-500 text-xs font-bold uppercase tracking-widest hover:bg-navy-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isLoadingSwap ? 'Scouting...' : 'Scout 3 Stops'}
              </button>
            </div>

            {/* Results */}
            {isLoadingSwap ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="w-10 h-10 rounded-full border-4 border-parchment-200 border-t-gold-500 animate-spin mb-4" />
                <p className="text-xs font-bold uppercase tracking-widest text-navy-700">
                  Scouting 3 nearby alternatives...
                </p>
              </div>
            ) : swapError ? (
              <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm text-center">
                <p className="mb-3">{swapError}</p>
                <button
                  type="button"
                  onClick={() => fetchSwapAlternatives(swapTarget, swapNote)}
                  className="px-4 py-2 rounded-xl bg-navy-900 text-gold-500 text-xs font-bold uppercase tracking-widest"
                >
                  Try Again
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {swapAlternatives.map((alt, idx) => (
                  <div
                    key={`${alt.title}-${idx}`}
                    className="rounded-2xl border border-gray-200 hover:border-gold-500 bg-parchment-100/50 p-4 transition-all flex flex-col sm:flex-row gap-4"
                  >
                    <div className="w-full sm:w-32 h-32 sm:h-auto rounded-xl overflow-hidden shrink-0 bg-navy-900 relative">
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
                          <h4 className="font-bold text-navy-900 text-base leading-snug">{alt.title}</h4>
                          {typeof alt.rating === 'number' && (
                            <span className="shrink-0 text-xs font-bold text-gold-600">
                              ★ {alt.rating.toFixed(1)} {formatRatingCount(alt.userRatingCount)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5 mb-2">📍 {alt.location}</p>
                        <p className="text-sm text-gray-600 leading-relaxed mb-3">{alt.description}</p>
                      </div>
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-gray-200/70">
                        <a
                          href={getSafeMapsUrl(alt, formData.destination)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-bold text-navy-700 hover:text-gold-600"
                        >
                          Preview on Maps ↗
                        </a>
                        <button
                          type="button"
                          onClick={() => handleSelectReplacement(alt)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-navy-900 text-gold-500 hover:bg-gold-500 hover:text-navy-900 text-xs font-bold uppercase tracking-widest transition-colors"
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
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in-up">
          <div className="bg-white p-8 rounded-[2rem] shadow-2xl max-w-md w-full relative">
            {showShareModal ? (
              <>
                <h3 className="text-2xl font-bold text-navy-900 mb-6 text-center">Share Voyage</h3>
                {isGeneratingLink ? (
                  <div className="flex flex-col items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-gold-500 mb-4"></div>
                    <p className="text-xs text-gray-500 font-bold uppercase tracking-widest">Generating Link...</p>
                  </div>
                ) : (
                  <>
                    <div className="bg-gray-100 p-3 rounded-xl text-xs text-gray-500 break-all mb-6 font-mono border border-gray-200">
                      {generatedLink}
                    </div>
                    <div className="flex justify-center gap-6 mb-8">
                      {/* Copy Link */}
                      <button
                        type="button"
                        onClick={copyShareLink}
                        className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100"
                        title="Copy Link"
                      >
                        <svg className="w-7 h-7 text-navy-900" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"></path>
                        </svg>
                      </button>

                      {/* WhatsApp */}
                      <button
                        type="button"
                        onClick={shareViaWhatsApp}
                        className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100"
                        title="Share via WhatsApp"
                      >
                        <svg className="w-8 h-8 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.008-.57-.008-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                        </svg>
                      </button>

                      {/* Facebook Messenger */}
                      <button
                        type="button"
                        onClick={shareViaMessenger}
                        className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100"
                        title="Share via Messenger"
                      >
                        <svg className="w-8 h-8 text-[#0084FF]" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 2C6.486 2 2 6.132 2 11.235c0 2.903 1.667 5.503 4.295 7.172.22.14.373.375.373.65v2.175a.69.69 0 001.07.575l2.766-1.758a.986.986 0 01.536-.157c.307.03.62.046.938.046 5.514 0 10-4.133 10-9.235C22 6.132 17.514 2 12 2zm1.26 12.355l-2.455-2.614-4.782 2.62c-.528.29-1.127-.406-.777-.905l5.05-7.203c.27-.384.79-.475 1.166-.204l2.454 1.766 4.67-2.558c.535-.292 1.134.42.775.922l-4.99 6.966a.822.822 0 01-1.11.21z" />
                        </svg>
                      </button>

                      {/* Native Share */}
                      {typeof navigator !== 'undefined' && !!navigator.share && (
                        <button
                          type="button"
                          onClick={shareViaNative}
                          className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100"
                          title="More Options"
                        >
                          <svg className="w-7 h-7 text-gray-600" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z" />
                          </svg>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowShareModal(false)}
                      className="w-full text-gray-400 font-bold text-xs uppercase tracking-widest hover:text-navy-900"
                    >
                      Close
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <h3 className="text-2xl font-bold text-navy-900 mb-2">Refine Course</h3>
                <p className="text-xs text-gray-500 mb-4">
                  Pinned stops are kept intact unless you ask to change them.
                </p>
                <textarea
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  className="w-full bg-gray-50 p-4 rounded-xl text-base mb-4 focus:ring-2 focus:ring-gold-500 outline-none"
                  placeholder="e.g. Less museums, more hiking..."
                  rows={4}
                />
                <button
                  type="button"
                  onClick={() => {
                    onRefine(refineText);
                    setShowRefineModal(false);
                    setRefineText('');
                  }}
                  className="w-full bg-navy-900 text-white py-4 rounded-xl font-bold uppercase text-xs tracking-widest mb-2"
                >
                  Regenerate
                </button>
                <button
                  type="button"
                  onClick={() => setShowRefineModal(false)}
                  className="w-full text-gray-400 font-bold text-xs uppercase tracking-widest hover:text-navy-900"
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};