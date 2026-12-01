import React, { useState } from 'react';
import { motion } from 'motion/react';
import { MagneticCTA } from './MagneticCTA';
import { SlidingTabBar } from './SlidingTabBar';
import { FilterChipGroup } from './FilterChipGroup';
import { LiquidSplitSlider } from './LiquidSplitSlider';
import { TiltPostcard } from './TiltPostcard';
import { EditorialModal } from './EditorialModal';
import { EditorialToastStack, type ToastItem } from './EditorialToastStack';
import { ShimmerFolio } from './ShimmerFolio';
import {
  ArrowRightIcon,
  CalendarIcon,
  CameraIcon,
  CheckIcon,
  CopyIcon,
  MapIcon,
  PinIcon,
  ShareIcon,
  SparkIcon,
  SunIcon,
  TrainIcon,
} from './EditorialIcons';
import { editorialContainerVariants, editorialItemVariants } from './motion';

interface DesignSystemShowcaseProps {
  onExit: () => void;
}

const SWATCHES = [
  { name: 'cream-canvas', hex: '#F6F8F2', cls: 'bg-cream-canvas text-ink-900', role: 'Editorial ground' },
  { name: 'paper-card', hex: '#FFFFFF', cls: 'bg-paper-card text-ink-900', role: 'Folio surface' },
  { name: 'matcha-inset', hex: '#E8EFE2', cls: 'bg-matcha-inset text-ink-900', role: 'Recessed rails' },
  { name: 'leaf-rule', hex: '#CAD8C0', cls: 'bg-leaf-rule text-ink-900', role: '1px hairlines' },
  { name: 'ink-900', hex: '#101A12', cls: 'bg-ink-900 text-white', role: 'Primary ink (18:1)' },
  { name: 'ink-700', hex: '#28382B', cls: 'bg-ink-700 text-white', role: 'Body copy (12:1)' },
  { name: 'ink-muted', hex: '#4E6152', cls: 'bg-ink-muted text-white', role: 'Metadata (6.5:1)' },
  { name: 'persimmon', hex: '#FF4B1F', cls: 'bg-persimmon text-white', role: 'Primary CTA & pins' },
  { name: 'matcha-deep', hex: '#166534', cls: 'bg-matcha-deep text-white', role: 'Active nav & routes' },
  { name: 'acid-mint', hex: '#D7F5DF', cls: 'bg-acid-mint text-matcha-deep', role: 'Editorial badges' },
];

