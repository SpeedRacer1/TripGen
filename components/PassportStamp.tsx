import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PassportStampData, StampLandmark } from '../utils/passportStamps';

interface PassportStampProps {
  stamp: PassportStampData;
  index?: number;
  compact?: boolean;
  interactive?: boolean;
  onSelect?: (stamp: PassportStampData) => void;
}

const LandmarkGlyph: React.FC<{ landmark: StampLandmark; color: string }> = ({
  landmark,
  color,
}) => {
  const strokeProps = {
    stroke: color,
    fill: 'none',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (landmark) {
    case 'torii':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <path {...strokeProps} d="M3 6c5 1.8 17 1.8 22 0M5 10h18M9 7v14M19 7v14M14 7v3" />
        </svg>
      );
    case 'pagoda':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <path
            {...strokeProps}
            d="M14 3v2M9 8h10l-1.5-3h-7L9 8zM7 13h14l-2-3H9l-2 3zM5 18h18l-2-3H7l-2 3zM9 18v3M19 18v3"
          />
        </svg>
      );
    case 'tram':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <rect {...strokeProps} x="6" y="6" width="16" height="12" rx="3" />
          <path {...strokeProps} d="M10 3h8M14 3v3M6 12h16M10 18l-1.5 3M18 18l1.5 3" />
        </svg>
      );
    case 'arch':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <path
            {...strokeProps}
            d="M4 20h20M6 20V9a8 8 0 0 1 16 0v11M11 20v-5a3 3 0 0 1 6 0v5M6 12h16"
          />
        </svg>
      );
    case 'tower':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <path
            {...strokeProps}
            d="M14 3v3M12 6h4l3 14H9l3-14zM10.5 13h7M11.5 20a2.5 2.5 0 0 1 5 0"
          />
        </svg>
      );
    case 'mountain':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <path {...strokeProps} d="M3 19l7-11 4.5 6 3.5-4.5L25 19H3zM8 11.5l2 1.5 2-1.2" />
        </svg>
      );
    case 'palm':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <path
            {...strokeProps}
            d="M14 21c0-6 1-10 3-13M17 8c-3-3-7-2-9 0M17 8c-2-4-5-5-7-4M17 8c3-3 6-2 8 0M17 8c3-1 5 2 5 4"
          />
        </svg>
      );
    case 'sun':
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <circle {...strokeProps} cx="14" cy="12" r="4" />
          <path
            {...strokeProps}
            d="M14 3v3M14 18v3M5 12h3M20 12h3M7.5 5.5l2.2 2.2M18.3 16.3l2.2 2.2M20.5 5.5l-2.2 2.2M9.7 16.3l-2.2 2.2"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" aria-hidden="true">
          <circle {...strokeProps} cx="14" cy="12" r="8" />
          <ellipse {...strokeProps} cx="14" cy="12" rx="3.5" ry="8" />
          <path {...strokeProps} d="M6 12h16" />
        </svg>
      );
  }
};

