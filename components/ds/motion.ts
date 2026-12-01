import type { Transition, Variants } from 'motion/react';

/**
 * TripGen Editorial Motion Physics
 * Inspired by tactile print craft + spring-engineered micro-interactions (Kobra / beUI / Airbnb).
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 34,
  mass: 0.7,
};

export const SPRING_EDITORIAL: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

export const SPRING_TACTILE: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 24,
  mass: 0.8,
};

export const EASE_EDITORIAL: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const editorialContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.04,
    },
  },
};

export const editorialItemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPRING_EDITORIAL,
  },
};
