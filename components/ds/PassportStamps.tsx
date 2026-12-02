import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_TACTILE } from './motion';

export interface PassportStampItem {
  destination: string;
  country: string;
  code: string;
  days: string;
  dayCount: number;
  shape: 'circle' | 'rect' | 'octagon' | 'oval';
  ink: 'persimmon' | 'matcha' | 'ink';
  rotation: number;
  photoRotation: number;
  imageUrl: string;
}

export const PASSPORT_STAMPS: PassportStampItem[] = [
  {
    destination: 'Tokyo & Kyoto',
    country: 'JAPAN',
    code: 'TYO · KYO',
    days: '7 DAYS',
    dayCount: 7,
    shape: 'circle',
    ink: 'persimmon',
    rotation: -2,
    photoRotation: 3,
    imageUrl:
      'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=400&auto=format&fit=crop',
  },
  {
    destination: 'Lisbon & Porto',
    country: 'PORTUGAL',
    code: 'LIS · OPO',
    days: '6 DAYS',
    dayCount: 6,
    shape: 'rect',
    ink: 'matcha',
    rotation: 1.8,
    photoRotation: -3,
    imageUrl:
      'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?q=80&w=400&auto=format&fit=crop',
  },
  {
    destination: 'Amalfi Coast',
    country: 'ITALY',
    code: 'NAP · AMA',
    days: '5 DAYS',
    dayCount: 5,
    shape: 'octagon',
    ink: 'ink',
    rotation: 2,
    photoRotation: -2.5,
    imageUrl:
      'https://images.unsplash.com/photo-1533104816931-20fa691ff6ca?q=80&w=400&auto=format&fit=crop',
  },
  {
    destination: 'Rome & London',
    country: 'EUROPE',
    code: 'ROM · LON',
    days: '8 DAYS',
    dayCount: 8,
    shape: 'oval',
    ink: 'matcha',
    rotation: -1.8,
    photoRotation: 2.5,
    imageUrl:
      'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=400&auto=format&fit=crop',
  },
];

const INK_STYLES = {
  persimmon: {
    border: 'border-persimmon/80',
    ring: 'border-persimmon/35',
    text: 'text-persimmon',
    bgActive: 'bg-persimmon-soft/75',
    bgIdle: 'bg-paper-card/80 hover:bg-persimmon-soft/35',
  },
  matcha: {
    border: 'border-matcha-deep/80',
    ring: 'border-matcha-deep/35',
    text: 'text-matcha-deep',
    bgActive: 'bg-acid-mint/70',
    bgIdle: 'bg-paper-card/80 hover:bg-acid-mint/35',
  },
  ink: {
    border: 'border-ink-900/75',
    ring: 'border-ink-900/30',
    text: 'text-ink-900',
    bgActive: 'bg-matcha-inset',
    bgIdle: 'bg-paper-card/80 hover:bg-matcha-inset/60',
  },
};