export const PassportStamp: React.FC<PassportStampProps> = ({
  stamp,
  index = 0,
  compact = false,
  interactive = true,
  onSelect,
}) => {
  const prefersReduced = useReducedMotion();

  const motionProps = interactive
    ? {
        initial: prefersReduced
          ? { opacity: 1, scale: 1, rotate: stamp.tilt }
          : { opacity: 0, scale: 1.45, rotate: stamp.tilt - 10 },
        animate: { opacity: 0.94, scale: 1, rotate: stamp.tilt },
        transition: prefersReduced
          ? { duration: 0.01 }
          : {
              type: 'spring' as const,
              stiffness: 340,
              damping: 22,
              delay: Math.min(index * 0.06, 0.36),
            },
        whileHover: prefersReduced ? undefined : { scale: 1.07, rotate: 0, opacity: 1 },
        whileTap: prefersReduced ? undefined : { scale: 0.96 },
      }
    : {
        initial: { opacity: 1, scale: 1, rotate: 0 },
        animate: { opacity: 1, scale: 1, rotate: 0 },
      };

  const baseClass =
    'relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-persimmon focus-visible:ring-offset-2 transition-shadow hover:drop-shadow-[0_6px_12px_rgba(16,26,18,0.12)]';

  const handleClick = () => {
    if (interactive && onSelect) onSelect(stamp);
  };

  const ariaLabel = `${stamp.city} passport stamp — ${stamp.title}`;

  if (stamp.shape === 'circle') {
    const size = compact ? 102 : 114;
    return (
      <motion.button
        type="button"
        onClick={handleClick}
        disabled={!interactive}
        aria-label={ariaLabel}
        {...motionProps}
        className={`${baseClass} flex flex-col items-center justify-center rounded-full p-2`}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          border: `2px solid ${stamp.color}`,
          color: stamp.color,
          backgroundColor: 'rgba(255,255,255,0.62)',
        }}
      >
        <span
          className="absolute inset-[4px] rounded-full border border-dashed pointer-events-none"
          style={{ borderColor: stamp.color, opacity: 0.55 }}
          aria-hidden="true"
        />
        <span className="font-mono text-[9px] font-bold tracking-[0.14em] uppercase opacity-80 max-w-[78px] truncate">
          {stamp.country}
        </span>
        <div className="my-0.5">
          <LandmarkGlyph landmark={stamp.landmark} color={stamp.color} />
        </div>
        <span className="font-mono text-sm font-bold tracking-[0.12em] leading-none">
          {stamp.code}
        </span>
        <span className="font-mono text-[8.5px] font-semibold tracking-wider mt-1 opacity-75">
          {stamp.dateLabel}
        </span>
      </motion.button>
    );
  }

  if (stamp.shape === 'rect') {
    return (
      <motion.button
        type="button"
        onClick={handleClick}
        disabled={!interactive}
        aria-label={ariaLabel}
        {...motionProps}
        className={`${baseClass} flex flex-col justify-between rounded-xl px-3 py-2 text-left`}
        style={{
          width: compact ? '118px' : '130px',
          minHeight: compact ? '82px' : '90px',
          border: `2px solid ${stamp.color}`,
          color: stamp.color,
          backgroundColor: 'rgba(255,255,255,0.62)',
        }}
      >
        <span
          className="absolute inset-[3px] rounded-lg border pointer-events-none"
          style={{ borderColor: stamp.color, opacity: 0.35 }}
          aria-hidden="true"
        />
        <div
          className="flex items-center justify-between gap-1 border-b pb-1"
          style={{ borderColor: `${stamp.color}40` }}
        >
          <span className="font-mono text-[9px] font-bold tracking-widest uppercase truncate">
            {stamp.country}
          </span>
          <span className="font-mono text-[9px] font-bold shrink-0">{stamp.days}D</span>
        </div>
        <div className="flex items-center justify-between gap-2 my-1">
          <span className="font-mono text-base font-bold tracking-[0.12em] leading-none">
            {stamp.code}
          </span>
          <LandmarkGlyph landmark={stamp.landmark} color={stamp.color} />
        </div>
        <div className="flex items-center justify-between font-mono text-[8.5px] font-semibold opacity-80">
          <span>{stamp.dateLabel}</span>
          <span aria-hidden="true">✈</span>
        </div>
      </motion.button>
    );
  }

  if (stamp.shape === 'oval') {
    return (
      <motion.button
        type="button"
        onClick={handleClick}
        disabled={!interactive}
        aria-label={ariaLabel}
        {...motionProps}
        className={`${baseClass} flex flex-col items-center justify-center rounded-full px-3 py-2`}
        style={{
          width: compact ? '122px' : '134px',
          height: compact ? '84px' : '92px',
          border: `3px double ${stamp.color}`,
          color: stamp.color,
          backgroundColor: 'rgba(255,255,255,0.62)',
        }}
      >
        <span className="font-mono text-[8.5px] font-bold tracking-[0.16em] uppercase opacity-80 max-w-[96px] truncate">
          ★ {stamp.country} ★
        </span>
        <div className="flex items-center gap-1.5 my-0.5">
          <LandmarkGlyph landmark={stamp.landmark} color={stamp.color} />
          <span className="font-mono text-sm font-bold tracking-[0.12em]">{stamp.code}</span>
        </div>
        <span className="font-mono text-[8.5px] font-semibold tracking-wider opacity-80">
          {stamp.dateLabel}
        </span>
      </motion.button>
    );
  }

  if (stamp.shape === 'dashed') {
    return (
      <motion.button
        type="button"
        onClick={handleClick}
        disabled={!interactive}
        aria-label={ariaLabel}
        {...motionProps}
        className={`${baseClass} flex flex-col items-center justify-center rounded-2xl px-3 py-2`}
        style={{
          width: compact ? '114px' : '124px',
          minHeight: compact ? '88px' : '96px',
          border: `2px dashed ${stamp.color}`,
          color: stamp.color,
          backgroundColor: 'rgba(255,255,255,0.62)',
        }}
      >
        <span
          className="font-mono text-[8.5px] font-bold uppercase tracking-[0.14em] px-1.5 py-0.5 rounded max-w-[94px] truncate"
          style={{ backgroundColor: `${stamp.color}18` }}
        >
          {stamp.country}
        </span>
        <div className="my-1">
          <LandmarkGlyph landmark={stamp.landmark} color={stamp.color} />
        </div>
        <span className="font-mono text-xs font-bold tracking-[0.1em] leading-none max-w-[94px] truncate">
          {stamp.city.toUpperCase()}
        </span>
        <span className="font-mono text-[8.5px] font-semibold opacity-75 mt-1">
          {stamp.dateLabel}
        </span>
      </motion.button>
    );
  }

  // Chamfered customs stamp
  return (
    <motion.button
      type="button"
      onClick={handleClick}
      disabled={!interactive}
      aria-label={ariaLabel}
      {...motionProps}
      className={`${baseClass} flex flex-col items-center justify-center px-3 py-2`}
      style={{
        width: compact ? '112px' : '122px',
        minHeight: compact ? '88px' : '96px',
        border: `2px solid ${stamp.color}`,
        borderRadius: '18px 4px 18px 4px',
        color: stamp.color,
        backgroundColor: 'rgba(255,255,255,0.62)',
      }}
    >
      <span className="font-mono text-[8.5px] font-bold tracking-[0.15em] uppercase opacity-80 max-w-[90px] truncate">
        {stamp.country}
      </span>
      <div className="my-0.5">
        <LandmarkGlyph landmark={stamp.landmark} color={stamp.color} />
      </div>
      <span className="font-mono text-sm font-bold tracking-[0.14em] leading-none">
        {stamp.code}
      </span>
      <span className="font-mono text-[8.5px] font-semibold mt-1 opacity-75">
        {stamp.dateLabel}
      </span>
    </motion.button>
  );
};
