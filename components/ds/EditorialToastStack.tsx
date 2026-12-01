import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from './motion';
import { CloseIcon } from './EditorialIcons';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'success' | 'error';
}

interface EditorialToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES: Record<NonNullable<ToastItem['tone']>, string> = {
  info: 'bg-ink-900 text-paper-card border-ink-700',
  success: 'bg-matcha-deep text-white border-matcha-hover',
  error: 'bg-persimmon text-white border-persimmon-hover',
};

export const EditorialToastStack: React.FC<EditorialToastStackProps> = ({
  toasts,
  onDismiss,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 sm:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-96 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: 40, scale: 0.96 }}
            transition={SPRING_SNAPPY}
            drag={prefersReduced ? false : 'x'}
            dragConstraints={{ left: 0, right: 120 }}
            onDragEnd={(_, info) => {
              if (info.offset.x > 64) onDismiss(toast.id);
            }}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border shadow-lg ${
              TONE_STYLES[toast.tone || 'info']
            }`}
          >
            <p className="text-sm font-medium leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center hover:bg-white/15 transition-colors shrink-0"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
