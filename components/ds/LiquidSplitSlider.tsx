import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from './motion';

interface LiquidSplitSliderProps {
  leftLabel: string;
  rightLabel: string;
  leftDays: number;
  rightDays: number;
  totalDays: number;
  onChangeLeftDays: (nextLeftDays: number) => void;
}

export const LiquidSplitSlider: React.FC<LiquidSplitSliderProps> = ({
  leftLabel,
  rightLabel,
  leftDays,
  rightDays,
  totalDays,
  onChangeLeftDays,
}) => {
  const prefersReduced = useReducedMotion();
  const minLeft = 1;
  const maxLeft = Math.max(1, totalDays - 1);
  const leftPct = Math.round((leftDays / Math.max(1, totalDays)) * 100);
  const rightPct = 100 - leftPct;

  return (
    <div className="rounded-2xl bg-matcha-inset/70 border border-leaf-rule p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-matcha-deep shrink-0" />
          <span className="font-sans font-semibold text-ink-900 truncate">{leftLabel}</span>
          <span className="font-mono text-matcha-deep font-semibold shrink-0">
            {leftDays}d
          </span>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-persimmon font-semibold shrink-0">
            {rightDays}d
          </span>
          <span className="font-sans font-semibold text-ink-900 truncate">{rightLabel}</span>
          <span className="w-2.5 h-2.5 rounded-full bg-persimmon shrink-0" />
        </div>
      </div>

      {/* Proportional visual ribbon */}
      <div className="relative h-3 w-full rounded-full overflow-hidden bg-paper-card border border-leaf-rule flex">
        <motion.div
          className="h-full bg-matcha-deep"
          animate={{ width: `${leftPct}%` }}
          transition={prefersReduced ? { duration: 0.1 } : SPRING_SNAPPY}
        />
        <motion.div
          className="h-full bg-persimmon"
          animate={{ width: `${rightPct}%` }}
          transition={prefersReduced ? { duration: 0.1 } : SPRING_SNAPPY}
        />
      </div>

      {/* Native accessible range slider styled cleanly */}
      <input
        type="range"
        min={minLeft}
        max={maxLeft}
        value={leftDays}
        aria-label={`Balance days between ${leftLabel} and ${rightLabel}`}
        onChange={(e) => onChangeLeftDays(Number(e.target.value))}
        className="w-full h-2 accent-persimmon cursor-pointer"
      />
    </div>
  );
};
