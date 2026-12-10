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
import { auth, db, functions, isFirebaseConfigured } from './firebaseConfig';
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import { httpsCallable } from 'firebase/functions';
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
import {
  SAMPLE_ITINERARY_FORM,
  SAMPLE_ITINERARY_RESPONSE,
  SAMPLE_JOURNALS,
  SAMPLE_SAVED_TRIPS,
} from './data/sampleItinerary';
import { SavedTripsView } from './components/SavedTripsView';
import { SharedTripArrival } from './components/SharedTripArrival';
import { ProfileView, AuthPromptReason } from './components/ProfileView';
import { TrustPagesView, TrustPageId } from './components/TrustPagesView';

type ViewState = 'HOME' | 'SAVED_LOGS' | 'JOURNAL' | 'ACCOUNT' | TrustPageId;

const TRUST_PATH_BY_VIEW: Record<TrustPageId, string> = {
  ABOUT: '/about',
  FAQ: '/faq',
  PRIVACY: '/privacy',
};

function getTrustViewFromPathname(pathname: string): TrustPageId | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/about') return 'ABOUT';
  if (normalized === '/faq') return 'FAQ';
  if (normalized === '/privacy' || normalized === '/terms') return 'PRIVACY';
  return null;
}

const sampleParam =
  typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('sample')
    : null;
const isSampleItineraryMode = sampleParam === 'itinerary' || sampleParam === 'shared';
const isSampleSharedMode = sampleParam === 'shared';
const isSampleTripsMode = sampleParam === 'trips';
const isSampleJournalMode = sampleParam === 'journal' || sampleParam === 'journal-open';
const isSampleJournalOpenMode = sampleParam === 'journal-open';
const isSampleProfileMode = sampleParam === 'profile';
const isSampleProfileGuestMode = sampleParam === 'profile-guest';
const hasSampleUser = isSampleTripsMode || isSampleJournalMode || isSampleProfileMode;

