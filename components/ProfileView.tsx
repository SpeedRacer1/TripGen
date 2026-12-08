import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SavedTrip, User, UserSettings } from '../types';
import { buildPassportMrz, buildPassportStamp, PassportStampData } from '../utils/passportStamps';
import { PassportStamp } from './PassportStamp';
import { CheckIcon, SparkIcon } from './ds/EditorialIcons';
import { SPRING_SNAPPY, SPRING_TACTILE } from './ds/motion';

export type AuthPromptReason = 'save' | 'trip_two' | 'claim' | null;

interface ProfileViewProps {
  currentUser: User | null;
  savedTrips: SavedTrip[];
  savedTripsCount: number;
  journalsCount: number;
  memoriesCount: number;
  onOpenTrip: (trip: SavedTrip) => void;
  onPlanNew: () => void;
  authInput: { email: string; password: string };
  setAuthInput: (next: { email: string; password: string }) => void;
  authError: string | null;
  authSuccess: string | null;
  authLoading: boolean;
  onLogin: () => void;
  onRegister: () => void;
  onGoogleLogin: () => void;
  onForgotPassword: () => void;
  onSignOut: () => void;
  userSettings: UserSettings;
  setUserSettings: (next: UserSettings) => void;
  onSavePreferences: () => void;
  authPromptReason?: AuthPromptReason;
  pendingSaveAfterAuth?: boolean;
  pendingTripDestination?: string | null;
}

const TASTE_CHIPS = [
  'Vegetarian',
  'Vegan',
  'Gluten-Free',
  'Halal',
  'Specialty coffee',
  'Boutique hotels',
  'Scenic rail',
  'Hidden gems',
  'Walkable neighborhoods',
  'Local street food',
  'Architecture & galleries',
  'Slow mornings',
];

