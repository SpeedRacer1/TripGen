import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from './motion';

export interface SlidingTabItem<T extends string = string> {
  id: T;
  label: string;
  ariaLabel?: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface SlidingTabBarProps<T extends string = string> {
  items: SlidingTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  layoutId: string;
  variant?: 'rail' | 'dock' | 'segmented';
  className?: string;
}

export function SlidingTabBar<T extends string = string>({
  items,
  activeId,
  onChange,
  layoutId,
  variant = 'rail',
  className = '',
}: SlidingTabBarProps<T>) {
  const prefersReduced = useReducedMotion();

  if (variant === 'dock') {
    return (
      <div
        className={`flex items-center justify-around bg-paper-card/95 backdrop-blur-md border border-leaf-rule rounded-2xl p-1.5 shadow-[0_12px_32px_-12px_rgba(16,26,18,0.22)] ${className}`}
      >
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.ariaLabel || item.label}
              onClick={() => onChange(item.id)}
              className={`relative flex flex-col items-center justify-center min-w-[64px] min-h-[44px] px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
                isActive ? 'text-white' : 'text-ink-700 hover:text-ink-900'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  transition={prefersReduced ? { duration: 0.1 } : SPRING_SNAPPY}
                  className="absolute inset-0 rounded-xl bg-matcha-deep"
                />
              )}
              <span className="relative z-10 flex flex-col items-center gap-0.5">
                {item.icon}
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] font-semibold leading-none">
                  {item.label}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-0.5 p-1 rounded-full bg-matcha-inset border border-leaf-rule ${className}`}
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            aria-label={item.ariaLabel || item.label}
            onClick={() => onChange(item.id)}
            className={`relative inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full font-mono text-xs uppercase tracking-[0.1em] font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep ${
              isActive ? 'text-white' : 'text-ink-700 hover:text-ink-900'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={prefersReduced ? { duration: 0.1 } : SPRING_SNAPPY}
                className={`absolute inset-0 rounded-full ${
                  variant === 'segmented' ? 'bg-ink-900' : 'bg-matcha-deep'
                }`}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.5 rounded-full ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-paper-card text-ink-muted'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
