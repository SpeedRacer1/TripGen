import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SPRING_EDITORIAL } from './motion';
import { CloseIcon } from './EditorialIcons';

interface EditorialModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  kicker?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const EditorialModal: React.FC<EditorialModalProps> = ({
  isOpen,
  onClose,
  title,
  kicker,
  maxWidthClass = 'max-w-lg',
  children,
}) => {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Dialog'}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-ink-900/55 backdrop-blur-sm"
          />

          <motion.div
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
            transition={SPRING_EDITORIAL}
            className={`relative z-10 w-full ${maxWidthClass} bg-paper-card border border-leaf-rule rounded-t-3xl sm:rounded-3xl shadow-[0_24px_64px_-20px_rgba(16,26,18,0.45)] overflow-hidden max-h-[90vh] flex flex-col`}
          >
            {(title || kicker) && (
              <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-leaf-rule">
                <div className="min-w-0">
                  {kicker && (
                    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                      {kicker}
                    </p>
                  )}
                  {title && (
                    <h3 className="font-serif text-2xl text-ink-900 leading-snug mt-0.5">
                      {title}
                    </h3>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 rounded-full flex items-center justify-center text-ink-700 hover:text-ink-900 hover:bg-matcha-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>
            )}

            <div className="overflow-y-auto px-6 py-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