const STAMPS_PER_PAGE = 6;

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  savedTrips,
  savedTripsCount,
  journalsCount,
  memoriesCount,
  onOpenTrip,
  onPlanNew,
  authInput,
  setAuthInput,
  authError,
  authSuccess,
  authLoading,
  onLogin,
  onRegister,
  onGoogleLogin,
  onForgotPassword,
  onSignOut,
  userSettings,
  setUserSettings,
  onSavePreferences,
  authPromptReason = null,
  pendingSaveAfterAuth = false,
  pendingTripDestination = null,
}) => {
  const prefersReduced = useReducedMotion();
  const [selectedStamp, setSelectedStamp] = useState<PassportStampData | null>(null);
  const [stampPage, setStampPage] = useState(0);

  const initials = currentUser?.displayName
    ? currentUser.displayName.slice(0, 2).toUpperCase()
    : currentUser?.email
    ? currentUser.email.slice(0, 2).toUpperCase()
    : 'TG';

  const passportCode = currentUser?.uid
    ? `TRG-${currentUser.uid.slice(0, 6).toUpperCase()}`
    : 'TRG-GUEST';

  const stamps = useMemo(
    () => savedTrips.map((trip, idx) => buildPassportStamp(trip, idx)),
    [savedTrips]
  );

  const totalPages = Math.max(1, Math.ceil(stamps.length / STAMPS_PER_PAGE));
  const safePage = Math.min(stampPage, totalPages - 1);
  const visibleStamps = stamps.slice(
    safePage * STAMPS_PER_PAGE,
    safePage * STAMPS_PER_PAGE + STAMPS_PER_PAGE
  );

  const [mrzLine1, mrzLine2] = useMemo(
    () => buildPassportMrz(currentUser, passportCode, savedTripsCount),
    [currentUser, passportCode, savedTripsCount]
  );

  useEffect(() => {
    if (!selectedStamp) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedStamp(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedStamp]);

  const hasChip = (chip: string) =>
    userSettings.defaultPreferences.toLowerCase().includes(chip.toLowerCase());

  const toggleTasteChip = (chip: string) => {
    const current = userSettings.defaultPreferences.trim();
    if (hasChip(chip)) {
      const cleaned = current
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s.toLowerCase() !== chip.toLowerCase())
        .join(', ');
      setUserSettings({ ...userSettings, defaultPreferences: cleaned });
    } else {
      const next = current ? `${current}, ${chip}` : chip;
      setUserSettings({ ...userSettings, defaultPreferences: next });
    }
  };

  return (
    <div className="max-w-4xl mx-auto animate-fade-in-up space-y-6">
      {/* Page Header */}
      <div className="border-b border-leaf-rule pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl sm:text-4xl font-sans font-semibold tracking-tight text-ink-900">
            {currentUser ? 'Traveler Passport' : 'Profile'}
          </h2>
        </div>

        {currentUser && (
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-5 py-2 rounded-full bg-paper-card border border-leaf-rule hover:border-persimmon hover:text-persimmon font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-900 transition-colors self-start sm:self-auto shrink-0"
          >
            Sign Out
          </button>
        )}
      </div>

      {/* 1. OPEN TWO-PAGE PASSPORT SPREAD (OR ACCESS CARD WHEN SIGNED OUT) */}
      <div className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)] overflow-hidden">
        {/* Unified Matcha Deep Masthead */}
        <div className="bg-matcha-deep text-white px-5 sm:px-7 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-acid-mint shrink-0" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-acid-mint truncate">
              {currentUser
                ? 'PASSPORT'
                : authPromptReason === 'save'
                ? 'SAVE & CONTINUE'
                : authPromptReason === 'trip_two'
                ? 'FREE BETA ACCOUNT'
                : authPromptReason === 'claim'
                ? 'CLAIM SHARED TRIP'
                : 'SIGN IN'}
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2.5 py-1 rounded-full bg-white/15 text-white shrink-0">
            {currentUser ? passportCode : 'FREE ACCOUNT'}
          </span>
        </div>

        {!currentUser ? (
          <div className="p-6 sm:p-8 space-y-5">
            {pendingSaveAfterAuth && (
              <div className="rounded-2xl bg-acid-mint/75 border border-matcha-deep/20 px-4 py-3 text-xs sm:text-sm text-matcha-deep font-medium flex items-center gap-2">
                <CheckIcon className="w-4 h-4 shrink-0" />
                <span>
                  {pendingTripDestination
                    ? `Your ${pendingTripDestination} itinerary will be saved automatically as soon as you sign in.`
                    : 'Your active itinerary will be saved automatically as soon as you sign in.'}
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-sans font-semibold tracking-tight text-ink-900">
                {authPromptReason === 'save' && pendingTripDestination
                  ? `Save your ${pendingTripDestination} itinerary`
                  : authPromptReason === 'save'
                  ? 'Save your itinerary'
                  : authPromptReason === 'trip_two'
                  ? 'Unlock unlimited trips — free in beta'
                  : authPromptReason === 'claim'
                  ? 'Claim & customize this shared trip'
                  : 'Save routes, share links & plan your next trip'}
              </h3>
              <p className="text-xs sm:text-sm text-ink-700 leading-relaxed">
                {authPromptReason === 'save'
                  ? 'Sign in free and we will keep this route in your account so you can come back, share live links, and plan trip #2.'
                  : authPromptReason === 'trip_two'
                  ? 'Save your itineraries, share live links with travel companions, and plan your next getaway — free during Early Beta.'
                  : authPromptReason === 'claim'
                  ? 'Sign in free to save a copy to your account, pin favorites, and swap stops.'
                  : 'Free in Early Beta. Keep your itineraries synced across devices, share live links, and carry your travel tastes into every trip.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-3.5">
                <p className="font-semibold text-ink-900">Save routes</p>
                <p className="text-ink-muted mt-0.5">Synced across web &amp; phone</p>
              </div>
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-3.5">
                <p className="font-semibold text-ink-900">Share live links</p>
                <p className="text-ink-muted mt-0.5">Send cards to co-travelers</p>
              </div>
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-3.5">
                <p className="font-semibold text-ink-900">Plan trip #2+</p>
                <p className="text-ink-muted mt-0.5">Free during Early Beta</p>
              </div>
            </div>

            {authError && (
              <div className="bg-persimmon-soft border border-persimmon/30 px-4 py-3 rounded-2xl text-xs sm:text-sm text-ink-900">
                {authError}
              </div>
            )}
            {authSuccess && (
              <div className="bg-acid-mint border border-leaf-rule px-4 py-3 rounded-2xl text-xs sm:text-sm text-matcha-deep font-medium">
                {authSuccess}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="profile-email"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="profile-email"
                  type="email"
                  placeholder="you@example.com"
                  aria-label="Email address"
                  className="w-full min-h-[48px] bg-cream-canvas border border-leaf-rule focus:border-matcha-deep focus:bg-paper-card px-4 py-3 rounded-2xl text-sm text-ink-900 placeholder:text-ink-muted/75 outline-none transition-colors"
                  value={authInput.email}
                  onChange={(e) => setAuthInput({ ...authInput, email: e.target.value })}
                />
              </div>

              <div>
                <label
                  htmlFor="profile-password"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted mb-1.5"
                >
                  Password
                </label>
                <input
                  id="profile-password"
                  type="password"
                  placeholder="Enter password (6+ characters for new accounts)"
                  aria-label="Password"
                  className="w-full min-h-[48px] bg-cream-canvas border border-leaf-rule focus:border-matcha-deep focus:bg-paper-card px-4 py-3 rounded-2xl text-sm text-ink-900 placeholder:text-ink-muted/75 outline-none transition-colors"
                  value={authInput.password}
                  onChange={(e) => setAuthInput({ ...authInput, password: e.target.value })}
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                  transition={SPRING_SNAPPY}
                  onClick={onLogin}
                  disabled={authLoading}
                  className="flex-1 min-h-[48px] bg-persimmon hover:bg-persimmon-hover text-white py-3 rounded-full font-semibold text-sm transition-colors shadow-sm disabled:opacity-50"
                >
                  {authLoading ? 'Signing in...' : 'Sign In'}
                </motion.button>
                <button
                  type="button"
                  onClick={onRegister}
                  disabled={authLoading}
                  className="flex-1 min-h-[48px] bg-cream-canvas border border-leaf-rule hover:border-matcha-deep text-ink-900 py-3 rounded-full font-semibold text-sm transition-colors disabled:opacity-50"
                >
                  {authLoading ? 'Please wait...' : 'Create Account'}
                </button>
              </div>

              <div className="relative flex items-center py-1" aria-hidden="true">
                <div className="flex-1 border-t border-dashed border-leaf-rule" />
                <span className="px-3 font-mono text-[10px] uppercase tracking-widest text-ink-muted">
                  OR
                </span>
                <div className="flex-1 border-t border-dashed border-leaf-rule" />
              </div>

              <button
                type="button"
                onClick={onGoogleLogin}
                disabled={authLoading}
                className="w-full min-h-[48px] bg-paper-card border border-leaf-rule hover:border-matcha-deep text-ink-900 py-3 rounded-full font-semibold text-sm flex items-center justify-center gap-3 transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Continue with Google
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={onForgotPassword}
                  className="min-h-[44px] px-3 font-mono text-[11px] uppercase tracking-wider text-ink-muted hover:text-matcha-deep transition-colors"
                  disabled={authLoading}
                >
                  Forgot Password?
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 relative">
            {/* Subtle Center Spine Crease on Desktop */}
            <div
              className="hidden md:block absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-7 passport-spine pointer-events-none z-10"
              aria-hidden="true"
            />

            {/* LEFT PAGE: BIO DATA + MRZ */}
            <div className="passport-guilloche p-5 sm:p-7 flex flex-col justify-between gap-5 border-b md:border-b-0 md:border-r border-leaf-rule">
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-leaf-rule/80 pb-2.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-matcha-deep">
                    IDENTITY
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                    PAGE 01
                  </span>
                </div>

                {/* Portrait Monogram + Fields */}
                <div className="flex items-start gap-4">
                  <div className="w-[74px] h-[90px] rounded-2xl bg-acid-mint border-2 border-matcha-deep/30 text-matcha-deep flex flex-col items-center justify-center shrink-0 relative overflow-hidden">
                    <span className="font-mono text-2xl font-bold tracking-wider">{initials}</span>
                    <span className="font-mono text-[9px] uppercase tracking-widest mt-1 opacity-75">
                      VERIFIED
                    </span>
                    <span
                      className="absolute -bottom-2 -right-2 w-9 h-9 rounded-full border border-dashed border-matcha-deep/30 pointer-events-none"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 flex-1 min-w-0">
                    <div className="col-span-2">
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                        Traveler
                      </p>
                      <h3 className="text-xl font-sans font-semibold tracking-tight text-ink-900 truncate mt-0.5">
                        {currentUser.displayName || 'TripGen Traveler'}
                      </h3>
                    </div>
                    <div className="col-span-2">
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                        Email
                      </p>
                      <p className="font-mono text-xs text-ink-700 truncate mt-0.5">
                        {currentUser.email}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Compact Stats Tiles */}
                <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-dashed border-leaf-rule">
                  <div className="rounded-2xl bg-cream-canvas/85 border border-leaf-rule/70 px-3 py-2.5">
                    <div className="font-mono text-lg font-semibold text-ink-900">
                      {savedTripsCount}
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      Trips
                    </div>
                  </div>
                  <div className="rounded-2xl bg-cream-canvas/85 border border-leaf-rule/70 px-3 py-2.5">
                    <div className="font-mono text-lg font-semibold text-ink-900">
                      {journalsCount}
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      Journals
                    </div>
                  </div>
                  <div className="rounded-2xl bg-cream-canvas/85 border border-leaf-rule/70 px-3 py-2.5">
                    <div className="font-mono text-lg font-semibold text-ink-900">
                      {memoriesCount}
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      Memories
                    </div>
                  </div>
                </div>
              </div>

              {/* Authentic Machine-Readable Zone (MRZ) */}
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule px-3.5 py-2.5 overflow-hidden">
                <p className="font-mono text-[10px] sm:text-[10.5px] leading-relaxed tracking-[0.1em] sm:tracking-[0.13em] text-ink-700/85 whitespace-nowrap overflow-hidden">
                  <span className="block truncate">{mrzLine1}</span>
                  <span className="block truncate">{mrzLine2}</span>
                </p>
              </div>
            </div>

            {/* RIGHT PAGE: ENTRY STAMPS */}
            <div className="passport-visa-page p-5 sm:p-7 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between border-b border-leaf-rule/80 pb-2.5">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-700">
                  ENTRY STAMPS
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                    PAGE {String(safePage + 2).padStart(2, '0')}
                  </span>
                  {totalPages > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setStampPage((p) => Math.max(0, p - 1))}
                        disabled={safePage === 0}
                        aria-label="Previous stamp page"
                        className="w-11 h-11 rounded-full border border-leaf-rule bg-paper-card text-ink-900 text-xs font-mono hover:border-matcha-deep disabled:opacity-40 flex items-center justify-center transition-colors"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => setStampPage((p) => Math.min(totalPages - 1, p + 1))}
                        disabled={safePage >= totalPages - 1}
                        aria-label="Next stamp page"
                        className="w-11 h-11 rounded-full border border-leaf-rule bg-paper-card text-ink-900 text-xs font-mono hover:border-matcha-deep disabled:opacity-40 flex items-center justify-center transition-colors"
                      >
                        →
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {stamps.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-6 gap-3">
                  <div className="w-24 h-24 rounded-full border-2 border-dashed border-leaf-rule flex flex-col items-center justify-center text-ink-muted">
                    <span className="font-mono text-[10px] uppercase tracking-widest">NO STAMPS</span>
                    <span className="font-mono text-xs mt-0.5">YET</span>
                  </div>
                  <p className="font-serif italic text-sm text-ink-700 max-w-xs">
                    Save your first itinerary to earn a custom destination ink stamp.
                  </p>
                  <button
                    type="button"
                    onClick={onPlanNew}
                    className="min-h-[44px] px-5 py-2 rounded-full bg-persimmon hover:bg-persimmon-hover text-white text-xs font-semibold transition-colors shadow-sm"
                  >
                    Plan Your Trip
                  </button>
                </div>
              ) : (
                <div
                  key={safePage}
                  className="flex flex-wrap items-center justify-center gap-3.5 py-2 min-h-[210px]"
                >
                  {visibleStamps.map((stamp, idx) => (
                    <PassportStamp
                      key={stamp.tripId}
                      stamp={stamp}
                      index={idx}
                      compact
                      onSelect={setSelectedStamp}
                    />
                  ))}

                  {safePage === totalPages - 1 && (
                    <button
                      type="button"
                      onClick={onPlanNew}
                      className="w-[104px] h-[88px] rounded-2xl border-2 border-dashed border-leaf-rule hover:border-matcha-deep hover:bg-paper-card/80 text-ink-muted hover:text-matcha-deep flex flex-col items-center justify-center gap-1 transition-colors"
                    >
                      <span className="text-lg leading-none" aria-hidden="true">
                        +
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider font-semibold">
                        Next Trip
                      </span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-dashed border-leaf-rule text-xs text-ink-muted">
                <span className="font-serif italic">
                  {stamps.length > 0 ? 'Tap any stamp to open its itinerary' : 'Ready for takeoff'}
                </span>
                {stamps.length > 0 && (
                  <span className="font-mono text-[10px] uppercase tracking-wider text-matcha-deep font-semibold">
                    {stamps.length} COLLECTED
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. DEFAULT TRAVEL TASTES (UNIFIED CARD SHELL) */}
      <motion.div
        whileHover={prefersReduced ? undefined : { y: -2 }}
        transition={SPRING_TACTILE}
        className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.14)] overflow-hidden"
      >
        <div className="px-5 sm:px-7 py-3.5 border-b border-dashed border-leaf-rule bg-cream-canvas/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SparkIcon className="w-4 h-4 text-persimmon shrink-0" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-ink-900">
              DEFAULT TRAVEL TASTES
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-matcha-deep font-semibold">
            AUTO-APPLIED
          </span>
        </div>

        <div className="p-6 sm:p-7 space-y-4">
          <div>
            <h3 className="text-lg font-sans font-semibold text-ink-900">
              How do you like to travel?
            </h3>
            <p className="text-xs sm:text-sm text-ink-700 mt-0.5">
              Tap tastes below or add custom notes — automatically carried into every new itinerary.
            </p>
          </div>

          {currentUser ? (
            <>
              <div className="flex flex-wrap gap-2">
                {TASTE_CHIPS.map((chip) => {
                  const active = hasChip(chip);
                  return (
                    <motion.button
                      key={chip}
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => toggleTasteChip(chip)}
                      aria-pressed={active}
                      className={`min-h-[44px] px-3.5 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-matcha-deep text-white border-matcha-deep shadow-sm'
                          : 'bg-cream-canvas border-leaf-rule text-ink-900 hover:border-matcha-deep'
                      }`}
                    >
                      {active && <CheckIcon className="w-3.5 h-3.5 text-acid-mint" />}
                      <span>{chip}</span>
                    </motion.button>
                  );
                })}
              </div>

              <textarea
                value={userSettings.defaultPreferences}
                onChange={(e) =>
                  setUserSettings({ ...userSettings, defaultPreferences: e.target.value })
                }
                rows={3}
                aria-label="Default travel preferences"
                className="w-full bg-cream-canvas border border-leaf-rule p-4 rounded-2xl text-sm text-ink-900 placeholder:text-ink-muted focus:border-matcha-deep focus:bg-paper-card outline-none transition-colors"
                placeholder="e.g. Specialty coffee, boutique design hotels, scenic rail over short-haul flights..."
              />

              <div className="flex justify-end">
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                  transition={SPRING_SNAPPY}
                  onClick={onSavePreferences}
                  className="min-h-[46px] px-6 py-2.5 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-semibold text-sm transition-colors shadow-sm"
                >
                  Save Preferences
                </motion.button>
              </div>
            </>
          ) : (
            <p className="text-xs sm:text-sm text-ink-muted py-2 italic">
              Sign in above to save your default dining, pace, and transit tastes.
            </p>
          )}
        </div>
      </motion.div>

      {/* STAMP DETAIL MODAL */}
      {selectedStamp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stamp-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-900/45 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedStamp(null);
          }}
        >
          <div className="bg-paper-card rounded-3xl border border-leaf-rule max-w-md w-full overflow-hidden shadow-2xl">
            <div className="bg-matcha-deep text-white px-5 py-3.5 flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-acid-mint font-semibold">
                STAMP DETAILS · {selectedStamp.code}
              </span>
              <button
                type="button"
                onClick={() => setSelectedStamp(null)}
                aria-label="Close stamp details"
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 text-xl transition-colors"
              >
                ×
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-center gap-4">
                <div className="shrink-0">
                  <PassportStamp stamp={selectedStamp} compact interactive={false} />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                    {selectedStamp.country} · {selectedStamp.days} DAYS
                  </p>
                  <h3
                    id="stamp-modal-title"
                    className="text-lg font-sans font-semibold text-ink-900 leading-snug"
                  >
                    {selectedStamp.title}
                  </h3>
                  <p className="font-mono text-xs text-ink-muted truncate">
                    {selectedStamp.routeLabel}
                  </p>
                  <p className="font-mono text-[11px] text-ink-muted">
                    Stamped {selectedStamp.dateLabel}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-leaf-rule flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedStamp(null)}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-cream-canvas border border-leaf-rule hover:border-matcha-deep text-ink-900 text-xs font-semibold transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetTrip = selectedStamp.trip;
                    setSelectedStamp(null);
                    onOpenTrip(targetTrip);
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-full bg-persimmon hover:bg-persimmon-hover text-white text-xs font-semibold transition-colors shadow-sm"
                >
                  Open Itinerary →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