const App: React.FC = () => {
  const [showDesignSystem, setShowDesignSystem] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('ds') === '1';
  });
  const [currentUser, setCurrentUser] = useState<User | null>(() =>
    hasSampleUser
      ? { uid: 'sample-preview', email: 'alex@tripgen.ai', displayName: 'Alex Mercer' }
      : null
  );
  const [view, setView] = useState<ViewState>(() => {
    if (isSampleTripsMode) return 'SAVED_LOGS';
    if (isSampleJournalMode) return 'JOURNAL';
    if (isSampleProfileMode || isSampleProfileGuestMode) return 'ACCOUNT';
    if (typeof window !== 'undefined') {
      const trustView = getTrustViewFromPathname(window.location.pathname);
      if (trustView) return trustView;
    }
    return 'HOME';
  });
  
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
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>(() =>
    hasSampleUser ? SAMPLE_SAVED_TRIPS : []
  );
  const [journals, setJournals] = useState<Journal[]>(() =>
    hasSampleUser ? SAMPLE_JOURNALS : []
  );
  const [userSettings, setUserSettings] = useState<UserSettings>(() =>
    isSampleProfileMode
      ? { defaultPreferences: 'Specialty coffee, Boutique hotels, Scenic rail' }
      : { defaultPreferences: '' }
  );
  const [activeSavedTripId, setActiveSavedTripId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isGeneratingOption2, setIsGeneratingOption2] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Shared & Headless View State
  const [isSharedView, setIsSharedView] = useState(isSampleSharedMode);
  const [showSharedArrival, setShowSharedArrival] = useState(isSampleSharedMode);
  const [sharedTripSource, setSharedTripSource] = useState<string | null>(null);
  const [sharedTripId, setSharedTripId] = useState<string | null>(null);
  const [pendingClaimTripId, setPendingClaimTripId] = useState<string | null>(null);
  const [pendingClaimToken, setPendingClaimToken] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER' | 'RESET'>('LOGIN');
  const [authInput, setAuthInput] = useState({ email: '', password: '' });
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<AuthPromptReason>(null);
  const [pendingSaveAfterAuth, setPendingSaveAfterAuth] = useState(false);

  const navigateToView = (next: ViewState) => {
    setView(next);
    if (typeof window === 'undefined') return;
    if (next === 'ABOUT' || next === 'FAQ' || next === 'PRIVACY') {
      const targetPath = TRUST_PATH_BY_VIEW[next];
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (getTrustViewFromPathname(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const trustView = getTrustViewFromPathname(window.location.pathname);
      setView(trustView ?? 'HOME');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const isSharedTripPath = /^\/trip\/[A-Za-z0-9_-]{4,128}\/?$/.test(window.location.pathname);
    if (isSharedTripPath) return;

    const ROUTE_META: Partial<Record<ViewState, { title: string; canonical: string }>> = {
      ABOUT: {
        title: 'About TripGen — Editorial AI Multi-City Travel Planner',
        canonical: 'https://tripgen.ai/about',
      },
      FAQ: {
        title: 'FAQ — TripGen AI Multi-City Travel Itinerary Planner',
        canonical: 'https://tripgen.ai/faq',
      },
      PRIVACY: {
        title: 'Privacy & Terms — TripGen',
        canonical: 'https://tripgen.ai/privacy',
      },
    };
    const meta = ROUTE_META[view] ?? {
      title: 'TripGen — AI Multi-City Travel Itinerary Planner',
      canonical: 'https://tripgen.ai/',
    };
    document.title = meta.title;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) {
      canonicalEl.setAttribute('href', meta.canonical);
    }
  }, [view]);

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
      } else if (!hasSampleUser) {
        // If logged out OR anonymous, clear the user-facing state
        setCurrentUser(null);
        setSavedTrips([]);
        setJournals([]);
        setUserSettings({ defaultPreferences: "" });
        setActiveSavedTripId(null);
      }
    });

    const checkSharedLink = async () => {
      const pathname = window.location.pathname;
      const searchParams = new URLSearchParams(window.location.search);
      const hash = window.location.hash;
      const utmChannel = searchParams.get('utm_medium') || undefined;
      const claimTokenParam = searchParams.get('ct') || null;

      // Referral entry route: /i/{code}
      const referralMatch = pathname.match(/^\/i\/([A-Za-z0-9_-]{4,32})\/?$/);
      if (referralMatch && referralMatch[1]) {
        const code = referralMatch[1].toUpperCase();
        setReferralCode(code);
        trackEvent('referral_link_opened', { channel: 'whatsapp_referral' });
        return;
      }

      const pathTripMatch = pathname.match(/^\/trip\/([A-Za-z0-9_-]{4,128})\/?$/);
      const tripId =
        (pathTripMatch && pathTripMatch[1]) ||
        searchParams.get('trip') ||
        (hash.startsWith('#trip=') ? hash.substring(6) : '');

      // OPTION 1: Fast Load from Firestore (/trip/{id}, ?trip={id}, or legacy #trip={id})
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
            setSharedTripId(tripId);
            setSharedTripSource(typeof data.source === 'string' ? data.source : null);
            setPendingClaimToken(claimTokenParam);
            setIsSharedView(true);
            setShowSharedArrival(true);
            setActiveSavedTripId(null);
            trackEvent('shared_trip_viewed', utmChannel ? { channel: utmChannel } : undefined);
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
              trackEvent('shared_trip_viewed', utmChannel ? { channel: utmChannel } : undefined);
            } catch (err) {
              setError("Could not load shared trip.");
            } finally {
              setIsLoading(false);
            }
          } catch (e) {
            setError("Invalid shared link.");
            window.history.replaceState({}, '', '/');
          }
        }
      }
    };
    checkSharedLink();
    return () => unsubscribe();
  }, []);

  const executeClaimForUser = async (uid: string) => {
    if (!itinerary || !isFirebaseConfigured) return;
    const newId = sharedTripId || Date.now().toString();
    const newTrip: SavedTrip = {
      id: newId,
      timestamp: Date.now(),
      formData,
      response: itinerary,
    };
    try {
      await saveUserTrip(uid, newTrip);
      setSavedTrips((prev) => [newTrip, ...prev.filter((t) => t.id !== newId)]);
      setActiveSavedTripId(newId);
      setIsSharedView(false);
      setShowSharedArrival(false);
      setPendingClaimTripId(null);
      setView('HOME');

      let linked = false;
      if (pendingClaimToken) {
        try {
          const linkFn = httpsCallable<
            { claimToken: string; tripId?: string },
            { linked: boolean }
          >(functions, 'linkHeadlessSender');
          const res = await linkFn({
            claimToken: pendingClaimToken,
            tripId: sharedTripId || undefined,
          });
          linked = Boolean(res.data?.linked);
        } catch (linkErr) {
          console.warn('WhatsApp sender auto-link skipped:', linkErr);
        } finally {
          setPendingClaimToken(null);
        }
      }

      trackEvent('headless_trip_claimed', {
        source: sharedTripSource || 'headless_whatsapp',
      });
      showToast(
        linked
          ? 'Trip saved to My Trips — future WhatsApp trips will auto-sync!'
          : 'Trip saved to My Trips.'
      );
    } catch (err) {
      console.error('Claim trip failed:', err);
      showToast('Could not save trip. Please try again.');
    }
  };

  useEffect(() => {
    if (pendingClaimTripId && currentUser && currentUser.uid !== 'sample-preview' && itinerary) {
      void executeClaimForUser(currentUser.uid);
    }
  }, [pendingClaimTripId, currentUser]);

  const handleClaimSharedTrip = () => {
    if (!itinerary) return;
    if (currentUser && currentUser.uid !== 'sample-preview') {
      void executeClaimForUser(currentUser.uid);
      return;
    }
    setPendingClaimTripId(sharedTripId || 'pending');
    setAuthPromptReason('claim');
    setPendingSaveAfterAuth(false);
    setShowSharedArrival(false);
    navigateToView('ACCOUNT');
    showToast('Sign in to claim and edit this itinerary.');
  };

  const loadUserData = async (uid: string) => {
    try {
      const data = await loadUserVoyageData(uid);
      setSavedTrips(data.savedTrips);
      setUserSettings(data.settings);
      setJournals(data.journals);
    } catch (e) { console.error(e); }
  };

  const formatAuthError = (error: any, fallback: string): string => {
    const code = error?.code || '';
    if (code === 'auth/unauthorized-domain') {
      return 'Sign-in is not yet enabled for this domain. Please try again shortly or contact support.';
    }
    if (code === 'auth/weak-password') {
      return 'Please choose a password with at least 6 characters.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists — try Sign In instead.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Email or password did not match. Double-check your details or reset your password.';
    }
    return error?.message ? String(error.message).replace('Firebase: ', '') : fallback;
  };

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    auth
      .getRedirectResult()
      .then(async (result) => {
        if (result?.user) {
          await ensureUserProfile(result.user.uid, result.user.email);
          trackEvent('auth_completed', {
            method: 'google',
            mode: result.additionalUserInfo?.isNewUser ? 'register' : 'login',
          });
          setView('HOME');
        }
      })
      .catch((e: any) => {
        console.error('Google Redirect Login Error:', e);
        setAuthError(formatAuthError(e, 'Google Sign-in failed.'));
      });
  }, []);

  const handleLogin = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!authInput.email.trim() || !authInput.password) {
      setAuthError('Please enter both your email address and password.');
      return;
    }
    setAuthLoading(true);
    try {
      await auth.signInWithEmailAndPassword(authInput.email.trim(), authInput.password);
      trackEvent('auth_completed', { method: 'email', mode: 'login' });
      setView('HOME');
    } catch (error: any) {
      console.error('Login Error:', error);
      setAuthError(formatAuthError(error, 'Login failed.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!authInput.email.trim() || !authInput.password) {
      setAuthError('Enter your email and a password (6+ characters) to create your account.');
      return;
    }
    if (authInput.password.length < 6) {
      setAuthError('Please choose a password with at least 6 characters.');
      return;
    }
    setAuthLoading(true);
    try {
      const cred = await auth.createUserWithEmailAndPassword(authInput.email.trim(), authInput.password);
      if (cred.user) {
        await ensureUserProfile(cred.user.uid, cred.user.email);
      }
      trackEvent('auth_completed', { method: 'email', mode: 'register' });
      setView('HOME');
    } catch (error: any) {
      console.error('Register Error:', error);
      setAuthError(formatAuthError(error, 'Registration failed.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    setAuthLoading(true);
    const provider = new firebase.auth.GoogleAuthProvider();
    try {
      const result = await auth.signInWithPopup(provider);
      if (!result.user) throw new Error('No user returned from Google login.');
      await ensureUserProfile(result.user.uid, result.user.email);
      trackEvent('auth_completed', {
        method: 'google',
        mode: result.additionalUserInfo?.isNewUser ? 'register' : 'login',
      });
      setView('HOME');
    } catch (e: any) {
      const code = e?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await auth.signInWithRedirect(provider);
          return;
        } catch (redirectErr: any) {
          console.error('Google Redirect Fallback Error:', redirectErr);
          setAuthError(formatAuthError(redirectErr, 'Google Sign-in failed.'));
        }
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in window was closed before finishing. Try again whenever you are ready.');
      } else {
        console.error('Google Login Error:', e);
        setAuthError(formatAuthError(e, 'Google Sign-in failed.'));
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!authInput.email.trim()) {
      setAuthError('Please enter your email address first.');
      return;
    }
    setAuthLoading(true);
    try {
      await auth.sendPasswordResetEmail(authInput.email.trim());
      setAuthSuccess('Password reset email sent! Check your inbox.');
    } catch (e: any) {
      setAuthError(formatAuthError(e, 'Failed to send reset email.'));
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
            activityTitles: (option1.schedule || [])
              .flatMap((d) => [...(d.morning || []), ...(d.afternoon || []), ...(d.evening || [])])
              .map((a) => a.title)
              .filter(Boolean),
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
    if (!itinerary) return;
    if (!currentUser) {
      setAuthPromptReason('save');
      setPendingSaveAfterAuth(true);
      navigateToView('ACCOUNT');
      return;
    }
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

  // Auto-save active itinerary right after a guest completes sign-in from a Save CTA
  useEffect(() => {
    if (!pendingSaveAfterAuth || !currentUser || currentUser.uid === 'sample-preview' || !itinerary) {
      return;
    }
    setPendingSaveAfterAuth(false);
    setAuthPromptReason(null);
    if (activeSavedTripId) {
      navigateToView('HOME');
      return;
    }
    const newTrip: SavedTrip = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      formData: { ...formData },
      response: itinerary,
      journal: [],
    };
    setSavedTrips((prev) => [newTrip, ...prev]);
    setActiveSavedTripId(newTrip.id);
    navigateToView('HOME');
    saveUserTrip(currentUser.uid, newTrip)
      .then(() => {
        trackEvent('trip_saved', { source: 'post_auth_autosave' });
        showToast('Signed in & saved your itinerary.');
      })
      .catch((e) => {
        console.error('Failed to auto-save trip after sign-in:', e);
        setSavedTrips((prev) => prev.filter((t) => t.id !== newTrip.id));
        setActiveSavedTripId(null);
        showToast('Signed in — tap Save to retry saving your itinerary.');
      });
  }, [pendingSaveAfterAuth, currentUser]);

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
    
    // Construct clean origin for path-based /trip/{id} links (with legacy #share= fallback).
    const origin =
      window.location.protocol === 'blob:' || !window.location.origin || window.location.origin === 'null'
        ? 'https://tripgen.ai'
        : window.location.origin;

    // Attempt to use Firestore for a cleaner, faster-loading link with dynamic OG preview
    try {
      // Ensure we have authentication (anonymous or otherwise) before writing
      if (!auth.currentUser) {
        try {
          await auth.signInAnonymously();
        } catch (authErr) {
          // Silent catch for auth failure, we will likely fail on write next
        }
      }

      // Save to public shared_trips collection (strip undefined fields that Firestore rejects)
      const payload = JSON.parse(JSON.stringify({
        formData,
        response: itinerary,
        createdAt: Date.now()
      }));
      const docRef = await addDoc(collection(db, "shared_trips"), payload);
      trackEvent('trip_shared', { channel: 'link_created' });
      return `${origin}/trip/${docRef.id}`;
    } catch (e: any) {
      // Suppress permission-denied warnings to avoid user confusion
      if (e.code !== 'permission-denied') {
         console.warn("Firestore share failed:", e);
      }
      
      // Fallback to legacy encoding
      const jsonStr = JSON.stringify(formData);
      const bytes = new TextEncoder().encode(jsonStr);
      const binString = Array.from(bytes, (byte) => String.fromCodePoint(byte)).join("");
      trackEvent('trip_shared', { channel: 'legacy_hash' });
      return `${origin}/#share=${btoa(binString)}`;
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
    window.history.replaceState({}, '', '/');
  };

  const handleBackToPlanner = () => {
    setItinerary(null);
    setIsSharedView(false);
    window.history.replaceState({}, '', '/');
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

  const handlePreviewSample = () => {
    setError(null);
    setIsSharedView(false);
    setShowSharedArrival(false);
    setActiveSavedTripId(null);
    setFormData(SAMPLE_ITINERARY_FORM);
    setItinerary(SAMPLE_ITINERARY_RESPONSE);
    setView('HOME');
    trackEvent('sample_preview_opened');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isSharedFloatingBarVisible =
    view === 'HOME' && isSharedView && Boolean(itinerary) && !showSharedArrival;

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
            onClick={() => navigateToView('HOME')}
            className="flex items-center gap-2.5 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-matcha-deep rounded-lg px-1"
          >
            <img
              src="/logo192.png?v=3"
              alt=""
              aria-hidden="true"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-leaf-rule shrink-0 object-cover"
            />
            <span className="font-mono text-base sm:text-lg font-semibold uppercase tracking-[0.18em] text-ink-900">
              TripGen
            </span>
          </button>

          {/* Desktop Sliding Pill Navigation */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center">
            <SlidingTabBar
              layoutId="desktop-nav-pill"
              activeId={view}
              onChange={(next) => navigateToView(next)}
              items={navItems}
            />
          </nav>

          {/* Right Utility Action */}
          <div className="flex items-center gap-2">
            <div className="relative group hidden sm:inline-flex">
              <a
                href={`https://wa.me/${(((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WHATSAPP_NUMBER) || '15108795603').replace(/[^0-9]/g, '')}?text=${encodeURIComponent('Hi TripGen! Help me plan a trip: ')}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Plan a trip on WhatsApp"
                title="Text your destination & dates — or forward a flight or hotel PDF — to plan a trip on WhatsApp"
                onClick={() => trackEvent('whatsapp_planner_cta_clicked', { location: 'header_pill' })}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full bg-acid-mint/85 hover:bg-matcha-deep border border-matcha-deep/20 font-mono text-xs uppercase tracking-[0.1em] font-semibold text-matcha-deep hover:text-white transition-colors"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.78 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.14.11-1.84-.11-.42-.13-.97-.32-1.67-.62-2.94-1.27-4.86-4.24-5.01-4.44-.15-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.17 1.03-2.46.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.29.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.64-.07.17-.2.74-.86.93-1.15.2-.29.39-.24.66-.15.27.1 1.72.81 2.01.96.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
                </svg>
                <span>WhatsApp</span>
              </a>
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-2 w-64 rounded-2xl bg-ink-900 text-white text-xs leading-relaxed px-3.5 py-2.5 shadow-lg z-50"
              >
                Text your destination &amp; dates — or forward a flight/hotel PDF — to build a trip on WhatsApp.
              </div>
            </div>
            {currentUser ? (
              <button
                type="button"
                onClick={() => navigateToView('ACCOUNT')}
                className="min-h-[44px] px-4 py-2 rounded-full bg-paper-card border border-leaf-rule font-mono text-xs uppercase tracking-[0.1em] font-semibold text-ink-900 hover:border-matcha-deep transition-colors truncate max-w-[160px]"
              >
                {currentUser.email?.split('@')[0] || 'Account'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthPromptReason(null);
                  setPendingSaveAfterAuth(false);
                  navigateToView('ACCOUNT');
                }}
                className="min-h-[44px] px-4 py-2 rounded-full bg-paper-card border border-leaf-rule font-mono text-xs uppercase tracking-[0.12em] font-semibold text-ink-900 hover:border-matcha-deep hover:bg-matcha-inset/60 transition-colors"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={`relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:pt-10 ${
          isSharedFloatingBarVisible ? 'pb-44 md:pb-24' : 'pb-16 md:pb-12'
        }`}
      >
        {error && (() => {
          const isGuestLimit = /guest|sign in/i.test(error);
          return (
            <div
              role="alert"
              className="bg-paper-card border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)] rounded-3xl mb-6 overflow-hidden animate-fade-in-up"
            >
              <div
                className={`px-5 py-2.5 flex items-center justify-between gap-3 ${
                  isGuestLimit
                    ? 'bg-matcha-deep text-white'
                    : 'bg-cream-canvas border-b border-dashed border-leaf-rule text-ink-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isGuestLimit ? 'bg-acid-mint' : 'bg-persimmon'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${
                      isGuestLimit ? 'text-acid-mint' : 'text-persimmon'
                    }`}
                  >
                    {isGuestLimit ? 'FREE BETA ACCOUNT' : 'QUICK DETOUR'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label="Dismiss notice"
                  className={`min-h-[44px] px-3 rounded-full font-mono text-[10px] uppercase tracking-wider font-semibold transition-colors ${
                    isGuestLimit
                      ? 'text-white/80 hover:text-white'
                      : 'text-ink-muted hover:text-ink-900'
                  }`}
                >
                  Dismiss
                </button>
              </div>
              <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink-900">
                    {isGuestLimit ? 'Sign in free to save this route & plan your next trip' : 'We hit a small bump in the road'}
                  </p>
                  <p className="text-xs sm:text-sm text-ink-700 leading-relaxed">{error}</p>
                </div>
                {isGuestLimit && !currentUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setAuthPromptReason('trip_two');
                      setPendingSaveAfterAuth(false);
                      navigateToView('ACCOUNT');
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-persimmon hover:bg-persimmon-hover text-white text-xs sm:text-sm font-semibold transition-colors shadow-sm shrink-0 self-start sm:self-center"
                  >
                    Sign In Free
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {view === 'HOME' && (
          !itinerary ? (
            <div className="animate-fade-in-up">
              <TripForm
                formData={formData}
                setFormData={setFormData}
                onSubmit={() => handleFormSubmit()}
                isLoading={isLoading}
                userSettings={userSettings}
                onPreviewSample={handlePreviewSample}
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
              isSignedIn={Boolean(currentUser)}
              getShareLink={handleGenerateShareLink}
              isStreaming={isStreaming}
              isGeneratingOption2={isGeneratingOption2}
              onGenerateOption2={handleGenerateOption2}
              onTogglePin={handleTogglePin}
              onReplaceActivity={handleReplaceActivity}
            />
          )
        )}

        {/* Saved Trips View — Boarding Passes */}
        {view === 'SAVED_LOGS' && (
          <SavedTripsView
            currentUser={currentUser}
            savedTrips={savedTrips}
            getHeroPhoto={getHeroPhoto}
            onOpenTrip={(trip) => {
              setFormData(trip.formData);
              setItinerary(trip.response);
              setActiveSavedTripId(trip.id);
              setView('HOME');
            }}
            onDeleteTrip={handleDeleteTrip}
            onPlanNew={() => setView('HOME')}
            onSignIn={() => setView('ACCOUNT')}
          />
        )}

        {view === 'JOURNAL' && (
          <JournalComponent
            journals={journals}
            savedTrips={savedTrips}
            initialJournalId={isSampleJournalOpenMode ? SAMPLE_JOURNALS[0]?.id || null : null}
            onCreateJournal={async (title, meta) => {
              if (!currentUser) return;
              const newJ: Journal = {
                id: Date.now().toString(),
                title,
                createdAt: Date.now(),
                entries: [],
                ...(meta?.tripId ? { tripId: meta.tripId } : {}),
                ...(meta?.destination ? { destination: meta.destination } : {}),
              };
              const prevJournals = journals;
              const updated = [newJ, ...journals];
              setJournals(updated);
              if (currentUser.uid === 'sample-preview') {
                return newJ.id;
              }
              try {
                await createUserJournal(currentUser.uid, newJ);
                return newJ.id;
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
                if (imageFile && currentUser.uid !== 'sample-preview') {
                  const downloadUrl = await uploadJournalPhoto(currentUser.uid, jid, entry.id, imageFile);
                  entryToSave = { ...entry, image: downloadUrl };
                } else if (imageFile) {
                  entryToSave = { ...entry, image: URL.createObjectURL(imageFile) };
                }
                const updated = journals.map(j => j.id === jid ? { ...j, entries: [entryToSave, ...j.entries] } : j);
                setJournals(updated);
                if (currentUser.uid !== 'sample-preview') {
                  await addUserJournalEntry(currentUser.uid, jid, entryToSave);
                }
                showToast("Memory saved to journal.");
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
          <ProfileView
            currentUser={currentUser}
            savedTrips={savedTrips}
            savedTripsCount={savedTrips.length}
            journalsCount={journals.length}
            memoriesCount={journals.reduce((sum, j) => sum + j.entries.length, 0)}
            onOpenTrip={(trip) => {
              setFormData(trip.formData);
              setItinerary(trip.response);
              setActiveSavedTripId(trip.id);
              setView('HOME');
            }}
            onPlanNew={() => setView('HOME')}
            authInput={authInput}
            setAuthInput={setAuthInput}
            authError={authError}
            authSuccess={authSuccess}
            authLoading={authLoading}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onGoogleLogin={handleGoogleLogin}
            onForgotPassword={handleForgotPassword}
            onSignOut={async () => {
              if (isFirebaseConfigured && currentUser?.uid !== 'sample-preview') {
                await auth.signOut();
              }
              setCurrentUser(null);
            }}
            userSettings={userSettings}
            setUserSettings={setUserSettings}
            onSavePreferences={async () => {
              if (!currentUser) return;
              if (currentUser.uid === 'sample-preview') {
                showToast("Preferences saved.");
                return;
              }
              try {
                await saveUserSettings(currentUser.uid, userSettings);
                showToast("Preferences saved.");
              } catch (e) {
                console.error(e);
                showToast("Failed to save preferences.");
              }
            }}
            authPromptReason={authPromptReason}
            pendingSaveAfterAuth={pendingSaveAfterAuth}
            pendingTripDestination={itinerary ? formData.destination : null}
          />
        )}

        {(view === 'ABOUT' || view === 'FAQ' || view === 'PRIVACY') && (
          <TrustPagesView
            activePage={view}
            onSelectPage={(page) => navigateToView(page)}
            onBackToPlanner={() => navigateToView('HOME')}
          />
        )}
      </main>

      {/* Editorial Global Footer */}
      <footer className="no-print relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 border-t border-dashed border-leaf-rule">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold uppercase tracking-[0.14em] text-ink-900">
              TripGen
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono uppercase tracking-[0.12em]">Beta</span>
          </div>
          <nav aria-label="Footer links" className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => navigateToView('ABOUT')}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium transition-colors ${
                view === 'ABOUT'
                  ? 'text-matcha-deep bg-acid-mint/70 font-semibold'
                  : 'text-ink-muted hover:text-matcha-deep hover:bg-matcha-inset/60'
              }`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => navigateToView('FAQ')}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium transition-colors ${
                view === 'FAQ'
                  ? 'text-matcha-deep bg-acid-mint/70 font-semibold'
                  : 'text-ink-muted hover:text-matcha-deep hover:bg-matcha-inset/60'
              }`}
            >
              FAQ
            </button>
            <button
              type="button"
              onClick={() => navigateToView('PRIVACY')}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-medium transition-colors ${
                view === 'PRIVACY'
                  ? 'text-matcha-deep bg-acid-mint/70 font-semibold'
                  : 'text-ink-muted hover:text-matcha-deep hover:bg-matcha-inset/60'
              }`}
            >
              Privacy &amp; Terms
            </button>
          </nav>
        </div>
      </footer>

      {/* Shared View Recipient Arrival Postcard + Clone & Remix / Claim Dock */}
      {view === 'HOME' && isSharedView && itinerary && (
        <SharedTripArrival
          formData={formData}
          itinerary={itinerary}
          showArrivalCard={showSharedArrival}
          source={sharedTripSource}
          onOpenItinerary={() => setShowSharedArrival(false)}
          onClaimTrip={handleClaimSharedTrip}
          onRemixTrip={() => {
            trackEvent('shared_trip_remixed');
            setShowSharedArrival(false);
            setIsSharedView(false);
            setItinerary(null);
            setActiveSavedTripId(null);
            navigateToView('HOME');
            window.history.replaceState({}, '', '/');
            showToast('Route loaded into planner — customize and generate!');
          }}
          onPlanNew={() => {
            setShowSharedArrival(false);
            navigateToView('HOME');
            resetForm();
          }}
        />
      )}

      {/* WhatsApp Referral Invitation Card (/i/{code}) */}
      <EditorialModal
        isOpen={Boolean(referralCode)}
        onClose={() => {
          setReferralCode(null);
          window.history.replaceState({}, '', '/');
        }}
        kicker="WHATSAPP TRAVEL AGENT"
        title="Plan your next trip by text"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-700 leading-relaxed">
            You’ve been invited to try TripGen on WhatsApp. Message your destination and dates — or drop a flight or hotel PDF — and get back a map-grounded itinerary in seconds.
          </p>
          <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4 space-y-1.5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              TRY SENDING
            </p>
            <p className="text-sm text-ink-900 font-medium">
              “5 days in Kyoto &amp; Osaka in October, food and design, mid-range”
            </p>
          </div>
          <div className="space-y-2.5 pt-1">
            <a
              href={`https://wa.me/${(((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WHATSAPP_NUMBER) || '15108795603').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`REF:${referralCode || ''} `)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] px-5 py-3 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-sans font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <span>Message TripGen on WhatsApp</span>
              <ArrowRightIcon className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={() => {
                setReferralCode(null);
                window.history.replaceState({}, '', '/');
              }}
              className="w-full min-h-[44px] px-5 py-2.5 rounded-full bg-paper-card hover:bg-cream-canvas text-ink-900 border border-leaf-rule font-sans font-semibold text-sm transition-colors"
            >
              Plan on Web Instead
            </button>
          </div>
        </div>
      </EditorialModal>

      {/* Mobile Floating Bottom Dock */}
      <nav
        aria-label="Primary mobile navigation"
        className="md:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-4 right-4 z-50"
      >
        <SlidingTabBar
          layoutId="mobile-dock-pill"
          variant="dock"
          activeId={view}
          onChange={(next) => navigateToView(next)}
          items={navItems}
        />
      </nav>
    </div>
  );
};

export default App;