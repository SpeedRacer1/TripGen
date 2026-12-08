import React, { useState, useEffect, useMemo } from 'react';
import { TripFormData } from '../types';

interface TripLoadingScreenProps {
  formData: TripFormData;
}

interface BackdropSlide {
  url: string;
  label: string;
  city?: string;
}

const FALLBACK_SLIDES: BackdropSlide[] = [
  {
    url: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=2070&auto=format&fit=crop',
    label: 'Discovering iconic neighborhoods',
  },
  {
    url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?q=80&w=2070&auto=format&fit=crop',
    label: 'Curating scenic routes & viewpoints',
  },
  {
    url: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?q=80&w=2144&auto=format&fit=crop',
    label: 'Pairing local favorites & stays',
  },
];

const LOADING_STAGES = [
  'Mapping neighborhoods & daily cadence',
  'Selecting verified landmarks & local favorites',
  'Pairing stays & dining to your pace',
  'Sequencing routes, ratings & travel times',
];

const EXCLUDED_IMAGE_RE =
  /\.(svg|gif|tif|tiff)$/i;
const EXCLUDED_KEYWORD_RE =
  /(flag|coat[_ ]of[_ ]arms|locator|location[_ ]map|blank[_ ]map|district[_ ]map|logo|seal|emblem|icon|diagram|chart|signature|portrait|stamp)/i;

function isUsablePhotoUrl(url?: string, width?: number, height?: number): url is string {
  if (!url || typeof url !== 'string') return false;
  if (!url.startsWith('https://')) return false;
  if (EXCLUDED_IMAGE_RE.test(url) || EXCLUDED_KEYWORD_RE.test(url)) return false;
  if (typeof width === 'number' && typeof height === 'number') {
    if (width < 600) return false;
    if (width < height * 0.85) return false; // Prefer landscape / square for full-bleed backdrop
  }
  return true;
}

function extractTargetCities(formData: TripFormData): string[] {
  if (formData.legs && formData.legs.length > 0) {
    const legCities = formData.legs
      .map((l) => l.destination?.trim())
      .filter((c): c is string => Boolean(c));
    if (legCities.length > 0) return Array.from(new Set(legCities)).slice(0, 3);
  }
  const raw = formData.destination?.trim();
  if (!raw) return [];
  const parts = raw
    .split(/\s*(?:→|->|,|&|\band\b|\/)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).slice(0, 3);
}

async function fetchCitySpotSlides(city: string, signal: AbortSignal): Promise<BackdropSlide[]> {
  const results: BackdropSlide[] = [];
  const seenUrls = new Set<string>();

  const pushSlide = (url: string | undefined, label: string, width?: number, height?: number) => {
    if (!isUsablePhotoUrl(url, width, height) || seenUrls.has(url)) return;
    seenUrls.add(url);
    results.push({ url, label, city });
  };

  // 1. Primary city hero image via Wikipedia REST summary
  try {
    const summaryRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(city)}`,
      { signal }
    );
    if (summaryRes.ok) {
      const summary = await summaryRes.json();
      const thumb = summary?.thumbnail;
      const orig = summary?.originalimage;
      // Prefer large thumbnail (~1600px) if original is huge, otherwise original
      const candidateUrl =
        orig?.source && orig?.width <= 2600 ? orig.source : thumb?.source || orig?.source;
      const w = candidateUrl === orig?.source ? orig?.width : thumb?.width;
      const h = candidateUrl === orig?.source ? orig?.height : thumb?.height;
      pushSlide(candidateUrl, summary?.title || city, w, h);
    }
  } catch {
    // Ignore abort/network errors gracefully
  }

  // 2. Top landmark/spot images in this city via Wikipedia MediaWiki search + pageimages
  try {
    const query = `${city} landmark OR temple OR park OR skyline OR cathedral OR museum`;
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=8` +
      `&prop=pageimages&piprop=thumbnail&pithumbsize=1600&format=json&origin=*`;
    const res = await fetch(searchUrl, { signal });
    if (res.ok) {
      const json = await res.json();
      const pages = Object.values(json?.query?.pages || {}) as Array<{
        title?: string;
        index?: number;
        thumbnail?: { source?: string; width?: number; height?: number };
      }>;
      pages
        .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
        .forEach((p) => {
          if (results.length >= 4) return;
          if (!p.title || EXCLUDED_KEYWORD_RE.test(p.title)) return;
          pushSlide(p.thumbnail?.source, p.title, p.thumbnail?.width, p.thumbnail?.height);
        });
    }
  } catch {
    // Ignore abort/network errors gracefully
  }

  return results;
}

