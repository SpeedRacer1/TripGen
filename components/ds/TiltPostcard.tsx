import React, { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useReducedMotion } from 'motion/react';
import { SPRING_TACTILE } from './motion';

interface TiltPostcardProps {
  title: string;
  subtitle?: string;
  routeStamp: string;
  metaStamp: string;
  imageUrl?: string | null;
  editionLabel?: string;
  className?: string;
  onClick?: () => void;
}

export const TiltPostcard: React.FC<TiltPostcardProps> = ({
  title,
  subtitle,
  routeStamp,
  metaStamp,
  imageUrl,
  editionLabel = 'TRIPGEN DISPATCH',
  className = '',
  onClick,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const [glare, setGlare] = useState({ x: 50, y: 50, opacity: 0 });
  const [imgError, setImgError] = useState(false);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, SPRING_TACTILE);
  const rotateY = useSpring(rawRotateY, SPRING_TACTILE);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawRotateX.set((0.5 - py) * 10);
    rawRotateY.set((px - 0.5) * 10);
    setGlare({ x: px * 100, y: py * 100, opacity: 0.22 });
  };

  const handleMouseLeave = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    setGlare((g) => ({ ...g, opacity: 0 }));
  };

  return (
    <div style={{ perspective: 1000 }} className={className}>
      <motion.div
        ref={cardRef}
        onClick={onClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          prefersReduced
            ? undefined
            : { rotateX, rotateY, transformStyle: 'preserve-3d' }
        }
        whileTap={onClick && !prefersReduced ? { scale: 0.985 } : undefined}
        className={`relative overflow-hidden rounded-2xl border border-leaf-rule bg-paper-card shadow-[0_20px_48px_-24px_rgba(16,26,18,0.32)] ${
          onClick ? 'cursor-pointer' : ''
        }`}
      >
        {/* Top photo frame */}
        <div className="relative h-44 w-full bg-matcha-deep overflow-hidden">
          {imageUrl && !imgError ? (
            <img
              src={imageUrl}
              alt={title}
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-matcha-deep via-ink-900 to-ink-700 flex items-center justify-center">
              <span className="font-mono font-semibold text-4xl text-acid-mint/60 tracking-widest select-none">
                {title.slice(0, 2).toUpperCase()}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink-900/75 via-ink-900/20 to-transparent" />
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase px-2.5 py-1 rounded-full bg-paper-card/90 text-matcha-deep font-semibold backdrop-blur-sm">
              {editionLabel}
            </span>
            <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-persimmon text-white font-semibold">
              {metaStamp}
            </span>
          </div>
          <div className="absolute bottom-3 left-3.5 right-3.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-acid-mint font-medium">
              {routeStamp}
            </p>
            <h4 className="font-sans font-semibold text-xl sm:text-2xl tracking-tight text-white leading-tight mt-0.5 line-clamp-2">
              {title}
            </h4>
          </div>
        </div>

        {/* Bottom postal footer */}
        <div className="px-4 py-3 flex items-center justify-between gap-3 bg-paper-card">
          <p className="text-xs text-ink-700 line-clamp-1">
            {subtitle || 'Curated daily route · Verified places · Local notes'}
          </p>
          <span className="font-mono font-semibold uppercase tracking-[0.16em] text-xs text-matcha-deep shrink-0">
            TRIPGEN
          </span>
        </div>

        {/* Specular pointer sheen */}
        {!prefersReduced && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-200"
            style={{
              opacity: glare.opacity,
              background: `radial-gradient(circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.65), transparent 55%)`,
            }}
          />
        )}
      </motion.div>
    </div>
  );
};
