import React, { useState, useEffect } from 'react';
import { TripForm } from './components/TripForm';
import { ItineraryDisplay } from './components/ItineraryDisplay';
import { JournalComponent } from './components/JournalComponent';
import { TripLoadingScreen } from './components/TripLoadingScreen';
import { DesignSystemShowcase } from './components/ds/DesignSystemShowcase';
import { SlidingTabBar } from './components/ds/SlidingTabBar';
import { EditorialModal } from './components/ds/EditorialModal';
import { MagneticCTA } from './components/ds/MagneticCTA';
import {
  ArrowRightIcon,
  JournalIcon,
  LockIcon,
  MapIcon,
  SparkIcon,
  TrashIcon,
  UsersIcon,
} from './components/ds/EditorialIcons';
import { TripFormData, AdventureMode, GeneratedResponse, SavedTrip, UserSettings, User, JournalEntry, Journal, ActivityDetail, ActivityPeriod } from './types';
import { generateItinerary, generateItineraryStream } from './services/geminiService';
import { trackEvent } from './services/analyticsService';
import { auth, db, isFirebaseConfigured } from './firebaseConfig';
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import { 
  doc, 
  getDoc, 
  collection,
  addDoc
} from 'firebase/firestore';
import {
  ensureUserProfile,
  loadUserVoyageData,
  saveUserTrip,
  deleteUserTrip,
  createUserJournal,
  addUserJournalEntry,
  deleteUserJournal,
  saveUserSettings,
} from './services/voyageService';
import { uploadJournalPhoto } from './services/storageService';
import { SAMPLE_ITINERARY_FORM, SAMPLE_ITINERARY_RESPONSE } from './data/sampleItinerary';
import { SharedTripArrival } from './components/SharedTripArrival';

type ViewState = 'HOME' | 'SAVED_LOGS' | 'JOURNAL' | 'ACCOUNT';

const sampleParam =
  typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('sample')
    : null;
const isSampleItineraryMode = sampleParam === 'itinerary' || sampleParam === 'shared';
const isSampleSharedMode = sampleParam === 'shared';

