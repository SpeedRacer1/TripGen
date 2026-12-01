import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from './motion';

export interface FilterChipOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

interface FilterChipGroupProps<T extends string = string> {
  options: FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  accent?: 'matcha' | 'persimmon' | 'ink';
  className?: string;
}

const ACTIVE_MAP = {
  matcha: 'bg-matcha-deep text-white border-matcha-deep',
  persimmon: 'bg-persimmon text-white border-persimmon',
  ink: 'bg-ink-900 text-white border-ink-900',
};

export function FilterChipGroup<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  accent = 'matcha',
  className = '',
}: FilterChipGroupProps<T>) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`flex flex-wrap gap-2 ${className}`}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <motion.button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            whileTap={prefersReduced ? undefined : { scale: 0.96 }}
            transition={SPRING_SNAPPY}
            className={`min-h-[44px] px-4 py-2 rounded-full border text-sm font-medium transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep focus-visible:ring-offset-1 ${
              selected
                ? ACTIVE_MAP[accent]
                : 'bg-paper-card text-ink-700 border-leaf-rule hover:border-ink-muted hover:bg-matcha-inset/60'
            }`}
          >
            <span>{opt.label}</span>
            {opt.hint && (
              <span
                className={`font-mono text-[11px] ${
                  selected ? 'text-white/80' : 'text-ink-muted'
                }`}
              >
                {opt.hint}
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
