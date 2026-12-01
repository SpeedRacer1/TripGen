import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ExternalResource, TravelTips } from '../types';
import { CheckIcon } from './ds/EditorialIcons';
import { SPRING_EDITORIAL, SPRING_SNAPPY, SPRING_TACTILE } from './ds/motion';

interface TravelNotesSectionProps {
  travelTips?: TravelTips;
  resources?: ExternalResource[];
  destination?: string;
}

type WeatherMood = 'sunny' | 'rain' | 'snow' | 'mild';

function detectWeatherMood(text?: string): WeatherMood {
  const lower = (text || '').toLowerCase();
  if (/rain|shower|wet|drizzle|monsoon|umbrella/.test(lower)) return 'rain';
  if (/snow|freez|frost|blizzard|icy/.test(lower)) return 'snow';
  if (/sun|clear|crisp|dry|bright|warm|blue sk/.test(lower)) return 'sunny';
  return 'mild';
}

function extractTempRange(text?: string): { primary: string; secondary?: string } | null {
  if (!text) return null;
  const rangeRegex = /(\d{1,2})\s*°?\s*[CF]?\s*(?:to|–|-|~)\s*(\d{1,2})\s*°?\s*([CF])\b/gi;
  const matches = Array.from(text.matchAll(rangeRegex));
  if (matches.length > 0) {
    const first = matches[0];
    const primary = `${first[1]}–${first[2]}°${first[3].toUpperCase()}`;
    const secondaryMatch = matches.find(
      (m) => m[3].toUpperCase() !== first[3].toUpperCase()
    );
    const secondary = secondaryMatch
      ? `${secondaryMatch[1]}–${secondaryMatch[2]}°${secondaryMatch[3].toUpperCase()}`
      : undefined;
    return { primary, secondary };
  }
  const singleMatch = text.match(/(\d{1,2})\s*°\s*([CF])\b/i);
  if (singleMatch) {
    return { primary: `${singleMatch[1]}°${singleMatch[2].toUpperCase()}` };
  }
  return null;
}

function splitIntoTakeaways(text?: string): string[] {
  if (!text) return [];
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  if (normalized.includes(' · ')) {
    return normalized
      .split(' · ')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const sentences = normalized
    .split(/(?<=[.!?])\s+(?=[A-Z0-9$¥€£])/)
    .map((s) => s.trim())
    .filter(Boolean);

  return sentences.length > 0 ? sentences : [normalized];
}

function extractPriceChips(text?: string): string[] {
  if (!text) return [];
  const matches = text.match(
    /~?[$¥€£]\s?\d[\d,]*(?:\s*[–-]\s*[$¥€£]?\d[\d,]*)?(?:\s*(?:USD|EUR|JPY|GBP|pp|\/day))?/g
  );
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.trim()))).slice(0, 3);
}

function toTagCode(destination?: string): string {
  if (!destination) return 'TRG';
  const cleaned = destination
    .split(/[,&→/-]/)[0]
    ?.replace(/[^a-zA-Z]/g, '')
    .trim();
  if (!cleaned) return 'TRG';
  return cleaned.slice(0, 3).toUpperCase();
}

/** Decorative airline baggage-claim micro-barcode */
const BaggageBarcode: React.FC<{ dark?: boolean; className?: string }> = ({
  dark = false,
  className = '',
}) => {
  const widths = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 2];
  return (
    <div
      className={`flex items-stretch gap-[2px] h-5 select-none ${className}`}
      aria-hidden="true"
    >
      {widths.map((w, idx) => (
        <span
          key={idx}
          className={dark ? 'bg-acid-mint/50 rounded-[0.5px]' : 'bg-ink-900/75 rounded-[0.5px]'}
          style={{ width: `${w}px` }}
        />
      ))}
    </div>
  );
};

