import React, { useState, useEffect } from 'react';
import { CompassBackground } from './components/CompassBackground';
import { TripForm } from './components/TripForm';
import { ItineraryDisplay } from './components/ItineraryDisplay';
import { JournalComponent } from './components/JournalComponent';
import { TripLoadingScreen } from './components/TripLoadingScreen';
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

type ViewState = 'HOME' | 'SAVED_LOGS' | 'JOURNAL' | 'ACCOUNT';

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [view, setView] = useState<ViewState>('HOME');
  
  const [formData, setFormData] = useState<TripFormData>({
    destination: "",
    startDate: "",
    endDate: "",
    travelers: { count: 1, ages: "25" },
    mode: AdventureMode.MIXED,
    pace: "Balanced",
    budget: "Mid-Range",
    preferences: ""
  });
  const [itinerary, setItinerary] = useState<GeneratedResponse | null>(null);
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [userSettings, setUserSettings] = useState<UserSettings>({ defaultPreferences: "" });
  const [activeSavedTripId, setActiveSavedTripId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isGeneratingOption2, setIsGeneratingOption2] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Shared View State
  const [isSharedView, setIsSharedView] = useState(false);
  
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

  if (isLoading) {
    return <TripLoadingScreen formData={formData} />;
  }

  return (
    <div className="min-h-screen relative overflow-x-clip font-sans text-navy-900 bg-gray-100 pb-32 md:pb-0">
      <div className="fixed inset-0 opacity-5 pointer-events-none" style={{ backgroundImage: "url('https://www.transparenttextures.com/patterns/cubes.png')" }}></div>
      <CompassBackground />

      {/* Global Toast */}
      {globalToast && (
        <div className="fixed top-24 left-1/2 transform -translate-x-1/2 bg-navy-900 text-white px-6 py-3 rounded-full shadow-2xl z-[80] animate-fade-in-up border border-gold-500/50 flex items-center gap-2">
            <svg className="w-5 h-5 text-gold-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
            <span className="text-xs font-bold uppercase tracking-widest">{globalToast}</span>
        </div>
      )}

      {/* Global Confirm Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in-up">
           <div className="bg-white p-6 rounded-2xl shadow-2xl max-w-sm w-full border border-gray-100">
              <h3 className="font-serif font-bold text-xl text-navy-900 mb-2">{confirmModal.title}</h3>
              <p className="text-gray-600 mb-6 text-sm">{confirmModal.message}</p>
              <div className="flex gap-3">
                 <button onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))} className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-widest text-gray-400 hover:bg-gray-50 transition-colors">Cancel</button>
                 <button onClick={() => { confirmModal.onConfirm(); setConfirmModal(prev => ({ ...prev, isOpen: false })); }} className="flex-1 bg-navy-900 text-white py-3 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-navy-800 shadow-lg transition-colors">Confirm</button>
              </div>
           </div>
        </div>
      )}

      {/* Mobile Sticky Header */}
      <header className="md:hidden fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md shadow-sm border-b border-gray-100 pt-[env(safe-area-inset-top)]">
        <div className="h-16 flex items-center justify-center px-4 relative">
            <button onClick={() => setView('HOME')} className="flex items-center gap-2">
                <div className="w-8 h-8 bg-navy-900 rounded-full flex items-center justify-center text-white">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
                </div>
                <span className="font-serif font-bold text-lg text-navy-900">TripGen</span>
            </button>
        </div>
      </header>

      {/* Desktop Floating Header */}
      <nav className="hidden md:flex fixed top-6 left-1/2 transform -translate-x-1/2 z-50 bg-white/80 backdrop-blur-md px-2 py-2 rounded-full shadow-2xl border border-white/50 items-center space-x-2 transition-all hover:bg-white/95">
        <button onClick={() => setView('HOME')} className="flex items-center px-4 py-2 rounded-full hover:bg-gray-100 transition-colors">
            <div className="w-8 h-8 bg-navy-900 rounded-full flex items-center justify-center text-white mr-3">
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
            </div>
            <span className="font-serif font-bold text-lg text-navy-900">TripGen</span>
        </button>
        <div className="h-6 w-px bg-gray-200 mx-2"></div>
        <button onClick={() => setView('HOME')} className={`px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${view === 'HOME' ? 'bg-navy-900 text-gold-500 shadow-md' : 'text-slate-600 hover:bg-gray-100'}`}>Plan</button>
        <button onClick={() => setView('SAVED_LOGS')} className={`px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${view === 'SAVED_LOGS' ? 'bg-navy-900 text-gold-500 shadow-md' : 'text-slate-600 hover:bg-gray-100'}`}>My Trips</button>
        <button onClick={() => setView('JOURNAL')} className={`px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${view === 'JOURNAL' ? 'bg-navy-900 text-gold-500 shadow-md' : 'text-slate-600 hover:bg-gray-100'}`}>Journal</button>
        <button onClick={() => setView('ACCOUNT')} className={`px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all ${view === 'ACCOUNT' ? 'bg-navy-900 text-gold-500 shadow-md' : 'text-slate-600 hover:bg-gray-100'}`}>Profile</button>
      </nav>

      {/* Main Content Area */}
      <main className="relative z-10 container mx-auto px-4 pt-20 md:pt-32 pb-32">
        {error && <div className="bg-red-100 text-red-700 p-4 rounded-xl mb-8 text-center">{error}</div>}

        {view === 'HOME' && (
          !itinerary ? (
            <div className="animate-fade-in-up relative">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-[800px] h-[500px] bg-gradient-to-r from-blue-200/40 via-purple-200/40 to-pink-200/40 blur-3xl rounded-full pointer-events-none -z-10"></div>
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

        {/* Saved Logs View */}
        {view === 'SAVED_LOGS' && (
           <div className="max-w-3xl mx-auto animate-fade-in-up px-4">
              <div className="text-center mb-8">
                  <h3 className="text-3xl font-serif font-bold text-navy-900 mb-1">My Trips</h3>
                  <p className="text-gray-500 text-sm">Past adventures and charted courses</p>
              </div>
              
              {!currentUser ? (
                  <div className="bg-white/80 backdrop-blur-md p-10 rounded-[2.5rem] shadow-xl border border-gray-100 text-center max-w-lg mx-auto transform transition-all hover:scale-105">
                      <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-6 text-3xl shadow-inner">🔒</div>
                      <h3 data-testid="saved-trips-locked" className="text-2xl font-bold text-navy-900 mb-3 font-serif">Saved Trips Locked</h3>
                      <p className="text-gray-500 mb-8 px-8 leading-relaxed">You must identify yourself to access your saved trips.</p>
                      <button onClick={() => setView('ACCOUNT')} className="bg-navy-900 text-white px-8 py-4 rounded-xl font-bold uppercase text-xs tracking-widest hover:bg-navy-800 transition-all shadow-lg hover:shadow-xl">
                          Login / Register
                      </button>
                  </div>
              ) : (
                <div className="flex flex-col space-y-[-1.5rem] pb-24 isolate">
                    {savedTrips.length === 0 && <div className="text-center text-gray-400 py-12">No trips found.</div>}
                    {savedTrips.map((trip, idx) => {
                       const theme = cardThemes[idx % cardThemes.length];
                       return (
                        <div 
                          key={trip.id} 
                          onClick={() => { setFormData(trip.formData); setItinerary(trip.response); setActiveSavedTripId(trip.id); setView('HOME'); }}
                          className={`${theme.bg} ${theme.text} p-8 rounded-[2rem] shadow-lg relative cursor-pointer transform transition-all duration-300 hover:-translate-y-4 hover:shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between group border-t border-white/10`}
                          style={{ zIndex: savedTrips.length - idx }}
                        >
                          <div className="flex-1 pr-6">
                             <h3 className="text-2xl font-bold mb-2 font-serif">{trip.response.options[0].tripTitle}</h3>
                             <p className="mb-4 text-xs opacity-80 uppercase tracking-widest">{trip.formData.destination} • {trip.formData.mode}</p>
                          </div>
                          <div className="flex items-center gap-4">
                             {/* Delete Button */}
                             <button 
                                onClick={(e) => handleDeleteTrip(e, trip.id)}
                                className="w-10 h-10 rounded-full bg-white/20 hover:bg-red-500/80 text-white flex items-center justify-center transition-colors shadow-sm"
                                title="Delete Trip"
                             >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                             </button>
                             <div className={`w-12 h-12 rounded-full bg-white/20 flex items-center justify-center`}>
                                 <svg className="w-6 h-6 transform -rotate-45 group-hover:rotate-0 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
                             </div>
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
           <div className="max-w-2xl mx-auto animate-fade-in-up px-4">
               <div className="text-center mb-8">
                  <h3 className="text-3xl font-serif font-bold text-navy-900 mb-1">Traveler Profile</h3>
                  <p className="text-gray-500 text-sm">Manage your profile and preferences</p>
               </div>
                
                {/* Stacked Card 1: Auth */}
                <div className="bg-navy-900 text-white p-10 rounded-[2.5rem] relative z-20 shadow-2xl">
                    {!currentUser ? (
                        <>
                            <h3 className="text-3xl font-serif font-bold mb-6 text-gold-500">Account Access</h3>
                            {authError && <div className="bg-red-500/20 p-4 rounded-xl mb-4 text-sm">{authError}</div>}
                            {authSuccess && <div className="bg-green-500/20 p-4 rounded-xl mb-4 text-sm border border-green-500/50">{authSuccess}</div>}
                            <div className="space-y-4">
                                <input type="email" placeholder="Email" className="w-full bg-white/10 border border-white/20 p-4 rounded-xl text-white placeholder-white/50 focus:outline-none focus:border-gold-500" value={authInput.email} onChange={e => setAuthInput({...authInput, email: e.target.value})} />
                                <input type="password" placeholder="Password" className="w-full bg-white/10 border border-white/20 p-4 rounded-xl text-white placeholder-white/50 focus:outline-none focus:border-gold-500" value={authInput.password} onChange={e => setAuthInput({...authInput, password: e.target.value})} />
                                
                                <div className="flex gap-4 pt-2">
                                    <button onClick={handleLogin} className="flex-1 bg-gold-500 text-navy-900 py-3 rounded-xl font-bold uppercase text-xs tracking-widest hover:bg-white transition-colors">Login</button>
                                    <button onClick={handleRegister} className="flex-1 bg-transparent border border-white/30 text-white py-3 rounded-xl font-bold uppercase text-xs tracking-widest hover:bg-white/10 transition-colors">Register</button>
                                </div>
                                <button onClick={handleGoogleLogin} className="w-full bg-white text-navy-900 py-3 rounded-xl font-bold uppercase text-xs tracking-widest flex items-center justify-center gap-3 mt-4 hover:bg-gray-50 border border-gray-200 shadow-sm transition-all">
                                   <svg className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                     <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                                     <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                                     <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                                     <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                                   </svg>
                                   Sign in with Google
                                </button>
                                <div className="text-center mt-4">
                                    <button 
                                      onClick={handleForgotPassword}
                                      className="text-xs text-gold-500 hover:text-white transition-colors underline underline-offset-2 opacity-80 hover:opacity-100"
                                      disabled={authLoading}
                                    >
                                      Forgot Password
                                    </button>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-2xl font-serif font-bold mb-1">Welcome Back</h3>
                                <p className="text-gold-500">{currentUser.email}</p>
                            </div>
                            <button onClick={async () => { await auth.signOut(); setCurrentUser(null); }} className="px-6 py-3 bg-white/10 hover:bg-white/20 rounded-xl text-gold-500 text-xs font-bold uppercase tracking-widest transition-all">Logout</button>
                        </div>
                    )}
                </div>

                {/* Stacked Card 2: Settings (Only visible if logged in, but rendered as a teaser if not?) */}
                <div className="bg-white p-10 rounded-[2.5rem] relative z-10 -mt-10 pt-16 shadow-xl border border-gray-100">
                    <h3 className="text-2xl font-serif font-bold text-navy-900 mb-6">Preferences</h3>
                    {currentUser ? (
                         <>
                            <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Default Preferences</label>
                            <textarea 
                                value={userSettings.defaultPreferences}
                                onChange={(e) => setUserSettings({...userSettings, defaultPreferences: e.target.value})}
                                rows={4}
                                className="w-full bg-gray-50 p-4 rounded-xl text-sm mb-4 focus:ring-2 focus:ring-gold-500 outline-none"
                                placeholder="e.g. No seafood, prefer trains..."
                            />
                            <div className="flex justify-end">
                                <button onClick={async () => { try { await saveUserSettings(currentUser.uid, userSettings); showToast("Preferences saved."); } catch (e) { console.error(e); showToast("Failed to save preferences."); } }} className="w-full md:w-auto bg-navy-900 text-gold-500 px-8 py-4 rounded-xl font-bold uppercase text-xs tracking-widest hover:bg-navy-800 shadow-lg transition-all">Save Changes</button>
                            </div>
                         </>
                    ) : (
                        <div className="text-center text-gray-400 py-8 italic">Login to access saved preferences.</div>
                    )}
                </div>
           </div>
        )}
      </main>

      {/* Shared View Download App Banner */}
      {isSharedView && (
        <div className="fixed bottom-[calc(7.25rem+env(safe-area-inset-bottom))] md:bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 right-4 md:left-0 md:right-0 rounded-2xl md:rounded-none bg-navy-900 text-white p-4 z-[100] flex flex-col md:flex-row items-center justify-between shadow-2xl border border-gold-500/30 md:border-x-0 md:border-b-0">
           <div className="mb-3 md:mb-0 text-center md:text-left">
              <p className="font-bold font-serif text-gold-500 text-lg">TripGen</p>
              <p className="text-xs text-gray-300">Plan your own trip with AI.</p>
           </div>
           <button onClick={() => { setView('HOME'); resetForm(); }} className="bg-gold-500 text-navy-900 px-6 py-2.5 min-h-[44px] rounded-full font-bold uppercase text-xs tracking-widest hover:bg-white transition-colors">
              Start Planning
           </button>
        </div>
      )}

      {/* Mobile Floating Bottom Nav */}
      <nav aria-label="Primary mobile navigation" className="md:hidden fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-6 right-6 bg-navy-900/95 backdrop-blur-lg text-parchment-200 rounded-[2.5rem] shadow-2xl z-50 flex justify-between items-center h-20 border border-white/10 px-8 transition-all duration-300">
         <button aria-label="Plan" onClick={() => setView('HOME')} className={`min-h-[44px] min-w-[44px] p-2 flex flex-col items-center justify-center transition-colors ${view === 'HOME' ? 'text-gold-500' : 'text-gray-400 hover:text-gray-200'}`}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
         </button>
         <button aria-label="My Trips" onClick={() => setView('SAVED_LOGS')} className={`min-h-[44px] min-w-[44px] p-2 flex flex-col items-center justify-center transition-colors ${view === 'SAVED_LOGS' ? 'text-gold-500' : 'text-gray-400 hover:text-gray-200'}`}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9.09-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path></svg>
         </button>
         <button aria-label="Journal" onClick={() => setView('JOURNAL')} className={`min-h-[44px] min-w-[44px] p-2 flex flex-col items-center justify-center transition-colors ${view === 'JOURNAL' ? 'text-gold-500' : 'text-gray-400 hover:text-gray-200'}`}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path></svg>
         </button>
         <button aria-label="Profile" onClick={() => setView('ACCOUNT')} className={`min-h-[44px] min-w-[44px] p-2 flex flex-col items-center justify-center transition-colors ${view === 'ACCOUNT' ? 'text-gold-500' : 'text-gray-400 hover:text-gray-200'}`}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
         </button>
      </nav>

    </div>
  );
};

export default App;