const App: React.FC = () => {
  const [showDesignSystem, setShowDesignSystem] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('ds') === '1';
  });
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [view, setView] = useState<ViewState>('HOME');
  
  const [formData, setFormData] = useState<TripFormData>(() =>
    isSampleItineraryMode
      ? SAMPLE_ITINERARY_FORM
      : {
          destination: "",
          startDate: "",
          endDate: "",
          travelers: { count: 1, ages: "25" },
          mode: AdventureMode.MIXED,
          pace: "Balanced",
          budget: "Mid-Range",
          preferences: ""
        }
  );
  const [itinerary, setItinerary] = useState<GeneratedResponse | null>(() =>
    isSampleItineraryMode ? SAMPLE_ITINERARY_RESPONSE : null
  );
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [userSettings, setUserSettings] = useState<UserSettings>({ defaultPreferences: "" });
  const [activeSavedTripId, setActiveSavedTripId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isGeneratingOption2, setIsGeneratingOption2] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Shared View State
  const [isSharedView, setIsSharedView] = useState(isSampleSharedMode);
  const [showSharedArrival, setShowSharedArrival] = useState(isSampleSharedMode);
  
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER' | 'RESET'>('LOGIN');
  const [authInput, setAuthInput] = useState({ email: '', password: '' });
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Native UI Global State
  const [globalToast, setGlobalToast] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ isOpen: false, title: "", message: "", onConfirm: () => {} });

  const showToast = (msg: string) => {
    setGlobalToast(msg);
    setTimeout(() => setGlobalToast(null), 3000);
  };

  const cardThemes = [
    { bg: 'bg-rose-500', text: 'text-white', badgeBorder: 'border-rose-200 text-rose-100', iconBg: 'bg-rose-700' },
    { bg: 'bg-emerald-500', text: 'text-white', badgeBorder: 'border-emerald-200 text-emerald-100', iconBg: 'bg-emerald-700' },
    { bg: 'bg-amber-400', text: 'text-navy-900', badgeBorder: 'border-navy-900/30 text-navy-800', iconBg: 'bg-amber-500' },
    { bg: 'bg-blue-500', text: 'text-white', badgeBorder: 'border-blue-200 text-blue-100', iconBg: 'bg-blue-700' },
    { bg: 'bg-indigo-500', text: 'text-white', badgeBorder: 'border-indigo-200 text-indigo-100', iconBg: 'bg-indigo-700' },
    { bg: 'bg-teal-500', text: 'text-white', badgeBorder: 'border-teal-200 text-teal-100', iconBg: 'bg-teal-700' },
  ];

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      // Only set current user if not anonymous, to keep the UI in "guest" mode for anon users
      if (user && !user.isAnonymous) {
        setCurrentUser({ uid: user.uid, email: user.email, displayName: user.displayName });
        loadUserData(user.uid);
      } else {
        // If logged out OR anonymous, clear the user-facing state
        setCurrentUser(null);
        setSavedTrips([]);
        setJournals([]);
        setUserSettings({ defaultPreferences: "" });
        setActiveSavedTripId(null);
      }
    });

    const checkHash = async () => {
      const hash = window.location.hash;
      
      // OPTION 1: Fast Load from Firestore
      if (hash.startsWith('#trip=')) {
        const tripId = hash.substring(6);
        if (tripId) {
          setIsLoading(true);
          try {
            // Ensure auth for reading if rules require it
            if (!auth.currentUser) {
               try { await auth.signInAnonymously(); } catch (e) { /* ignore anon auth error for read */ }
            }
            const docRef = doc(db, "shared_trips", tripId);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
              const data = docSnap.data();
              setFormData(data.formData);
              setItinerary(data.response);
              setIsSharedView(true);
              setShowSharedArrival(true);
              setActiveSavedTripId(null);
              trackEvent('shared_trip_viewed');
            } else {
              setError("Trip not found.");
            }
          } catch (e) {
            console.error("Read error", e);
            setError("Could not retrieve trip.");
          } finally {
            setIsLoading(false);
          }
        }
      } 
      // OPTION 2: Legacy Hash Decode (Fallback)
      else if (hash.startsWith('#share=')) {
        const shareData = hash.substring(7);
        if (shareData) {
          try {
            const binString = atob(shareData);
            const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0) as number);
            const jsonStr = new TextDecoder().decode(bytes);
            const decoded = JSON.parse(jsonStr);
            if (!decoded.destination || !decoded.startDate || !decoded.endDate) throw new Error();
            if (!decoded.travelers) decoded.travelers = { count: 1, ages: "25" };
            setFormData(decoded);
            setIsLoading(true);
            try {
              const res = await generateItinerary(decoded);
              setItinerary(res);
              setIsSharedView(true);
              setShowSharedArrival(true);
              setActiveSavedTripId(null);
              trackEvent('shared_trip_viewed');
            } catch (err) {
              setError("Could not load shared trip.");
            } finally {
              setIsLoading(false);
            }
          } catch (e) {
            setError("Invalid shared link.");
            window.history.replaceState({}, '', window.location.pathname);
          }
        }
      }
    };
    checkHash();
    return () => unsubscribe();
  }, []);

  const loadUserData = async (uid: string) => {
    try {
      const data = await loadUserVoyageData(uid);
      setSavedTrips(data.savedTrips);
      setUserSettings(data.settings);
      setJournals(data.journals);
    } catch (e) { console.error(e); }
  };

  const handleLogin = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!authInput.email || !authInput.password) { setAuthError("Fill all fields."); return; }
    setAuthLoading(true);
    try {
      await auth.signInWithEmailAndPassword(authInput.email, authInput.password);
      trackEvent('auth_completed', { method: 'email', mode: 'login' });
      setView('HOME');
    } catch (error: any) { 
      console.error("Login Error:", error);
      // Clean up Firebase error messages for display
      const msg = error.message ? error.message.replace('Firebase: ', '') : "Login failed.";
      setAuthError(msg); 
    } finally { setAuthLoading(false); }
  };

  const handleRegister = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!authInput.email || !authInput.password) { setAuthError("Fill all fields."); return; }
    setAuthLoading(true);
    try {
      const cred = await auth.createUserWithEmailAndPassword(authInput.email, authInput.password);
      if (cred.user) {
        await ensureUserProfile(cred.user.uid, cred.user.email);
      }
      trackEvent('auth_completed', { method: 'email', mode: 'register' });
      setView('HOME');
    } catch (error: any) { 
      console.error("Register Error:", error);
      const msg = error.message ? error.message.replace('Firebase: ', '') : "Registration failed.";
      setAuthError(msg); 
    } finally { setAuthLoading(false); }
  };

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthSuccess(null);
    try {
      const result = await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
      if (!result.user) throw new Error("No user returned from Google login.");
      await ensureUserProfile(result.user.uid, result.user.email);
      trackEvent('auth_completed', {
        method: 'google',
        mode: result.additionalUserInfo?.isNewUser ? 'register' : 'login',
      });
      setView('HOME');
    } catch (e: any) { 
        console.error("Google Login Error:", e);
        const msg = e.message ? e.message.replace('Firebase: ', '') : "Google Sign-in failed.";
        setAuthError(msg); 
    } finally { setAuthLoading(false); }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!authInput.email) {
      setAuthError("Please enter your email address first.");
      return;
    }
    setAuthLoading(true);
    try {
      await auth.sendPasswordResetEmail(authInput.email);
      setAuthSuccess("Password reset email sent! Check your inbox.");
    } catch (e: any) {
      setAuthError("Failed to send reset email: " + e.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const computeDayCount = (data: TripFormData): number => {
    if (data.startDate && data.endDate) {
      const start = new Date(`${data.startDate}T00:00:00Z`).getTime();
      const end = new Date(`${data.endDate}T00:00:00Z`).getTime();
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        return Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
      }
    }
    return 0;
  };

  const handleFormSubmit = async (refinement?: string) => {
    setIsLoading(true);
    setIsStreaming(true);
    setError(null);
    setActiveSavedTripId(null);
    setIsSharedView(false); // Reset shared view if creating new
    const prevItinerarySnapshot = refinement && itinerary ? itinerary : undefined;
    const dayCount = computeDayCount(formData);
    const startMs = Date.now();
    trackEvent('trip_generation_started', {
      mode: formData.mode,
      pace: formData.pace || 'Balanced',
      budget: formData.budget || 'Mid-Range',
      day_count: dayCount,
      traveler_count: formData.travelers?.count ?? 1,
    });
    try {
      let receivedFirstChunk = false;
      const finalOption = await generateItineraryStream(
        {
          formData,
          refinementInstructions: refinement,
          previousItinerary: prevItinerarySnapshot,
          optionNumber: 1,
        },
        (partialOption) => {
          if (!receivedFirstChunk) {
            receivedFirstChunk = true;
            setIsLoading(false);
          }
          setItinerary({ options: [partialOption] });
        }
      );
      setItinerary({ options: [finalOption] });
      trackEvent('trip_generation_completed', {
        latency_ms: Date.now() - startMs,
        day_count: finalOption.schedule?.length ?? dayCount,
        is_signed_in: Boolean(currentUser),
      });
    } catch (err: any) {
      trackEvent('trip_generation_failed', {
        error_type: err?.code || err?.name || 'unknown_error',
      });
      setError(err?.message || "Failed to generate itinerary.");
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
    }
  };

  const handleGenerateOption2 = async () => {
    if (!itinerary || itinerary.options.length === 0 || isStreaming || isGeneratingOption2) return;
    const option1 = itinerary.options[0];
    setIsGeneratingOption2(true);
    setIsStreaming(true);
    setError(null);
    try {
      const finalOption2 = await generateItineraryStream(
        {
          formData,
          optionNumber: 2,
          existingOptionContext: {
            tripTitle: option1.tripTitle,
            summary: option1.summary,
          },
        },
        (partialOption2) => {
          setItinerary((prev) => {
            if (!prev) return { options: [option1, partialOption2] };
            return { options: [prev.options[0], partialOption2] };
          });
        }
      );
      setItinerary((prev) => ({
        options: [prev?.options[0] ?? option1, finalOption2],
      }));
      trackEvent('itinerary_option2_generated');
    } catch (err: any) {
      showToast(err?.message || "Could not generate Option 2.");
    } finally {
      setIsGeneratingOption2(false);
      setIsStreaming(false);
    }
  };

  const persistIfSavedTrip = (updatedItinerary: GeneratedResponse) => {
    if (!currentUser || !activeSavedTripId) return;
    const existing = savedTrips.find((t) => t.id === activeSavedTripId);
    if (!existing) return;
    const updatedTrip: SavedTrip = { ...existing, response: updatedItinerary };
    setSavedTrips((prev) => prev.map((t) => (t.id === activeSavedTripId ? updatedTrip : t)));
    saveUserTrip(currentUser.uid, updatedTrip).catch((e) =>
      console.warn("Could not auto-sync edited saved trip:", e)
    );
  };

  const handleTogglePin = (
    optionIndex: number,
    dayIndex: number,
    period: ActivityPeriod,
    activityIndex: number
  ) => {
    if (!itinerary) return;
    const updatedOptions = itinerary.options.map((opt, oIdx) => {
      if (oIdx !== optionIndex) return opt;
      return {
        ...opt,
        schedule: opt.schedule.map((day, dIdx) => {
          if (dIdx !== dayIndex) return day;
          return {
            ...day,
            [period]: day[period].map((act, aIdx) =>
              aIdx === activityIndex ? { ...act, pinned: !act.pinned } : act
            ),
          };
        }),
      };
    });
    const nextItinerary: GeneratedResponse = { options: updatedOptions };
    setItinerary(nextItinerary);
    persistIfSavedTrip(nextItinerary);
  };

  const handleReplaceActivity = (
    optionIndex: number,
    dayIndex: number,
    period: ActivityPeriod,
    activityIndex: number,
    replacement: ActivityDetail
  ) => {
    if (!itinerary) return;
    const updatedOptions = itinerary.options.map((opt, oIdx) => {
      if (oIdx !== optionIndex) return opt;
      return {
        ...opt,
        schedule: opt.schedule.map((day, dIdx) => {
          if (dIdx !== dayIndex) return day;
          return {
            ...day,
            [period]: day[period].map((act, aIdx) =>
              aIdx === activityIndex ? { ...replacement, pinned: false } : act
            ),
          };
        }),
      };
    });
    const nextItinerary: GeneratedResponse = { options: updatedOptions };
    setItinerary(nextItinerary);
    persistIfSavedTrip(nextItinerary);
  };

  const saveTrip = async () => {
    if (!itinerary || !currentUser) { setView('ACCOUNT'); return; }
    const newTrip: SavedTrip = { id: Date.now().toString(), timestamp: Date.now(), formData: { ...formData }, response: itinerary, journal: [] };
    const prevTrips = savedTrips;
    const prevActiveId = activeSavedTripId;
    setSavedTrips([newTrip, ...savedTrips]);
    setActiveSavedTripId(newTrip.id);
    try { 
        await saveUserTrip(currentUser.uid, newTrip);
        trackEvent('trip_saved');
        showToast("Trip saved to your profile.");
    } catch (e) { 
        console.error("Failed to save trip:", e);
        setSavedTrips(prevTrips);
        setActiveSavedTripId(prevActiveId);
        showToast("Failed to save trip.");
    }
  };

  const handleDeleteTrip = async (e: React.MouseEvent, tripId: string) => {
    e.stopPropagation();
    if (!currentUser) return;
    
    setConfirmModal({
        isOpen: true,
        title: "Delete Trip?",
        message: "This trip will be permanently removed. Are you sure?",
        onConfirm: async () => {
            const prevTrips = savedTrips;
            const updatedTrips = savedTrips.filter(t => t.id !== tripId);
            setSavedTrips(updatedTrips);
            
            try {
              await deleteUserTrip(currentUser.uid, tripId);
              showToast("Trip deleted.");
            } catch (error) {
              console.error("Failed to delete trip", error);
              setSavedTrips(prevTrips);
              showToast("Failed to delete trip.");
            }
        }
    });
  };

  const handleDeleteJournal = async (journalId: string) => {
    if (!currentUser) return;

    setConfirmModal({
        isOpen: true,
        title: "Delete Journal?",
        message: "All entries within this journal will be destroyed. This cannot be undone.",
        onConfirm: async () => {
            const prevJournals = journals;
            const updatedJournals = journals.filter(j => j.id !== journalId);
            setJournals(updatedJournals);

            try {
                await deleteUserJournal(currentUser.uid, journalId);
                showToast("Journal deleted.");
            } catch (error) {
                console.error("Failed to delete journal", error);
                setJournals(prevJournals);
                showToast("Failed to delete journal.");
            }
        }
    });
  };

  const handleGenerateShareLink = async (): Promise<string> => {
    if (!itinerary) return "";
    
    // Construct base URL. 
    // We strictly handle 'blob:' URLs which occur in some preview environments
    // by falling back to the origin, as blob paths (UUIDs) are not persistent/shareable.
    let baseUrl = window.location.href.split('#')[0];
    if (baseUrl.startsWith('blob:') || window.location.protocol === 'blob:') {
        baseUrl = window.location.origin + '/';
    }

    // Attempt to use Firestore for a cleaner, faster-loading link
    try {
      // Ensure we have authentication (anonymous or otherwise) before writing
      if (!auth.currentUser) {
        try {
          await auth.signInAnonymously();
        } catch (authErr) {
          // Silent catch for auth failure, we will likely fail on write next
        }
      }

      // Save to public shared_trips collection
      const docRef = await addDoc(collection(db, "shared_trips"), {
        formData,
        response: itinerary,
        createdAt: Date.now()
      });
      trackEvent('trip_shared');
      return `${baseUrl}#trip=${docRef.id}`;
    } catch (e: any) {
      // Suppress permission-denied warnings to avoid user confusion
      if (e.code !== 'permission-denied') {
         console.warn("Firestore share failed:", e);
      }
      
      // Fallback to legacy encoding
      const jsonStr = JSON.stringify(formData);
      const bytes = new TextEncoder().encode(jsonStr);
      const binString = Array.from(bytes, (byte) => String.fromCodePoint(byte)).join("");
      trackEvent('trip_shared');
      return `${baseUrl}#share=${btoa(binString)}`;
    }
  };

  const resetForm = () => {
    setItinerary(null);
    setActiveSavedTripId(null);
    setIsSharedView(false);
    setFormData({
      destination: "",
      legs: undefined,
      startDate: "",
      endDate: "",
      travelers: { count: 1, ages: "25" },
      mode: AdventureMode.MIXED,
      pace: "Balanced",
      budget: "Mid-Range",
      preferences: ""
    });
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleBackToPlanner = () => {
    setItinerary(null);
    setIsSharedView(false);
    window.history.replaceState({}, '', window.location.pathname);
  };

  if (showDesignSystem) {
    return (
      <DesignSystemShowcase
        onExit={() => {
          setShowDesignSystem(false);
          window.history.replaceState({}, '', window.location.pathname);
        }}
      />
    );
  }

  if (isLoading) {
    return <TripLoadingScreen formData={formData} />;
  }

  const navItems: { id: ViewState; label: string; ariaLabel: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'HOME', label: 'Plan', ariaLabel: 'Plan', icon: <SparkIcon className="w-4 h-4" /> },
    {
      id: 'SAVED_LOGS',
      label: 'My Trips',
      ariaLabel: 'My Trips',
      icon: <MapIcon className="w-4 h-4" />,
      badge: savedTrips.length > 0 ? savedTrips.length : undefined,
    },
    { id: 'JOURNAL', label: 'Journal', ariaLabel: 'Journal', icon: <JournalIcon className="w-4 h-4" /> },
    { id: 'ACCOUNT', label: 'Profile', ariaLabel: 'Profile', icon: <UsersIcon className="w-4 h-4" /> },
  ];

  const getHeroPhoto = (trip: SavedTrip): string | null => {
    const opt = trip.response?.options?.[0];
    if (!opt?.schedule) return null;
    for (const day of opt.schedule) {
      const allActs = [...(day.morning || []), ...(day.afternoon || []), ...(day.evening || [])];
      for (const act of allActs) {
        if (act?.photoUrl) return act.photoUrl;
      }
    }
    return null;
  };

  return (
    <div className="min-h-screen relative overflow-x-clip font-sans text-ink-900 bg-cream-canvas pb-28 md:pb-12">
      {/* Global Toast */}
      {globalToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 bg-ink-900 text-paper-card px-5 py-3 rounded-full shadow-xl z-[80] animate-fade-in-up border border-matcha-deep flex items-center gap-2.5"
        >
          <span className="w-2 h-2 rounded-full bg-persimmon" />
          <span className="text-xs font-medium tracking-wide">{globalToast}</span>
        </div>
      )}

      {/* Global Confirm Modal (with Escape key support) */}
      <EditorialModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        kicker="CONFIRM ACTION"
        title={confirmModal.title}
        maxWidthClass="max-w-sm"
      >
        <p className="text-sm text-ink-700 leading-relaxed mb-6">{confirmModal.message}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full font-semibold text-sm text-ink-700 bg-matcha-inset hover:bg-leaf-rule/60 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              confirmModal.onConfirm();
              setConfirmModal((prev) => ({ ...prev, isOpen: false }));
            }}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full font-semibold text-sm bg-persimmon text-white hover:bg-persimmon-hover transition-colors"
          >
            Confirm
          </button>
        </div>
      </EditorialModal>

      {/* Editorial Sticky Masthead (Desktop & Mobile) */}
      <header className="sticky top-0 z-40 bg-cream-canvas/90 backdrop-blur-md border-b border-leaf-rule pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setView('HOME')}
            className="flex items-center gap-2.5 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep rounded-lg px-1"
          >
            <span className="font-mono text-base sm:text-lg font-semibold uppercase tracking-[0.18em] text-ink-900">
              TripGen
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 rounded-full bg-acid-mint text-matcha-deep font-semibold">
              ED. 01
            </span>
          </button>

          {/* Desktop Sliding Pill Navigation */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center">
            <SlidingTabBar
              layoutId="desktop-nav-pill"
              activeId={view}
              onChange={(next) => setView(next)}
              items={navItems}
            />
          </nav>

          {/* Right Utility Action */}
          <div className="flex items-center gap-2">
            {currentUser ? (
              <button
                type="button"
                onClick={() => setView('ACCOUNT')}
                className="min-h-[44px] px-4 py-2 rounded-full bg-paper-card border border-leaf-rule font-mono text-xs uppercase tracking-[0.1em] font-semibold text-ink-900 hover:border-matcha-deep transition-colors truncate max-w-[160px]"
              >
                {currentUser.email?.split('@')[0] || 'Account'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setView('ACCOUNT')}
                className="min-h-[44px] px-4 py-2 rounded-full bg-paper-card border border-leaf-rule font-mono text-xs uppercase tracking-[0.12em] font-semibold text-ink-900 hover:border-matcha-deep hover:bg-matcha-inset/60 transition-colors"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:pt-10 pb-28 md:pb-16">
        {error && (
          <div className="bg-persimmon-soft border border-persimmon/30 text-ink-900 px-5 py-4 rounded-2xl mb-6 text-sm flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="text-xs font-mono uppercase text-persimmon font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        {view === 'HOME' && (
          !itinerary ? (
            <div className="animate-fade-in-up">
              <TripForm
                formData={formData}
                setFormData={setFormData}
                onSubmit={() => handleFormSubmit()}
                isLoading={isLoading}
                userSettings={userSettings}
              />
            </div>
          ) : (
            <ItineraryDisplay
              data={itinerary}
              formData={formData}
              onReset={resetForm}
              onBack={handleBackToPlanner}
              onRefine={(inst) => handleFormSubmit(inst)}
              onSave={saveTrip}
              isSaved={!!activeSavedTripId}
              getShareLink={handleGenerateShareLink}
              isStreaming={isStreaming}
              isGeneratingOption2={isGeneratingOption2}
              onGenerateOption2={handleGenerateOption2}
              onTogglePin={handleTogglePin}
              onReplaceActivity={handleReplaceActivity}
            />
          )
        )}

        {/* Saved Trips View — Archival Photo Folio */}
        {view === 'SAVED_LOGS' && (
          <div className="max-w-4xl mx-auto animate-fade-in-up">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-leaf-rule pb-5 mb-8">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-matcha-deep font-semibold">
                  TRAVEL ARCHIVE
                </p>
                <h2 className="text-3xl sm:text-4xl font-serif text-ink-900 mt-1">My Trips</h2>
                <p className="text-ink-700 text-sm mt-1">
                  Your saved itineraries and upcoming journeys
                </p>
              </div>
              <MagneticCTA variant="persimmon" size="md" onClick={() => setView('HOME')}>
                Plan a New Trip
                <ArrowRightIcon className="w-4 h-4" />
              </MagneticCTA>
            </div>

            {!currentUser ? (
              <div className="bg-paper-card p-8 sm:p-12 rounded-3xl border border-leaf-rule text-center max-w-lg mx-auto">
                <div className="w-14 h-14 bg-acid-mint text-matcha-deep rounded-2xl flex items-center justify-center mx-auto mb-5">
                  <LockIcon className="w-6 h-6" />
                </div>
                <h3
                  data-testid="saved-trips-locked"
                  className="text-2xl font-serif text-ink-900 mb-2"
                >
                  Your Travel Archive
                </h3>
                <p className="text-ink-700 text-sm mb-7 leading-relaxed max-w-sm mx-auto">
                  Sign in to save itineraries, revisit past trips, and pick up right where you left off.
                </p>
                <MagneticCTA variant="ink" size="md" onClick={() => setView('ACCOUNT')}>
                  Sign In or Create Account
                  <ArrowRightIcon className="w-4 h-4" />
                </MagneticCTA>
              </div>
            ) : savedTrips.length === 0 ? (
              <div className="bg-paper-card p-10 rounded-3xl border border-leaf-rule text-center">
                <p className="font-serif italic text-xl text-ink-900 mb-2">
                  Your archive is ready for its first edition.
                </p>
                <p className="text-sm text-ink-muted mb-6">
                  Generate an itinerary and tap Save to keep it here for offline reference and editing.
                </p>
                <MagneticCTA variant="matcha" size="md" onClick={() => setView('HOME')}>
                  Plan Your Trip
                </MagneticCTA>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {savedTrips.map((trip) => {
                  const hero = getHeroPhoto(trip);
                  const title = trip.response.options[0]?.tripTitle || trip.formData.destination;
                  return (
                    <div
                      key={trip.id}
                      onClick={() => {
                        setFormData(trip.formData);
                        setItinerary(trip.response);
                        setActiveSavedTripId(trip.id);
                        setView('HOME');
                      }}
                      className="group bg-paper-card rounded-3xl border border-leaf-rule overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:border-matcha-deep hover:shadow-[0_20px_40px_-24px_rgba(16,26,18,0.28)] flex flex-col"
                    >
                      <div className="relative h-44 bg-matcha-deep overflow-hidden">
                        {hero ? (
                          <img
                            src={hero}
                            alt={title}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-matcha-deep via-ink-900 to-ink-700 flex items-center justify-center">
                            <span className="font-serif italic text-5xl text-acid-mint/40">
                              {title.slice(0, 2)}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-ink-900/75 via-ink-900/15 to-transparent" />
                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-paper-card/90 text-matcha-deep font-semibold backdrop-blur-sm">
                            {trip.formData.pace || 'Balanced'} · {trip.formData.budget || 'Mid-Range'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteTrip(e, trip.id)}
                            aria-label={`Delete ${title}`}
                            title="Delete Trip"
                            className="min-w-[44px] min-h-[44px] rounded-full bg-ink-900/60 hover:bg-persimmon text-white flex items-center justify-center transition-colors backdrop-blur-sm"
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="absolute bottom-3 left-4 right-4">
                          <p className="font-mono text-[11px] uppercase tracking-wider text-acid-mint font-medium truncate">
                            {trip.formData.destination}
                          </p>
                          <h3 className="text-xl font-serif text-white leading-snug line-clamp-2 mt-0.5">
                            {title}
                          </h3>
                        </div>
                      </div>

                      <div className="px-4 py-3.5 flex items-center justify-between gap-3 bg-paper-card">
                        <span className="font-mono text-xs text-ink-muted">
                          {trip.formData.startDate && trip.formData.endDate
                            ? `${trip.formData.startDate} → ${trip.formData.endDate}`
                            : 'Flexible dates'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-matcha-deep group-hover:text-persimmon transition-colors">
                          Open Edition
                          <ArrowRightIcon className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {view === 'JOURNAL' && (
          <JournalComponent
            journals={journals}
            onCreateJournal={async (title) => {
              if (!currentUser) return;
              const newJ = { id: Date.now().toString(), title, createdAt: Date.now(), entries: [] };
              const prevJournals = journals;
              const updated = [newJ, ...journals];
              setJournals(updated);
              try {
                await createUserJournal(currentUser.uid, newJ);
              } catch (e) {
                console.error("Failed to create journal", e);
                setJournals(prevJournals);
                showToast("Failed to create journal.");
              }
            }}
            onAddEntry={async (jid, entry, imageFile) => {
              if (!currentUser) return;
              const prevJournals = journals;
              try {
                let entryToSave = entry;
                if (imageFile) {
                  const downloadUrl = await uploadJournalPhoto(currentUser.uid, jid, entry.id, imageFile);
                  entryToSave = { ...entry, image: downloadUrl };
                }
                const updated = journals.map(j => j.id === jid ? { ...j, entries: [entryToSave, ...j.entries] } : j);
                setJournals(updated);
                await addUserJournalEntry(currentUser.uid, jid, entryToSave);
                showToast("Journal entry saved.");
              } catch (e) {
                console.error("Failed to save journal entry", e);
                setJournals(prevJournals);
                showToast("Failed to save entry. Please try again.");
                throw e;
              }
            }}
            onDeleteJournal={handleDeleteJournal}
            currentUser={currentUser}
            onLoginRequest={() => setView('ACCOUNT')}
          />
        )}

        {view === 'ACCOUNT' && (
          <div className="max-w-2xl mx-auto animate-fade-in-up space-y-6">
            <div className="border-b border-leaf-rule pb-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-matcha-deep font-semibold">
                MEMBER FOLIO
              </p>
              <h2 className="text-3xl sm:text-4xl font-serif text-ink-900 mt-1">
                Traveler Profile
              </h2>
              <p className="text-ink-700 text-sm mt-1">
                Manage your account and default travel tastes
              </p>
            </div>

            {/* Auth Card */}
            <div className="bg-ink-900 text-paper-card p-6 sm:p-8 rounded-3xl border border-ink-700">
              {!currentUser ? (
                <>
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-acid-mint font-semibold mb-1">
                    ACCOUNT ACCESS
                  </p>
                  <h3 className="text-2xl font-serif text-white mb-5">
                    Sign in to save trips &amp; journal notes
                  </h3>
                  {authError && (
                    <div className="bg-persimmon/20 border border-persimmon/50 p-3.5 rounded-2xl mb-4 text-sm text-white">
                      {authError}
                    </div>
                  )}
                  {authSuccess && (
                    <div className="bg-matcha-deep/30 border border-acid-mint/50 p-3.5 rounded-2xl mb-4 text-sm text-acid-mint">
                      {authSuccess}
                    </div>
                  )}
                  <div className="space-y-3.5">
                    <input
                      type="email"
                      placeholder="Email address"
                      aria-label="Email address"
                      className="w-full min-h-[48px] bg-white/10 border border-white/20 px-4 py-3 rounded-2xl text-white placeholder-white/55 focus:outline-none focus:border-acid-mint"
                      value={authInput.email}
                      onChange={e => setAuthInput({ ...authInput, email: e.target.value })}
                    />
                    <input
                      type="password"
                      placeholder="Password"
                      aria-label="Password"
                      className="w-full min-h-[48px] bg-white/10 border border-white/20 px-4 py-3 rounded-2xl text-white placeholder-white/55 focus:outline-none focus:border-acid-mint"
                      value={authInput.password}
                      onChange={e => setAuthInput({ ...authInput, password: e.target.value })}
                    />

                    <div className="flex gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleLogin}
                        className="flex-1 min-h-[48px] bg-persimmon text-white py-3 rounded-full font-semibold text-sm hover:bg-persimmon-hover transition-colors"
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={handleRegister}
                        className="flex-1 min-h-[48px] bg-transparent border border-white/30 text-white py-3 rounded-full font-semibold text-sm hover:bg-white/10 transition-colors"
                      >
                        Create Account
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      className="w-full min-h-[48px] bg-white text-ink-900 py-3 rounded-full font-semibold text-sm flex items-center justify-center gap-3 hover:bg-cream-canvas transition-colors"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                      </svg>
                      Continue with Google
                    </button>
                    <div className="text-center pt-1">
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        className="min-h-[44px] px-3 text-xs text-acid-mint hover:text-white transition-colors underline underline-offset-4"
                        disabled={authLoading}
                      >
                        Forgot Password?
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-acid-mint">
                      SIGNED IN
                    </p>
                    <h3 className="text-2xl font-serif text-white mt-0.5">Welcome back</h3>
                    <p className="text-sm text-white/75 mt-0.5">{currentUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await auth.signOut();
                      setCurrentUser(null);
                    }}
                    className="min-h-[44px] px-5 py-2.5 bg-white/10 hover:bg-white/20 rounded-full text-acid-mint text-xs font-semibold uppercase tracking-wider transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>

            {/* Preferences Card */}
            <div className="bg-paper-card p-6 sm:p-8 rounded-3xl border border-leaf-rule">
              <h3 className="text-2xl font-serif text-ink-900 mb-4">Default Travel Notes</h3>
              {currentUser ? (
                <>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted mb-2">
                    Applied automatically to every new trip
                  </label>
                  <textarea
                    value={userSettings.defaultPreferences}
                    onChange={(e) => setUserSettings({ ...userSettings, defaultPreferences: e.target.value })}
                    rows={4}
                    className="w-full bg-cream-canvas border border-leaf-rule p-4 rounded-2xl text-sm text-ink-900 placeholder:text-ink-muted mb-4 focus:border-matcha-deep focus:bg-white outline-none transition-colors"
                    placeholder="e.g. Specialty coffee, boutique design hotels, scenic rail over short-haul flights..."
                  />
                  <div className="flex justify-end">
                    <MagneticCTA
                      variant="matcha"
                      size="md"
                      onClick={async () => {
                        try {
                          await saveUserSettings(currentUser.uid, userSettings);
                          showToast("Preferences saved.");
                        } catch (e) {
                          console.error(e);
                          showToast("Failed to save preferences.");
                        }
                      }}
                    >
                      Save Preferences
                    </MagneticCTA>
                  </div>
                </>
              ) : (
                <p className="text-sm text-ink-muted py-4 italic">
                  Sign in above to save your default dining, pace, and transit preferences.
                </p>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Shared View Recipient Arrival Postcard + Clone & Remix Dock */}
      {isSharedView && itinerary && (
        <SharedTripArrival
          formData={formData}
          itinerary={itinerary}
          showArrivalCard={showSharedArrival}
          onOpenItinerary={() => setShowSharedArrival(false)}
          onRemixTrip={() => {
            setShowSharedArrival(false);
            setIsSharedView(false);
            setItinerary(null);
            setActiveSavedTripId(null);
            setView('HOME');
            window.history.replaceState({}, '', window.location.pathname);
            showToast('Route loaded into planner — customize and generate!');
          }}
          onPlanNew={() => {
            setShowSharedArrival(false);
            setView('HOME');
            resetForm();
          }}
        />
      )}

      {/* Mobile Floating Bottom Dock */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-4 right-4 z-50"
      >
        <SlidingTabBar
          layoutId="mobile-dock-pill"
          variant="dock"
          activeId={view}
          onChange={(next) => setView(next)}
          items={navItems}
        />
      </nav>
    </div>
  );
};

export default App;