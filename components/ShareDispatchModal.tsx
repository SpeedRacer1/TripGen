import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { DaySchedule, TripFormData } from '../types';
import { TiltPostcard } from './ds/TiltPostcard';
import { CheckIcon, CloseIcon, CopyIcon, ShareIcon } from './ds/EditorialIcons';
import { SPRING_EDITORIAL, SPRING_SNAPPY } from './ds/motion';

interface ShareDispatchModalProps {
  tripTitle: string;
  destination: string;
  formData: TripFormData;
  schedule: DaySchedule[];
  heroPhotoUrl?: string | null;
  generatedLink: string;
  isGeneratingLink: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}

function getRouteCode(formData: TripFormData): string {
  if (formData.legs && formData.legs.length >= 2) {
    return formData.legs
      .map((l) => l.destination.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase())
      .filter(Boolean)
      .join(' → ');
  }
  const clean = (formData.destination || 'TRIP').replace(/[^a-zA-Z]/g, '');
  return (clean.slice(0, 3) || 'TRG').toUpperCase();
}

export const ShareDispatchModal: React.FC<ShareDispatchModalProps> = ({
  tripTitle,
  destination,
  formData,
  schedule,
  heroPhotoUrl,
  generatedLink,
  isGeneratingLink,
  onClose,
  onToast,
}) => {
  const prefersReduced = useReducedMotion();
  const [personalNote, setPersonalNote] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const routeCode = useMemo(() => getRouteCode(formData), [formData]);

  const stopCount = useMemo(
    () =>
      schedule.reduce(
        (acc, day) =>
          acc +
          (day.morning?.length || 0) +
          (day.afternoon?.length || 0) +
          (day.evening?.length || 0),
        0
      ),
    [schedule]
  );

  const buildSummaryText = () => {
    const header = personalNote.trim()
      ? `"${personalNote.trim()}"\n\n${tripTitle} (${destination})`
      : `${tripTitle} (${destination})`;
    const days = schedule.slice(0, 5).map((d) => {
      const lead =
        d.morning?.[0]?.title ||
        d.afternoon?.[0]?.title ||
        d.evening?.[0]?.title ||
        'Explore';
      return `• ${d.day}: ${lead}`;
    });
    return [header, ...days, '', generatedLink].join('\n');
  };

  const handleCopyLink = () => {
    if (!generatedLink) return;
    navigator.clipboard?.writeText(generatedLink).catch(() => {});
    setCopiedLink(true);
    onToast('Share link copied!');
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleCopySummary = () => {
    if (!generatedLink) return;
    navigator.clipboard?.writeText(buildSummaryText()).catch(() => {});
    setCopiedSummary(true);
    onToast('Postcard summary copied!');
    window.setTimeout(() => setCopiedSummary(false), 2200);
  };

  const shareMessage = personalNote.trim()
    ? `${personalNote.trim()} — Check out our ${destination} itinerary: ${generatedLink}`
    : `Check out this ${schedule.length}-day ${destination} itinerary on TripGen: ${generatedLink}`;

  const handleWhatsApp = () => {
    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareMessage)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleSms = () => {
    window.location.href = `sms:?&body=${encodeURIComponent(shareMessage)}`;
  };

  const handleEmail = () => {
    const subject = `${tripTitle} — TripGen Itinerary`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      buildSummaryText()
    )}`;
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: tripTitle,
          text: personalNote.trim() || `Explore this ${schedule.length}-day ${destination} itinerary`,
          url: generatedLink,
        });
      } catch {
        // User cancelled native share sheet
      }
    }
  };

  const postcardSubtitle = personalNote.trim()
    ? `“${personalNote.trim()}”`
    : `${schedule.length} days · ${stopCount} curated stops · Verified routes`;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-ink-900/65 backdrop-blur-sm"
    >
      <motion.div
        initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING_EDITORIAL}
        className="bg-paper-card rounded-3xl shadow-2xl max-w-md w-full max-h-[92vh] overflow-y-auto relative border border-leaf-rule"
      >
        {/* Top Matcha Deep Airmail Masthead */}
        <div className="bg-matcha-deep text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-acid-mint font-semibold">
              AIRMAIL DISPATCH · {routeCode}
            </p>
            <h3
              id="share-modal-title"
              data-testid="share-modal-heading"
              className="text-lg font-sans font-semibold tracking-tight text-white leading-tight mt-0.5"
            >
              Share Itinerary
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/12 border border-white/20 text-white hover:bg-white hover:text-matcha-deep flex items-center justify-center shrink-0 transition-colors"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Postcard Preview + Personal Note */}
        <div className="p-5 sm:p-6 space-y-4">
          <TiltPostcard
            title={tripTitle}
            subtitle={postcardSubtitle}
            routeStamp={destination.toUpperCase()}
            metaStamp={`${schedule.length} DAYS`}
            editionLabel="TRIPGEN POSTCARD"
            imageUrl={heroPhotoUrl || null}
          />

          <div>
            <label
              htmlFor="share-personal-note"
              className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted mb-1.5"
            >
              Optional Note for Recipient
            </label>
            <input
              id="share-personal-note"
              type="text"
              maxLength={90}
              value={personalNote}
              onChange={(e) => setPersonalNote(e.target.value)}
              placeholder="e.g. Here’s our autumn plan — let me know what you think!"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-cream-canvas border border-leaf-rule focus:border-matcha-deep focus:bg-paper-card text-sm text-ink-900 placeholder:text-ink-muted/80 outline-none transition-colors"
            />
          </div>
        </div>

        {/* Perforated Tear Line */}
        <div className="relative flex items-center" aria-hidden="true">
          <div className="w-3.5 h-6 rounded-r-full bg-ink-900/20 border-y border-r border-leaf-rule -ml-px" />
          <div className="flex-1 border-t border-dashed border-leaf-rule" />
          <div className="w-3.5 h-6 rounded-l-full bg-ink-900/20 border-y border-l border-leaf-rule -mr-px" />
        </div>

        {/* Dispatch Actions */}
        <div className="p-5 sm:p-6 pt-4 space-y-4 bg-cream-canvas/45">
          {isGeneratingLink ? (
            <div className="flex flex-col items-center justify-center py-5">
              <div className="animate-spin rounded-full h-7 w-7 border-2 border-leaf-rule border-t-persimmon mb-3" />
              <p className="font-mono text-xs text-ink-muted uppercase tracking-widest">
                Stamping dispatch link...
              </p>
            </div>
          ) : (
            <>
              {/* Monospace Link Readout */}
              <div className="bg-paper-card px-3.5 py-2.5 rounded-2xl text-[11px] text-ink-700 font-mono border border-leaf-rule truncate select-all">
                {generatedLink}
              </div>

              {/* Primary Copy Actions */}
              <div className="grid grid-cols-2 gap-2.5">
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                  transition={SPRING_SNAPPY}
                  onClick={handleCopyLink}
                  aria-label="Copy share link"
                  className="min-h-[46px] px-4 py-2.5 rounded-full bg-persimmon text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-persimmon-hover transition-colors shadow-sm"
                >
                  {copiedLink ? <CheckIcon className="w-4 h-4" /> : <CopyIcon className="w-4 h-4" />}
                  {copiedLink ? 'Copied Link' : 'Copy Link'}
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                  transition={SPRING_SNAPPY}
                  onClick={handleCopySummary}
                  aria-label="Copy editorial summary"
                  className="min-h-[46px] px-4 py-2.5 rounded-full bg-matcha-deep text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-matcha-hover transition-colors shadow-sm"
                >
                  <CheckIcon className="w-4 h-4" />
                  {copiedSummary ? 'Copied!' : 'Copy Summary'}
                </motion.button>
              </div>

              {/* Quick Send Channels */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                  SEND VIA
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleWhatsApp}
                    aria-label="Share via WhatsApp"
                    title="WhatsApp"
                    className="min-h-[44px] px-3.5 rounded-full bg-paper-card border border-leaf-rule hover:border-matcha-deep text-ink-900 font-mono text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span className="w-2 h-2 rounded-full bg-[#25D366]" aria-hidden="true" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={handleSms}
                    aria-label="Share via Messages"
                    title="Messages / SMS"
                    className="min-h-[44px] px-3.5 rounded-full bg-paper-card border border-leaf-rule hover:border-matcha-deep text-ink-900 font-mono text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    SMS
                  </button>
                  <button
                    type="button"
                    onClick={handleEmail}
                    aria-label="Share via Email"
                    title="Email"
                    className="min-h-[44px] px-3.5 rounded-full bg-paper-card border border-leaf-rule hover:border-matcha-deep text-ink-900 font-mono text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    Email
                  </button>
                  {typeof navigator !== 'undefined' && !!navigator.share && (
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      aria-label="More share options"
                      title="More options"
                      className="min-w-[44px] min-h-[44px] rounded-full bg-paper-card border border-leaf-rule hover:border-matcha-deep text-ink-900 flex items-center justify-center transition-colors"
                    >
                      <ShareIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};