const StampEmblem: React.FC<{ shape: PassportStampItem['shape']; className?: string }> = ({
  shape,
  className = 'w-6 h-6',
}) => {
  if (shape === 'circle') {
    return (
      <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 9c3.5 1.2 18.5 1.2 22 0" />
        <path d="M7 14h18" />
        <path d="M10.5 10v14M21.5 10v14M16 10v4" />
      </svg>
    );
  }
  if (shape === 'rect') {
    return (
      <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="8" y="8" width="16" height="14" rx="3" />
        <path d="M8 15h16M13 8V5h6v3M11 22l-2 4M21 22l2 4M12 18.5h.01M20 18.5h.01" />
      </svg>
    );
  }
  if (shape === 'octagon') {
    return (
      <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 17a5 5 0 0 1 10 0" />
        <path d="M16 7v2M9.5 10.5l1.5 1.5M22.5 10.5 21 12" />
        <path d="M5 20.5c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0 4-1.5 4 0" />
        <path d="M7 24.5c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 24h20M8 24V12a8 8 0 0 1 16 0v12" />
      <path d="M12.5 24v-8a3.5 3.5 0 0 1 7 0v8" />
    </svg>
  );
};

interface PassportStampGridProps {
  selectedDestination: string;
  onSelect: (destination: string, dayCount: number) => void;
}

export const PassportStampGrid: React.FC<PassportStampGridProps> = ({
  selectedDestination,
  onSelect,
}) => {
  const prefersReduced = useReducedMotion();
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <div className="relative rounded-3xl border border-leaf-rule bg-paper-card/65 p-4 sm:p-5 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2 rounded-[20px] border border-dashed border-leaf-rule/70"
      />

      <div className="relative z-10 flex items-baseline justify-between gap-2 mb-3.5 px-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-muted font-semibold">
          SAMPLE ROUTES · PASSPORT
        </span>
        <span className="font-sans text-xs font-medium text-matcha-deep">
          Tap to pre-fill
        </span>
      </div>

      <div className="relative z-10 grid grid-cols-2 gap-3.5">
        {PASSPORT_STAMPS.map((stamp) => {
          const style = INK_STYLES[stamp.ink];
          const isSelected = selectedDestination === stamp.destination;
          const imgFailed = failedImages[stamp.destination];
          const radiusCls =
            stamp.shape === 'circle'
              ? 'rounded-[26px]'
              : stamp.shape === 'oval'
                ? 'rounded-[22px]'
                : 'rounded-2xl';

          return (
            <motion.button
              key={stamp.destination}
              type="button"
              onClick={() => onSelect(stamp.destination, stamp.dayCount)}
              initial={false}
              animate={
                prefersReduced
                  ? undefined
                  : {
                      rotate: isSelected ? 0 : stamp.rotation,
                      scale: isSelected ? 1.02 : 1,
                    }
              }
              whileHover={prefersReduced ? undefined : { rotate: 0, scale: 1.03 }}
              whileTap={prefersReduced ? undefined : { scale: 0.95 }}
              transition={SPRING_TACTILE}
              className={`group relative text-left p-3 sm:p-3.5 border-2 ${radiusCls} transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
                style.border
              } ${isSelected ? `${style.bgActive} shadow-md` : style.bgIdle}`}
            >
              {/* Inner double-stamp dashed ink ring */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-1 border border-dashed ${style.ring} ${
                  stamp.shape === 'circle' ? 'rounded-[20px]' : 'rounded-xl'
                }`}
              />

              <div className="relative z-10 flex flex-col justify-between min-h-[116px] gap-2.5">
                {/* Top row: Country + Days on left, Miniature Postal/Visa Photo Vignette on right */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 pt-0.5">
                    <p className={`font-mono text-[9px] uppercase tracking-[0.15em] font-semibold truncate ${style.text}`}>
                      {stamp.country}
                    </p>
                    <p className="font-mono text-[10px] text-ink-muted font-medium mt-0.5">
                      {stamp.days}
                    </p>
                  </div>

                  {/* Framed Miniature Destination Photo Vignette + Postmark Ring */}
                  <div
                    className="relative shrink-0"
                    style={
                      prefersReduced
                        ? undefined
                        : { transform: `rotate(${stamp.photoRotation}deg)` }
                    }
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden border-2 border-paper-card shadow-sm bg-matcha-inset ring-1 ring-leaf-rule">
                      {!imgFailed ? (
                        <img
                          src={stamp.imageUrl}
                          alt={stamp.destination}
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [stamp.destination]: true,
                            }))
                          }
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                          loading="lazy"
                        />
                      ) : (
                        <div className={`w-full h-full flex items-center justify-center ${style.text}`}>
                          <StampEmblem shape={stamp.shape} className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    {/* Tiny ink postmark circle kissing the bottom-left corner of the vignette */}
                    <span
                      aria-hidden="true"
                      className={`-bottom-1.5 -left-1.5 absolute w-5 h-5 rounded-full bg-paper-card border ${style.border} flex items-center justify-center shadow-xs ${style.text}`}
                    >
                      <StampEmblem shape={stamp.shape} className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* Bottom row: Destination & IATA stamp code */}
                <div className="pt-1.5 border-t border-current/15">
                  <p className="font-serif text-[15px] sm:text-[17px] text-ink-900 leading-tight font-medium">
                    {stamp.destination}
                  </p>
                  <p className={`font-mono text-[10px] uppercase tracking-[0.14em] font-semibold mt-0.5 ${style.text}`}>
                    {stamp.code}
                  </p>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