/** Reinforced baggage tag punch-hole eyelet + flanking claim numbers */
const BaggageTagCrown: React.FC<{
  tagNumber: string;
  tagLabel: string;
  variant: 'matcha' | 'persimmon' | 'ink';
}> = ({ tagNumber, tagLabel, variant }) => {
  const styles = {
    matcha: {
      band: 'bg-matcha-deep text-white',
      label: 'text-acid-mint',
      eyeletRing: 'ring-white/30 border-acid-mint/70',
    },
    persimmon: {
      band: 'bg-persimmon text-white',
      label: 'text-white/90',
      eyeletRing: 'ring-white/30 border-white/80',
    },
    ink: {
      band: 'bg-ink-900 text-paper-card border-b border-white/10',
      label: 'text-acid-mint',
      eyeletRing: 'ring-acid-mint/25 border-acid-mint/60',
    },
  }[variant];

  return (
    <div className={`${styles.band} px-5 pt-3.5 pb-3 relative`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${styles.label}`}>
          {tagNumber}
        </span>

        {/* Center Reinforced Luggage Eyelet */}
        <div
          className={`w-5 h-5 rounded-full bg-cream-canvas border-2 ring-4 ${styles.eyeletRing} shadow-inner shrink-0`}
          aria-hidden="true"
        />

        <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${styles.label}`}>
          {tagLabel}
        </span>
      </div>
    </div>
  );
};

