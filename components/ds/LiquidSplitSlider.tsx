import React, { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from './motion';

export interface SplitBarSegment {
  label: string;
  days: number;
  color: string;
}

interface MultiCitySplitBarProps {
  segments: SplitBarSegment[];
  totalDays: number;
  onChangeSplit: (handleIdx: number, nextLeftDays: number) => void;
}

/**
 * Single unified proportional timeline bar with draggable seam handles for 2–4+ cities.
 * Automatically renders nothing when fewer than 2 cities are present.
 */
export const MultiCitySplitBar: React.FC<MultiCitySplitBarProps> = ({
  segments,
  totalDays,
  onChangeSplit,
}) => {
  const prefersReduced = useReducedMotion();
  const trackWrapRef = useRef<HTMLDivElement>(null);

  if (segments.length < 2 || totalDays < segments.length) {
    return null;
  }

  const safeTotal = Math.max(segments.length, totalDays);

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    handleIdx: number
  ) => {
    e.preventDefault();
    const targetEl = e.currentTarget;
    targetEl.setPointerCapture(e.pointerId);

    const rect = trackWrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;

    const beforeCum = segments
      .slice(0, handleIdx)
      .reduce((acc, s) => acc + Math.max(1, s.days), 0);
    const pairSum =
      Math.max(1, segments[handleIdx].days) +
      Math.max(1, segments[handleIdx + 1].days);

    const onMove = (ev: PointerEvent) => {
      const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
      const targetCum = Math.round(ratio * safeTotal);
      const nextLeft = Math.min(pairSum - 1, Math.max(1, targetCum - beforeCum));
      onChangeSplit(handleIdx, nextLeft);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    handleIdx: number
  ) => {
    const currentLeft = Math.max(1, segments[handleIdx].days);
    const pairSum = currentLeft + Math.max(1, segments[handleIdx + 1].days);

    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChangeSplit(handleIdx, Math.max(1, currentLeft - 1));
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChangeSplit(handleIdx, Math.min(pairSum - 1, currentLeft + 1));
    }
  };

  let cumulativeDays = 0;

  return (
    <div
      ref={trackWrapRef}
      className="relative h-11 flex items-center"
    >
      {/* Unified proportional split ribbon */}
      <div className="w-full h-3 rounded-full overflow-hidden bg-matcha-inset flex">
        {segments.map((seg, idx) => {
          const widthPct = (Math.max(1, seg.days) / safeTotal) * 100;
          return (
            <motion.div
              key={idx}
              className="h-full"
              style={{ backgroundColor: seg.color }}
              animate={{ width: `${widthPct}%` }}
              transition={prefersReduced ? { duration: 0.08 } : SPRING_SNAPPY}
            />
          );
        })}
      </div>

      {/* Draggable handles pinned directly on each segment seam */}
      <div className="absolute inset-0 pointer-events-none">
        {segments.slice(0, -1).map((seg, idx) => {
          cumulativeDays += Math.max(1, seg.days);
          const pct = (cumulativeDays / safeTotal) * 100;
          const nextSeg = segments[idx + 1];
          const pairSum = Math.max(1, seg.days) + Math.max(1, nextSeg.days);

          return (
            <button
              key={idx}
              type="button"
              role="slider"
              aria-label={`Balance days between ${seg.label} and ${nextSeg.label}`}
              aria-valuemin={1}
              aria-valuemax={pairSum - 1}
              aria-valuenow={Math.max(1, seg.days)}
              aria-valuetext={`${seg.label} ${seg.days} days, ${nextSeg.label} ${nextSeg.days} days`}
              onPointerDown={(e) => handlePointerDown(e, idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              style={{ left: `${pct}%`, touchAction: 'none' }}
              className="pointer-events-auto absolute top-1/2 -translate-y-1/2 -translate-x-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-ew-resize z-10 group focus:outline-none"
            >
              <span className="w-6 h-6 rounded-full bg-paper-card border-2 border-ink-900 shadow-md flex items-center justify-center gap-[2px] transition-transform group-hover:scale-110 group-active:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-matcha-deep group-focus-visible:ring-offset-1">
                <span className="w-[1.5px] h-2.5 rounded-full bg-ink-700" />
                <span className="w-[1.5px] h-2.5 rounded-full bg-ink-700" />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface LiquidSplitSliderProps {
  leftLabel: string;
  rightLabel: string;
  leftDays: number;
  rightDays: number;
  totalDays: number;
  onChangeLeftDays: (nextLeftDays: number) => void;
}

/**
 * Backwards-compatible 2-city split slider using the single unified bar.
 */
export const LiquidSplitSlider: React.FC<LiquidSplitSliderProps> = ({
  leftLabel,
  rightLabel,
  leftDays,
  rightDays,
  totalDays,
  onChangeLeftDays,
}) => {
  return (
    <div className="rounded-2xl bg-matcha-inset/70 border border-leaf-rule px-3.5 py-3 space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-matcha-deep shrink-0" />
          <span className="font-sans font-semibold text-ink-900 truncate">{leftLabel}</span>
          <span className="font-mono text-matcha-deep font-semibold shrink-0">{leftDays}d</span>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-persimmon font-semibold shrink-0">{rightDays}d</span>
          <span className="font-sans font-semibold text-ink-900 truncate">{rightLabel}</span>
          <span className="w-2.5 h-2.5 rounded-full bg-persimmon shrink-0" />
        </div>
      </div>

      <MultiCitySplitBar
        segments={[
          { label: leftLabel, days: leftDays, color: '#166534' },
          { label: rightLabel, days: rightDays, color: '#FF4B1F' },
        ]}
        totalDays={totalDays}
        onChangeSplit={(_, nextLeft) => onChangeLeftDays(nextLeft)}
      />
    </div>
  );
};
