import React from 'react';

interface ShimmerFolioProps {
  dayNumber: number;
  label?: string;
}

export const ShimmerFolio: React.FC<ShimmerFolioProps> = ({
  dayNumber,
  label = 'Composing stops & walking cadence...',
}) => {
  return (
    <div
      aria-busy="true"
      aria-label={`Composing Day ${dayNumber}`}
      className="rounded-3xl bg-paper-card border border-leaf-rule p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-acid-mint text-matcha-deep font-mono text-xs font-semibold">
            D{dayNumber}
          </span>
          <div className="space-y-1.5">
            <div className="h-5 w-44 rounded-full editorial-shimmer" />
            <p className="font-mono text-[11px] text-ink-muted">{label}</p>
          </div>
        </div>
        <div className="h-6 w-20 rounded-full editorial-shimmer hidden sm:block" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-leaf-rule/70 p-3.5 flex gap-3 items-center bg-cream-canvas/50"
          >
            <div className="w-16 h-16 rounded-xl editorial-shimmer shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-20 rounded-full editorial-shimmer" />
              <div className="h-4 w-3/4 rounded-full editorial-shimmer" />
              <div className="h-3 w-1/2 rounded-full editorial-shimmer" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
