import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_TACTILE } from './motion';

export interface PassportStampItem {
  destination: string;
  country: string;
  code: string;
  days: string;
  shape: 'circle' | 'rect' | 'octagon' | 'oval';
  ink: 'persimmon' | 'matcha' | 'ink';
  rotation: number;
}

export const PASSPORT_STAMPS: PassportStampItem[] = [
  {
    destination: 'Tokyo & Kyoto',
    country: 'JAPAN',
    code: 'TYO · KYO',
    days: '7 DAYS',
    shape: 'circle',
    ink: 'persimmon',
    rotation: -2.5,
  },
  {
    destination: 'Lisbon & Porto',
    country: 'PORTUGAL',
    code: 'LIS · OPO',
    days: '6 DAYS',
    shape: 'rect',
    ink: 'matcha',
    rotation: 2,
  },
  {
    destination: 'Amalfi Coast',
    country: 'ITALY',
    code: 'NAP · AMA',
    days: '5 DAYS',
    shape: 'octagon',
    ink: 'ink',
    rotation: 2.5,
  },
  {
    destination: 'Rome & London',
    country: 'EUROPE',
    code: 'ROM · LON',
    days: '8 DAYS',
    shape: 'oval',
    ink: 'matcha',
    rotation: -2,
  },
];

const INK_STYLES = {
  persimmon: {
    border: 'border-persimmon/80',
    ring: 'border-persimmon/35',
    text: 'text-persimmon',
    bgActive: 'bg-persimmon-soft/75',
    bgIdle: 'bg-paper-card/70 hover:bg-persimmon-soft/35',
  },
  matcha: {
    border: 'border-matcha-deep/80',
    ring: 'border-matcha-deep/35',
    text: 'text-matcha-deep',
    bgActive: 'bg-acid-mint/70',
    bgIdle: 'bg-paper-card/70 hover:bg-acid-mint/35',
  },
  ink: {
    border: 'border-ink-900/75',
    ring: 'border-ink-900/30',
    text: 'text-ink-900',
    bgActive: 'bg-matcha-inset',
    bgIdle: 'bg-paper-card/70 hover:bg-matcha-inset/60',
  },
};

const StampEmblem: React.FC<{ shape: PassportStampItem['shape']; className?: string }> = ({
  shape,
  className = 'w-7 h-7',
}) => {
  if (shape === 'circle') {
    // Minimalist Torii gate for Japan
    return (
      <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 9c3.5 1.2 18.5 1.2 22 0" />
        <path d="M7 14h18" />
        <path d="M10.5 10v14M21.5 10v14M16 10v4" />
      </svg>
    );
  }
  if (shape === 'rect') {
    // Minimalist Lisbon tram / archway
    return (
      <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="8" y="8" width="16" height="14" rx="3" />
        <path d="M8 15h16M13 8V5h6v3M11 22l-2 4M21 22l2 4M12 18.5h.01M20 18.5h.01" />
      </svg>
    );
  }
  if (shape === 'octagon') {
    // Minimalist Mediterranean sun & sea waves for Amalfi
    return (
      <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 17a5 5 0 0 1 10 0" />
        <path d="M16 7v2M9.5 10.5l1.5 1.5M22.5 10.5 21 12" />
        <path d="M5 20.5c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0 4-1.5 4 0" />
        <path d="M7 24.5c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0" />
      </svg>
    );
  }
  // Minimalist European arch / colonnade for Rome & London
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 24h20M8 24V12a8 8 0 0 1 16 0v12" />
      <path d="M12.5 24v-8a3.5 3.5 0 0 1 7 0v8" />
    </svg>
  );
};

interface PassportStampGridProps {
  selectedDestination: string;
  onSelect: (destination: string) => void;
}

export const PassportStampGrid: React.FC<PassportStampGridProps> = ({
  selectedDestination,
  onSelect,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative rounded-3xl border border-leaf-rule bg-paper-card/65 p-4 sm:p-5 overflow-hidden">
      {/* Subtle passport-page security hairline watermark */}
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
          const radiusCls =
            stamp.shape === 'circle'
              ? 'rounded-[28px]'
              : stamp.shape === 'oval'
                ? 'rounded-[24px]'
                : 'rounded-2xl';

          return (
            <motion.button
              key={stamp.destination}
              type="button"
              onClick={() => onSelect(stamp.destination)}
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
              className={`group relative text-left p-3.5 border-2 ${radiusCls} transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
                style.border
              } ${isSelected ? `${style.bgActive} shadow-md` : style.bgIdle}`}
            >
              {/* Inner double-stamp ink border */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-1 border border-dashed ${style.ring} ${
                  stamp.shape === 'circle' ? 'rounded-[22px]' : 'rounded-xl'
                }`}
              />

              <div className="relative z-10 flex flex-col justify-between min-h-[104px] gap-2">
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <p className={`font-mono text-[9px] uppercase tracking-[0.16em] font-semibold ${style.text}`}>
                      {stamp.country}
                    </p>
                    <p className="font-mono text-[10px] text-ink-muted font-medium">
                      {stamp.days}
                    </p>
                  </div>
                  <span className={`${style.text} opacity-90`}>
                    <StampEmblem shape={stamp.shape} className="w-7 h-7" />
                  </span>
                </div>

                <div className="pt-1 border-t border-current/15">
                  <p className="font-serif text-base sm:text-[17px] text-ink-900 leading-tight font-medium">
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
