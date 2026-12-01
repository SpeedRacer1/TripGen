import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { User, UserSettings } from '../types';
import { CheckIcon, SparkIcon } from './ds/EditorialIcons';
import { SPRING_SNAPPY, SPRING_TACTILE } from './ds/motion';

interface ProfileViewProps {
  currentUser: User | null;
  savedTripsCount: number;
  journalsCount: number;
  memoriesCount: number;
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
}

const TASTE_CHIPS = [
  'Specialty coffee',
  'Boutique hotels',
  'Scenic rail',
  'Hidden gems',
  'Walkable neighborhoods',
  'Local street food',
  'Architecture & galleries',
  'Slow mornings',
];

const BARCODE_WIDTHS = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 2];

const PassportBarcode: React.FC = () => (
  <div className="flex items-stretch gap-[2px] h-5 select-none" aria-hidden="true">
    {BARCODE_WIDTHS.map((w, idx) => (
      <span key={idx} className="bg-ink-900/70 rounded-[0.5px]" style={{ width: `${w}px` }} />
    ))}
  </div>
);

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  savedTripsCount,
  journalsCount,
  memoriesCount,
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
}) => {
  const prefersReduced = useReducedMotion();

  const initials = currentUser?.displayName
    ? currentUser.displayName.slice(0, 2).toUpperCase()
    : currentUser?.email
    ? currentUser.email.slice(0, 2).toUpperCase()
    : 'TG';

  const passportCode = currentUser?.uid
    ? `TRG-${currentUser.uid.slice(0, 6).toUpperCase()}`
    : 'TRG-GUEST';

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
    <div className="max-w-3xl mx-auto animate-fade-in-up space-y-6">
      {/* Page Header */}
      <div className="border-b border-leaf-rule pb-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-matcha-deep font-semibold">
          PASSPORT · MEMBER PROFILE
        </p>
        <h2 className="text-3xl sm:text-4xl font-sans font-semibold tracking-tight text-ink-900 mt-1">
          Traveler Profile
        </h2>
        <p className="text-ink-700 text-sm mt-1">
          Your TripGen passport, synced trips, and default travel tastes.
        </p>
      </div>

      {/* 1. PASSPORT IDENTITY & ACCESS CARD */}
      <div className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)] overflow-hidden">
        {/* Matcha Deep Passport Masthead */}
        <div className="bg-matcha-deep text-white px-5 sm:px-7 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-acid-mint shrink-0" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-acid-mint truncate">
              {currentUser ? 'TRIPGEN PASSPORT · ACTIVE' : 'TRIPGEN PASSPORT · ACCESS'}
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2.5 py-1 rounded-full bg-white/15 text-white shrink-0">
            {passportCode}
          </span>
        </div>

        {!currentUser ? (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-sans font-semibold tracking-tight text-ink-900">
                Sign in to sync your trips &amp; journal
              </h3>
              <p className="text-xs sm:text-sm text-ink-700">
                Save boarding passes, pin travel memories, and carry your travel tastes across every trip.
              </p>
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
                  placeholder="Enter password"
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
                  Sign In
                </motion.button>
                <button
                  type="button"
                  onClick={onRegister}
                  disabled={authLoading}
                  className="flex-1 min-h-[48px] bg-cream-canvas border border-leaf-rule hover:border-matcha-deep text-ink-900 py-3 rounded-full font-semibold text-sm transition-colors disabled:opacity-50"
                >
                  Create Account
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
          <>
            {/* Signed-In Passport Bio Grid */}
            <div className="p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-acid-mint border-2 border-matcha-deep/30 text-matcha-deep flex items-center justify-center font-mono text-xl font-bold tracking-wider shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink-muted font-semibold">
                    PASSENGER
                  </p>
                  <h3 className="text-xl sm:text-2xl font-sans font-semibold tracking-tight text-ink-900 truncate">
                    {currentUser.displayName || 'TripGen Traveler'}
                  </h3>
                  <p className="font-mono text-xs text-ink-700 truncate mt-0.5">
                    {currentUser.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[44px] px-5 py-2 rounded-full bg-cream-canvas border border-leaf-rule hover:border-persimmon hover:text-persimmon font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-900 transition-colors self-start sm:self-center shrink-0"
              >
                Sign Out
              </button>
            </div>

            {/* Perforated Passport Stats Stub */}
            <div className="relative flex items-center" aria-hidden="true">
              <div className="w-3.5 h-6 rounded-r-full bg-cream-canvas border-y border-r border-leaf-rule -ml-px" />
              <div className="flex-1 border-t border-dashed border-leaf-rule" />
              <div className="w-3.5 h-6 rounded-l-full bg-cream-canvas border-y border-l border-leaf-rule -mr-px" />
            </div>

            <div className="px-6 sm:px-7 py-4 bg-cream-canvas/55 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-6 sm:gap-8">
                <div>
                  <div className="font-mono text-lg font-semibold text-ink-900">{savedTripsCount}</div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    Saved Trips
                  </div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold text-ink-900">{journalsCount}</div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    Journals
                  </div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold text-ink-900">{memoriesCount}</div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    Memories
                  </div>
                </div>
              </div>
              <PassportBarcode />
            </div>
          </>
        )}
      </div>

      {/* 2. TRAVEL TASTES & DEFAULT NOTES (BAGGAGE PREFERENCE TAG) */}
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
    </div>
  );
};