const AnimatedWeatherEmblem: React.FC<{ mood: WeatherMood }> = ({ mood }) => {
  const prefersReduced = useReducedMotion();

  if (mood === 'rain') {
    return (
      <div className="relative w-12 h-12 flex items-center justify-center shrink-0" aria-hidden="true">
        <div className="absolute inset-0 rounded-2xl bg-acid-mint/70 border border-leaf-rule" />
        <svg className="relative w-7 h-7 text-matcha-deep" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8.5 16.5h11a3.5 3.5 0 0 0 .5-6.96A5.5 5.5 0 0 0 9.3 8.1 3.8 3.8 0 0 0 8.5 16.5Z" />
          {[0, 1, 2].map((i) => (
            <motion.line
              key={i}
              x1={10 + i * 4}
              y1={19}
              x2={9 + i * 4}
              y2={23}
              animate={prefersReduced ? undefined : { y: [0, 2.5, 0], opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.35, ease: 'easeInOut' }}
            />
          ))}
        </svg>
      </div>
    );
  }

  if (mood === 'snow') {
    return (
      <div className="relative w-12 h-12 flex items-center justify-center shrink-0" aria-hidden="true">
        <motion.div
          className="absolute inset-0 rounded-2xl bg-acid-mint/70 border border-leaf-rule"
          animate={prefersReduced ? undefined : { scale: [1, 1.05, 1] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.svg
          className="relative w-7 h-7 text-matcha-deep"
          viewBox="0 0 28 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          animate={prefersReduced ? undefined : { rotate: 360 }}
          transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
        >
          <path d="M14 4v20M4 14h20M6.9 6.9l14.2 14.2M21.1 6.9 6.9 21.1" />
          <circle cx="14" cy="14" r="2.2" fill="currentColor" />
        </motion.svg>
      </div>
    );
  }

  return (
    <div className="relative w-12 h-12 flex items-center justify-center shrink-0" aria-hidden="true">
      <motion.div
        className="absolute inset-0 rounded-2xl bg-persimmon-soft/85 border border-persimmon/20"
        animate={prefersReduced ? undefined : { scale: [1, 1.06, 1], opacity: [0.82, 1, 0.82] }}
        transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.svg
        className="relative w-7 h-7 text-persimmon"
        viewBox="0 0 28 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        animate={prefersReduced ? undefined : { rotate: 360 }}
        transition={{ duration: 34, repeat: Infinity, ease: 'linear' }}
      >
        <circle cx="14" cy="14" r="4.5" />
        <path d="M14 3.5v2.8M14 21.7v2.8M3.5 14h2.8M21.7 14h2.8M6.6 6.6l2 2M19.4 19.4l2 2M21.4 6.6l-2 2M8.6 19.4l-2 2" />
      </motion.svg>
    </div>
  );
};

interface NoteTab {
  id: 'cost' | 'etiquette' | 'food' | 'tip';
  label: string;
  eyebrow: string;
  content: string;
  accent: 'matcha' | 'persimmon';
}

export const TravelNotesSection: React.FC<TravelNotesSectionProps> = ({
  travelTips,
  resources = [],
  destination,
}) => {
  const prefersReduced = useReducedMotion();
  const [packedItems, setPackedItems] = useState<Record<number, boolean>>({});
  const [activeNoteId, setActiveNoteId] = useState<NoteTab['id']>('cost');

  const tagCode = useMemo(() => toTagCode(destination), [destination]);
  const weatherText = travelTips?.weatherExpectations || '';
  const weatherMood = useMemo(() => detectWeatherMood(weatherText), [weatherText]);
  const tempRange = useMemo(() => extractTempRange(weatherText), [weatherText]);
  const weatherTakeaways = useMemo(() => splitIntoTakeaways(weatherText), [weatherText]);
  const packingList = useMemo(
    () => (travelTips?.whatToPack || []).slice(0, 6),
    [travelTips?.whatToPack]
  );

  const packedCount = useMemo(
    () => packingList.filter((_, idx) => Boolean(packedItems[idx])).length,
    [packingList, packedItems]
  );

  const noteTabs = useMemo<NoteTab[]>(() => {
    const items: NoteTab[] = [];
    if (travelTips?.typicalPricing) {
      items.push({
        id: 'cost',
        label: 'Cost',
        eyebrow: 'DAILY BUDGET & RATES',
        content: travelTips.typicalPricing,
        accent: 'matcha',
      });
    }
    if (travelTips?.languageAndEtiquette) {
      items.push({
        id: 'etiquette',
        label: 'Etiquette',
        eyebrow: 'LOCAL CUSTOMS',
        content: travelTips.languageAndEtiquette,
        accent: 'persimmon',
      });
    }
    if (travelTips?.foodAndDrink) {
      items.push({
        id: 'food',
        label: 'Food',
        eyebrow: 'WHAT TO ORDER',
        content: travelTips.foodAndDrink,
        accent: 'persimmon',
      });
    }
    if (travelTips?.moneySavingTips) {
      items.push({
        id: 'tip',
        label: 'Tip',
        eyebrow: 'INSIDER SHORTCUTS',
        content: travelTips.moneySavingTips,
        accent: 'matcha',
      });
    }
    return items;
  }, [travelTips]);

  const activeTabIndex = Math.max(
    0,
    noteTabs.findIndex((t) => t.id === activeNoteId)
  );
  const activeTab = noteTabs[activeTabIndex] || noteTabs[0];
  const activeTakeaways = useMemo(
    () => splitIntoTakeaways(activeTab?.content),
    [activeTab?.content]
  );
  const priceChips = useMemo(
    () => (activeTab?.id === 'cost' ? extractPriceChips(activeTab.content) : []),
    [activeTab]
  );

  const togglePacked = (idx: number) => {
    setPackedItems((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const stepNote = (delta: number) => {
    if (noteTabs.length <= 1) return;
    const nextIdx = (activeTabIndex + delta + noteTabs.length) % noteTabs.length;
    setActiveNoteId(noteTabs[nextIdx].id);
  };

  return (
    <section id="essentials" className="space-y-4 pt-6 border-t border-leaf-rule scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-matcha-deep">
            Before You Go · Baggage Tags
          </span>
          <h2 className="font-sans text-2xl font-semibold tracking-tight text-ink-900">
            Travel Notes &amp; Guides
          </h2>
        </div>
        <span className="font-mono text-[11px] text-ink-muted hidden sm:inline">
          Tap packing tags to check off · Flip local notes
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* ============================================================= */}
        {/* TAG 01: WEATHER & PACKING BAGGAGE TAG (MATCHA)                */}
        {/* ============================================================= */}
        <motion.div
          whileHover={prefersReduced ? undefined : { y: -3 }}
          transition={SPRING_TACTILE}
          className="lg:col-span-4 bg-paper-card border border-leaf-rule rounded-[1.75rem] overflow-hidden flex flex-col shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)]"
        >
          <BaggageTagCrown tagNumber={`TAG 01 · ${tagCode}`} tagLabel="CLIMATE" variant="matcha" />

          {/* Weather Readout Body */}
          <div className="p-5 bg-gradient-to-b from-cream-canvas/70 to-paper-card space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                  CONDITIONS
                </span>
                {tempRange ? (
                  <div className="flex items-baseline gap-2 mt-0.5 flex-wrap">
                    <span className="font-mono text-2xl font-semibold tracking-tight text-ink-900">
                      {tempRange.primary}
                    </span>
                    {tempRange.secondary && (
                      <span className="font-mono text-xs text-ink-muted">
                        ({tempRange.secondary})
                      </span>
                    )}
                  </div>
                ) : (
                  <h3 className="font-sans text-lg font-semibold text-ink-900 mt-0.5">
                    Seasonal Conditions
                  </h3>
                )}
              </div>

              <AnimatedWeatherEmblem mood={weatherMood} />
            </div>

            {weatherTakeaways.length > 0 && (
              <div className="space-y-1 text-xs sm:text-[13px] text-ink-700 leading-relaxed">
                <p className="font-medium text-ink-900">{weatherTakeaways[0]}</p>
                {weatherTakeaways.length > 1 && (
                  <p className="text-ink-muted">{weatherTakeaways.slice(1).join(' ')}</p>
                )}
              </div>
            )}
          </div>

          {/* Perforated Claim-Stub Tear Line */}
          <div className="relative flex items-center" aria-hidden="true">
            <div className="w-3.5 h-6 rounded-r-full bg-cream-canvas border-y border-r border-leaf-rule -ml-px" />
            <div className="flex-1 border-t border-dashed border-leaf-rule" />
            <div className="w-3.5 h-6 rounded-l-full bg-cream-canvas border-y border-l border-leaf-rule -mr-px" />
          </div>

          {/* Interactive Packing Checklist + Claim Barcode Stub */}
          <div className="p-5 pt-4 flex-1 flex flex-col justify-between gap-4 bg-paper-card">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                  CARRY-ON CHECKLIST
                </span>
                {packingList.length > 0 && (
                  <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-acid-mint text-matcha-deep">
                    {packedCount}/{packingList.length} READY
                  </span>
                )}
              </div>

              {packingList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {packingList.map((item, idx) => {
                    const isChecked = Boolean(packedItems[idx]);
                    return (
                      <motion.button
                        key={`${item}-${idx}`}
                        type="button"
                        onClick={() => togglePacked(idx)}
                        whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        aria-pressed={isChecked}
                        className={`min-h-[44px] px-3 py-2 rounded-2xl border text-left text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                          isChecked
                            ? 'bg-acid-mint/70 border-matcha-deep/50 text-matcha-deep'
                            : 'bg-cream-canvas/80 border-leaf-rule text-ink-900 hover:border-matcha-deep'
                        }`}
                      >
                        <motion.span
                          animate={
                            prefersReduced
                              ? undefined
                              : { scale: isChecked ? [0.85, 1.12, 1] : 1 }
                          }
                          transition={SPRING_SNAPPY}
                          className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                            isChecked
                              ? 'bg-matcha-deep border-matcha-deep text-white'
                              : 'bg-paper-card border-leaf-rule text-transparent'
                          }`}
                        >
                          <CheckIcon className="w-3 h-3" />
                        </motion.span>
                        <span className={isChecked ? 'line-through opacity-80' : ''}>
                          {item}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-muted italic">
                  Pack light layers suited to the season.
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-dashed border-leaf-rule flex items-center justify-between gap-3">
              <BaggageBarcode />
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                SEQ {tagCode}-01
              </span>
            </div>
          </div>
        </motion.div>

        {/* ============================================================= */}
        {/* TAG 02: PRIORITY LOCAL NOTES BAGGAGE TAG (PERSIMMON)          */}
        {/* ============================================================= */}
        <motion.div
          whileHover={prefersReduced ? undefined : { y: -3 }}
          transition={SPRING_TACTILE}
          className="lg:col-span-5 bg-paper-card border border-leaf-rule rounded-[1.75rem] overflow-hidden flex flex-col justify-between shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)]"
        >
          <BaggageTagCrown
            tagNumber={`TAG 02 · ${tagCode}`}
            tagLabel="PRIORITY NOTES"
            variant="persimmon"
          />

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Tab Strip */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="font-sans text-lg font-semibold text-ink-900 leading-tight">
                  Local Notes
                </h3>

                {noteTabs.length > 0 && (
                  <div
                    role="tablist"
                    aria-label="Local notes categories"
                    className="inline-flex items-center p-1 rounded-full bg-cream-canvas border border-leaf-rule self-start sm:self-auto overflow-x-auto no-scrollbar max-w-full"
                  >
                    {noteTabs.map((tab) => {
                      const isActive = tab.id === activeTab?.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setActiveNoteId(tab.id)}
                          className={`relative min-h-[44px] px-3 py-1.5 rounded-full font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                            isActive ? 'text-white' : 'text-ink-muted hover:text-ink-900'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="local-notes-active-pill"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-full bg-matcha-deep shadow-sm"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Animated Field Slips */}
              {activeTab ? (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab.id}
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    transition={SPRING_EDITORIAL}
                    className="space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-dashed border-leaf-rule">
                      <span
                        className={`font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${
                          activeTab.accent === 'persimmon'
                            ? 'text-persimmon'
                            : 'text-matcha-deep'
                        }`}
                      >
                        {activeTab.eyebrow}
                      </span>
                      {priceChips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {priceChips.map((chip, idx) => (
                            <span
                              key={`${chip}-${idx}`}
                              className="font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-acid-mint text-matcha-deep border border-leaf-rule"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <ul className="space-y-2.5">
                      {activeTakeaways.map((line, idx) => (
                        <motion.li
                          key={`${activeTab.id}-${idx}`}
                          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: -4 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            ...SPRING_EDITORIAL,
                            delay: prefersReduced ? 0 : idx * 0.045,
                          }}
                          className="flex items-start gap-3 p-3 rounded-2xl bg-cream-canvas/75 border border-leaf-rule/75"
                        >
                          <span className="font-mono text-[10px] font-semibold text-matcha-deep bg-acid-mint/80 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                            0{idx + 1}
                          </span>
                          <p className="text-xs sm:text-sm text-ink-900 leading-relaxed">
                            {line}
                          </p>
                        </motion.li>
                      ))}
                    </ul>
                  </motion.div>
                </AnimatePresence>
              ) : (
                <p className="text-sm text-ink-muted italic">
                  No local notes attached to this itinerary.
                </p>
              )}
            </div>

            {/* Perforated Claim-Stub Footer */}
            {noteTabs.length > 1 && (
              <div className="pt-3 border-t border-dashed border-leaf-rule flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <BaggageBarcode />
                  <span className="font-mono text-[10px] text-ink-muted uppercase tracking-wider">
                    SLIP 0{activeTabIndex + 1}/0{noteTabs.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepNote(-1)}
                    aria-label="Previous local note"
                    className="min-w-[44px] min-h-[44px] rounded-full bg-cream-canvas border border-leaf-rule text-ink-900 hover:border-matcha-deep hover:bg-matcha-inset/60 flex items-center justify-center text-sm font-semibold transition-colors"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => stepNote(1)}
                    aria-label="Next local note"
                    className="min-w-[44px] min-h-[44px] rounded-full bg-cream-canvas border border-leaf-rule text-ink-900 hover:border-matcha-deep hover:bg-matcha-inset/60 flex items-center justify-center text-sm font-semibold transition-colors"
                  >
                    ›
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>

        {/* ============================================================= */}
        {/* TAG 03: FURTHER READING CLAIM TAG (DARK INK)                  */}
        {/* ============================================================= */}
        <motion.div
          id="resources"
          whileHover={prefersReduced ? undefined : { y: -3 }}
          transition={SPRING_TACTILE}
          className="lg:col-span-3 bg-ink-900 text-paper-card rounded-[1.75rem] overflow-hidden scroll-mt-24 flex flex-col justify-between shadow-[0_14px_34px_-22px_rgba(16,26,18,0.28)]"
        >
          <BaggageTagCrown tagNumber={`TAG 03`} tagLabel="VETTED" variant="ink" />

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <h3 className="font-sans font-semibold text-lg text-acid-mint">Further Reading</h3>
              <div className="space-y-2.5">
                {resources.length > 0 ? (
                  resources.map((res, i) => (
                    <motion.a
                      key={i}
                      href={res.url}
                      target="_blank"
                      rel="noreferrer"
                      whileHover={prefersReduced ? undefined : { y: -2 }}
                      transition={SPRING_TACTILE}
                      className="group block p-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/5 hover:border-acid-mint/30 transition-colors"
                    >
                      <p className="font-semibold text-xs leading-snug text-white group-hover:text-acid-mint transition-colors">
                        {res.title}
                      </p>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-acid-mint/90 mt-1">
                        {res.source} ↗
                      </p>
                    </motion.a>
                  ))
                ) : (
                  <p className="text-xs text-white/65 italic">No external guides attached.</p>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-dashed border-white/15 flex items-center justify-between gap-2">
              <BaggageBarcode dark />
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/55">
                {tagCode}-03
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