function formatDateBadge(start?: string, end?: string): string {
  const parse = (s?: string) => {
    if (!s) return null;
    const m = s.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const sDate = parse(start);
  const eDate = parse(end);
  if (!sDate || !eDate) return '';
  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(sDate)} – ${fmt(eDate)}`;
}

export const TripLoadingScreen: React.FC<TripLoadingScreenProps> = ({ formData }) => {
  const cities = useMemo(() => extractTargetCities(formData), [formData]);
  const [slides, setSlides] = useState<BackdropSlide[]>(FALLBACK_SLIDES);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasDestinationPhotos, setHasDestinationPhotos] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);

  // Fetch real spot photos for the exact destination(s) being searched
  useEffect(() => {
    if (cities.length === 0) {
      setSlides(FALLBACK_SLIDES);
      setHasDestinationPhotos(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      const perCity = await Promise.all(
        cities.map((city) => fetchCitySpotSlides(city, controller.signal))
      );
      if (cancelled) return;

      // Interleave slides across cities so multi-city trips showcase all destinations
      const interleaved: BackdropSlide[] = [];
      const maxLen = Math.max(0, ...perCity.map((arr) => arr.length));
      for (let i = 0; i < maxLen; i++) {
        for (const list of perCity) {
          if (list[i]) interleaved.push(list[i]);
        }
      }

      if (interleaved.length > 0) {
        // Preload first image before swapping in for a seamless transition
        const first = interleaved[0];
        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          setSlides(interleaved.slice(0, 6));
          setActiveIndex(0);
          setHasDestinationPhotos(true);
        };
        img.onerror = () => {
          if (cancelled) return;
          if (interleaved.length > 1) {
            setSlides(interleaved.slice(1, 6));
            setActiveIndex(0);
            setHasDestinationPhotos(true);
          }
        };
        img.src = first.url;
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cities]);

  // Gently cycle destination backdrop photos every 4.5s
  useEffect(() => {
    if (slides.length <= 1) return;
    const interval = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 4500);
    return () => window.clearInterval(interval);
  }, [slides.length]);

  // Smoothly advance editorial progress checklist
  useEffect(() => {
    const interval = window.setInterval(() => {
      setStageIndex((prev) => (prev < LOADING_STAGES.length - 1 ? prev + 1 : prev));
    }, 2600);
    return () => window.clearInterval(interval);
  }, []);

  const currentSlide = slides[activeIndex] || slides[0];
  const dateRange = formatDateBadge(formData.startDate, formData.endDate);
  const destinationTitle =
    cities.length >= 2
      ? `${cities.slice(0, -1).join(', ')} & ${cities[cities.length - 1]}`
      : cities[0] || formData.destination?.trim() || '';

  const progressPercent = Math.min(94, ((stageIndex + 1) / LOADING_STAGES.length) * 88 + 6);

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-navy-900 text-white overflow-hidden select-none">
      {/* Full-bleed Destination Spot Photography Backdrop */}
      <div className="absolute inset-0 overflow-hidden">
        {slides.map((slide, idx) => {
          const isActive = idx === activeIndex;
          return (
            <div
              key={slide.url}
              className="absolute inset-0 bg-cover bg-center transition-all duration-1000 ease-out"
              style={{
                backgroundImage: `url("${slide.url}")`,
                opacity: isActive ? 1 : 0,
                transform: isActive ? 'scale(1.04)' : 'scale(1)',
                transitionProperty: 'opacity, transform',
                transitionDuration: isActive ? '900ms, 7000ms' : '900ms, 900ms',
              }}
            />
          );
        })}
        {/* Rich Editorial Vignette (keeps photography crisp while guaranteeing text contrast) */}
        <div className="absolute inset-0 bg-gradient-to-b from-navy-900/65 via-navy-900/40 to-navy-900/85" />
      </div>

      {/* Top Brand Bar */}
      <div className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6 sm:pt-8">
        <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-navy-900/45 backdrop-blur-md border border-white/15">
          <img
            src="/logo192.png?v=3"
            alt=""
            aria-hidden="true"
            className="w-5 h-5 rounded-md shrink-0 object-cover"
          />
          <span className="text-xs font-bold tracking-widest uppercase text-white/90">TripGen</span>
        </div>

        {dateRange && (
          <div className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-full bg-navy-900/45 backdrop-blur-md border border-white/15 text-xs font-medium text-white/85">
            <span>{dateRange}</span>
            {formData.pace && (
              <>
                <span className="text-white/35">·</span>
                <span>{formData.pace}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Center Frosted Glass Editorial Progress Card */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6">
        <div className="w-full max-w-lg rounded-[2rem] bg-navy-900/55 backdrop-blur-xl border border-white/15 shadow-2xl p-7 sm:p-9 space-y-6">
          {/* Trip City Badges */}
          {cities.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {formData.legs && formData.legs.length >= 2 ? (
                formData.legs.map((leg, idx) => (
                  <React.Fragment key={`${leg.destination}-${idx}`}>
                    {idx > 0 && <span className="text-gold-500 text-xs font-bold">→</span>}
                    <span className="px-3 py-1 rounded-full bg-white/12 border border-white/15 text-xs font-bold text-white">
                      {leg.destination} · {leg.days}d
                    </span>
                  </React.Fragment>
                ))
              ) : (
                <span className="px-3 py-1 rounded-full bg-white/12 border border-white/15 text-xs font-bold text-white">
                  {cities[0]}
                </span>
              )}
            </div>
          )}

          {/* Headline */}
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl sm:text-3xl font-medium text-white leading-tight tracking-tight">
              {destinationTitle
                ? `Composing your ${destinationTitle} itinerary`
                : 'Composing your itinerary'}
            </h2>
            <p className="text-xs sm:text-sm text-white/70">
              Building a day-by-day route grounded in verified places, ratings, and travel times.
            </p>
          </div>

          {/* Calm Step-by-Step Progress Checklist */}
          <div className="space-y-2.5 pt-1">
            {LOADING_STAGES.map((label, idx) => {
              const isDone = idx < stageIndex;
              const isCurrent = idx === stageIndex;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-3 text-xs sm:text-sm transition-opacity duration-300 ${
                    isDone ? 'text-white/60' : isCurrent ? 'text-white font-semibold' : 'text-white/35'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isDone
                        ? 'bg-gold-500/20 text-gold-500 border border-gold-500/40'
                        : isCurrent
                          ? 'bg-gold-500 text-navy-900'
                          : 'border border-white/20'
                    }`}
                  >
                    {isDone ? (
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : isCurrent ? (
                      <span className="w-1.5 h-1.5 rounded-full bg-navy-900" />
                    ) : null}
                  </span>
                  <span>{label}</span>
                </div>
              );
            })}
          </div>

          {/* Sleek Hairline Progress Bar */}
          <div className="space-y-2 pt-1">
            <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gold-500 transition-all duration-700 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Spot Caption Pill + Slide Dots */}
      <div className="relative z-10 flex items-center justify-between gap-4 px-6 sm:px-10 pb-6 sm:pb-8">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black/40 backdrop-blur-md border border-white/15 text-xs text-white/90 max-w-[75%] truncate">
          <span className="text-gold-500 shrink-0">📍</span>
          <span className="font-semibold truncate">{currentSlide?.label}</span>
          {hasDestinationPhotos && currentSlide?.city && currentSlide.label !== currentSlide.city && (
            <span className="text-white/60 hidden sm:inline shrink-0">· {currentSlide.city}</span>
          )}
        </div>

        {slides.length > 1 && (
          <div className="flex items-center gap-1.5 shrink-0">
            {slides.map((s, idx) => (
              <button
                key={s.url}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`View destination photo ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeIndex ? 'w-6 bg-gold-500' : 'w-1.5 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