export const DesignSystemShowcase: React.FC<DesignSystemShowcaseProps> = ({ onExit }) => {
  const [navTab, setNavTab] = useState<'plan' | 'trips' | 'journal'>('plan');
  const [pace, setPace] = useState<'relaxed' | 'balanced' | 'packed'>('balanced');
  const [tokyoDays, setTokyoDays] = useState(4);
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = (message: string, tone: ToastItem['tone'] = 'success') => {
    const id = String(Date.now());
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  return (
    <div className="min-h-screen bg-cream-canvas text-ink-900 pb-20">
      {/* Top Specimen Masthead */}
      <header className="sticky top-0 z-30 bg-cream-canvas/90 backdrop-blur-md border-b border-leaf-rule">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <span className="font-serif italic text-2xl text-ink-900 tracking-tight">
              TripGen
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] px-2.5 py-0.5 rounded-full bg-acid-mint text-matcha-deep font-semibold">
              DESIGN SYSTEM · SPECIMEN 01
            </span>
          </div>
          <MagneticCTA variant="ink" size="md" onClick={onExit}>
            Back to App
            <ArrowRightIcon className="w-4 h-4" />
          </MagneticCTA>
        </div>
      </header>

      <motion.main
        variants={editorialContainerVariants}
        initial="hidden"
        animate="visible"
        className="max-w-6xl mx-auto px-4 sm:px-8 pt-10 space-y-12"
      >
        {/* Hero Editorial Intro */}
        <motion.section variants={editorialItemVariants} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end border-b border-leaf-rule pb-10">
          <div className="lg:col-span-7 space-y-4">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-matcha-deep font-semibold">
              MATCHA &amp; PERSIMMON · TACTILE EDITORIAL SYSTEM
            </p>
            <h1 className="font-serif text-4xl sm:text-6xl leading-[1.03] tracking-tight text-ink-900">
              Travel craft, <span className="italic text-persimmon">not</span> another AI form.
            </h1>
            <p className="text-base sm:text-lg text-ink-700 max-w-xl leading-relaxed">
              Optical-size <span className="font-serif italic">Newsreader</span> display headlines paired with crisp <span className="font-semibold">Instrument Sans</span> spatial UI and tabular <span className="font-mono text-sm">IBM Plex Mono</span> cartography — driven by spring physics.
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap gap-3 lg:justify-end">
            <MagneticCTA
              variant="persimmon"
              onClick={() => pushToast('Saved to your Travel Folio', 'success')}
            >
              Generate Itinerary
              <ArrowRightIcon className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </MagneticCTA>
            <MagneticCTA variant="ghost" onClick={() => setModalOpen(true)}>
              <ShareIcon className="w-4 h-4" />
              Preview Modal
            </MagneticCTA>
          </div>
        </motion.section>

        {/* Color Tokens */}
        <motion.section variants={editorialItemVariants} className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-leaf-rule pb-2">
            <h2 className="font-serif text-2xl text-ink-900">01 · Color Architecture</h2>
            <span className="font-mono text-xs text-ink-muted">AA / AAA VERIFIED</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {SWATCHES.map((s) => (
              <div
                key={s.name}
                className="rounded-2xl overflow-hidden border border-leaf-rule bg-paper-card"
              >
                <div className={`h-16 p-2.5 flex items-end justify-between ${s.cls}`}>
                  <span className="font-mono text-[11px] font-semibold">{s.hex}</span>
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-semibold text-ink-900">{s.name}</p>
                  <p className="text-[11px] text-ink-muted">{s.role}</p>
                </div>
              </div>
            ))}
          </div>
        </motion.section>

        {/* Interactive Motion Primitives */}
        <motion.section variants={editorialItemVariants} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-6">
            <div className="flex items-baseline justify-between border-b border-leaf-rule pb-2">
              <h2 className="font-serif text-2xl text-ink-900">02 · Tactile Controls &amp; Motion</h2>
              <span className="font-mono text-xs text-ink-muted">SPRING PHYSICS</span>
            </div>

            <div className="rounded-3xl bg-paper-card border border-leaf-rule p-6 space-y-6">
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  SlidingTabBar (shared layoutId)
                </p>
                <SlidingTabBar
                  layoutId="ds-demo-tabs"
                  activeId={navTab}
                  onChange={setNavTab}
                  items={[
                    { id: 'plan', label: 'Plan', icon: <SparkIcon className="w-4 h-4" /> },
                    { id: 'trips', label: 'My Trips', badge: 3, icon: <MapIcon className="w-4 h-4" /> },
                    { id: 'journal', label: 'Journal', icon: <CalendarIcon className="w-4 h-4" /> },
                  ]}
                />
              </div>

              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  FilterChipGroup (&gt;= 44px touch targets)
                </p>
                <FilterChipGroup
                  ariaLabel="Travel pace"
                  value={pace}
                  onChange={setPace}
                  options={[
                    { value: 'relaxed', label: 'Slow & Unhurried', hint: '2–3 stops/day' },
                    { value: 'balanced', label: 'Editorial Rhythm', hint: '4 stops/day' },
                    { value: 'packed', label: 'Full Immersion', hint: '6 stops/day' },
                  ]}
                />
              </div>

              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  LiquidSplitSlider (multi-city balance)
                </p>
                <LiquidSplitSlider
                  leftLabel="Tokyo"
                  rightLabel="Kyoto"
                  leftDays={tokyoDays}
                  rightDays={7 - tokyoDays}
                  totalDays={7}
                  onChangeLeftDays={setTokyoDays}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <MagneticCTA
                  variant="matcha"
                  size="md"
                  onClick={() => {
                    setCopied(true);
                    pushToast('Editorial summary copied to clipboard', 'info');
                    setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  {copied ? <CheckIcon className="w-4 h-4" /> : <CopyIcon className="w-4 h-4" />}
                  {copied ? 'Copied Summary' : 'Copy Editorial Summary'}
                </MagneticCTA>
                <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-matcha-inset border border-leaf-rule text-matcha-deep">
                  <SunIcon className="w-4 h-4" />
                  <CameraIcon className="w-4 h-4" />
                  <TrainIcon className="w-4 h-4" />
                  <PinIcon className="w-4 h-4 text-persimmon" />
                  <span className="font-mono text-[11px] text-ink-700 ml-1">1.65px Editorial Icons</span>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-baseline justify-between border-b border-leaf-rule pb-2">
              <h2 className="font-serif text-2xl text-ink-900">03 · 3D Tilt Postcard</h2>
              <span className="font-mono text-xs text-ink-muted">HOVER TO TILT</span>
            </div>

            <TiltPostcard
              title="Autumn in Tokyo & Kyoto"
              subtitle="7 days · Verified cafés, lantern alleys & Shinkansen rhythm"
              routeStamp="TOKYO → KYOTO"
              metaStamp="7 DAYS"
              imageUrl="https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1080&auto=format&fit=crop"
            />

            <ShimmerFolio dayNumber={2} />
          </div>
        </motion.section>
      </motion.main>

      <EditorialModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        kicker="POSTCARD DISPATCH"
        title="Share Your Itinerary"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-700 leading-relaxed">
            Press <kbd className="font-mono text-xs px-1.5 py-0.5 rounded bg-matcha-inset border border-leaf-rule">Esc</kbd> or tap outside to dismiss cleanly.
          </p>
          <MagneticCTA variant="persimmon" className="w-full" onClick={() => setModalOpen(false)}>
            Done
          </MagneticCTA>
        </div>
      </EditorialModal>

      <EditorialToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
};
