import React, { useRef } from 'react';
import { motion, useMotionValue, useSpring, useReducedMotion } from 'motion/react';
import { SPRING_TACTILE, SPRING_SNAPPY } from './motion';

interface MagneticCTAProps {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'persimmon' | 'ink' | 'matcha' | 'ghost';
  size?: 'md' | 'lg';
  className?: string;
  ariaLabel?: string;
  dataTestId?: string;
  magneticStrength?: number;
}

const VARIANT_CLASSES: Record<NonNullable<MagneticCTAProps['variant']>, string> = {
  persimmon:
    'bg-persimmon text-white hover:bg-persimmon-hover border border-persimmon shadow-[0_8px_24px_-8px_rgba(255,75,31,0.55)]',
  ink:
    'bg-ink-900 text-paper-card hover:bg-ink-700 border border-ink-900 shadow-[0_8px_24px_-10px_rgba(16,26,18,0.45)]',
  matcha:
    'bg-matcha-deep text-white hover:bg-matcha-hover border border-matcha-deep shadow-[0_8px_24px_-8px_rgba(22,101,52,0.45)]',
  ghost:
    'bg-paper-card text-ink-900 hover:bg-matcha-inset border border-leaf-rule',
};

const SIZE_CLASSES: Record<NonNullable<MagneticCTAProps['size']>, string> = {
  md: 'min-h-[44px] px-5 py-2.5 text-sm',
  lg: 'min-h-[52px] px-7 py-3.5 text-base',
};

export const MagneticCTA: React.FC<MagneticCTAProps> = ({
  children,
  onClick,
  disabled = false,
  variant = 'persimmon',
  size = 'lg',
  className = '',
  ariaLabel,
  dataTestId,
  magneticStrength = 4,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const prefersReduced = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING_TACTILE);
  const y = useSpring(rawY, SPRING_TACTILE);

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || prefersReduced || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    const relY = (e.clientY - rect.top) / rect.height - 0.5;
    rawX.set(relX * magneticStrength * 2);
    rawY.set(relY * magneticStrength * 2);
  };

  const handleMouseLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      style={prefersReduced ? undefined : { x, y }}
      whileTap={disabled || prefersReduced ? undefined : { scale: 0.97 }}
      transition={SPRING_SNAPPY}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`group relative inline-flex items-center justify-center gap-2.5 rounded-full font-sans font-semibold tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep focus-visible:ring-offset-2 focus-visible:ring-offset-cream-canvas disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
    >
      {children}
    </motion.button>
  );
};
