import React, { useState, useRef } from 'react';
import { JournalEntry, Journal } from '../types';
import { EditorialModal } from './ds/EditorialModal';
import { MagneticCTA } from './ds/MagneticCTA';
import { EditorialToastStack, type ToastItem } from './ds/EditorialToastStack';
import {
  ArrowRightIcon,
  CameraIcon,
  CloseIcon,
  LockIcon,
  PinIcon,
  TrashIcon,
} from './ds/EditorialIcons';

interface JournalComponentProps {
  journals: Journal[];
  onCreateJournal: (title: string) => void;
  onAddEntry: (journalId: string, entry: JournalEntry, imageFile?: File | null) => Promise<void> | void;
  onDeleteJournal: (journalId: string) => void;
  currentUser: any;
  onLoginRequest: () => void;
}

export const JournalComponent: React.FC<JournalComponentProps> = ({
  journals = [],
  onCreateJournal,
  onAddEntry,
  onDeleteJournal,
  currentUser,
  onLoginRequest,
}) => {
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [newJournalTitle, setNewJournalTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // New Entry Modal State
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [isSavingEntry, setIsSavingEntry] = useState(false);

  // Entry State
  const [journalText, setJournalText] = useState('');
  const [journalImagePreview, setJournalImagePreview] = useState<string | null>(null);
  const [journalImageFile, setJournalImageFile] = useState<File | null>(null);
  const [journalLocation, setJournalLocation] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedJournal = journals.find((j) => j.id === selectedJournalId);

  const pushToast = (message: string, tone: ToastItem['tone'] = 'error') => {
    const id = String(Date.now());
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  const handleCreateSubmit = () => {
    if (newJournalTitle.trim()) {
      onCreateJournal(newJournalTitle.trim());
      setNewJournalTitle('');
      setIsCreating(false);
    }
  };

  const clearSelectedImage = () => {
    if (journalImagePreview) {
      URL.revokeObjectURL(journalImagePreview);
    }
    setJournalImagePreview(null);
    setJournalImageFile(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (journalImagePreview) {
        URL.revokeObjectURL(journalImagePreview);
      }
      setJournalImageFile(file);
      setJournalImagePreview(URL.createObjectURL(file));
    }
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      pushToast('Geolocation is not supported by this browser.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setJournalLocation({
          lat,
          lng,
          label: `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`,
        });
        setIsLocating(false);
      },
      (error) => {
        console.error(error);
        pushToast('Unable to retrieve location. Check browser location permissions.');
        setIsLocating(false);
      }
    );
  };

  const handleSaveEntry = async () => {
    if ((!journalText.trim() && !journalImageFile) || !selectedJournalId || isSavingEntry) return;

    const newEntry: JournalEntry = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      text: journalText,
    };

    if (journalLocation) {
      newEntry.location = journalLocation;
    }

    setIsSavingEntry(true);
    try {
      await onAddEntry(selectedJournalId, newEntry, journalImageFile);
      setJournalText('');
      clearSelectedImage();
      setJournalLocation(null);
      setIsEntryModalOpen(false);
    } finally {
      setIsSavingEntry(false);
    }
  };

  // --- VIEW: SIGNED-OUT ARCHIVE ---
  if (!currentUser) {
    return (
      <div className="w-full max-w-2xl mx-auto animate-fade-in-up">
        <div className="border-b border-leaf-rule pb-5 mb-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-matcha-deep font-semibold">
            FIELD DISPATCHES
          </p>
          <h2 className="text-3xl sm:text-4xl font-serif text-ink-900 mt-1">Travel Journal</h2>
        </div>

        <div className="bg-paper-card p-8 sm:p-12 rounded-3xl border border-leaf-rule text-center max-w-lg mx-auto">
          <div className="w-14 h-14 bg-acid-mint text-matcha-deep rounded-2xl flex items-center justify-center mx-auto mb-5">
            <LockIcon className="w-6 h-6" />
          </div>
          <h3 className="text-2xl font-serif text-ink-900 mb-2">Your Travel Journal</h3>
          <p className="text-ink-700 text-sm mb-7 leading-relaxed max-w-sm mx-auto">
            Sign in to keep photo dispatches, location notes, and memories from every journey.
          </p>
          <MagneticCTA variant="ink" size="md" onClick={onLoginRequest}>
            Sign In or Create Account
            <ArrowRightIcon className="w-4 h-4" />
          </MagneticCTA>
        </div>
      </div>
    );
  }

  // --- VIEW: LIST OF JOURNALS (ARCHIVAL FOLIOS) ---
  if (!selectedJournalId) {
    return (
      <div className="w-full max-w-4xl mx-auto pb-16 animate-fade-in-up">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-leaf-rule pb-5 mb-8">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-matcha-deep font-semibold">
              FIELD DISPATCHES
            </p>
            <h2 className="text-3xl sm:text-4xl font-serif text-ink-900 mt-1">Travel Journal</h2>
            <p className="text-ink-700 text-sm mt-1">Select a volume to read or add new notes</p>
          </div>
          <MagneticCTA variant="persimmon" size="md" onClick={() => setIsCreating(true)}>
            + New Volume
          </MagneticCTA>
        </div>

        {/* Create Journal Modal */}
        <EditorialModal
          isOpen={isCreating}
          onClose={() => setIsCreating(false)}
          kicker="NEW VOLUME"
          title="Name Your Journal"
          maxWidthClass="max-w-md"
        >
          <div className="space-y-5">
            <input
              autoFocus
              type="text"
              value={newJournalTitle}
              onChange={(e) => setNewJournalTitle(e.target.value)}
              placeholder="e.g. Autumn in Kyoto"
              aria-label="Journal title"
              className="w-full min-h-[48px] px-4 py-3 bg-cream-canvas rounded-2xl border border-leaf-rule focus:outline-none focus:border-matcha-deep focus:bg-white transition-colors text-base text-ink-900 placeholder:text-ink-muted"
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold text-ink-700 bg-matcha-inset hover:bg-leaf-rule/60 transition-colors"
              >
                Cancel
              </button>
              <MagneticCTA
                variant="matcha"
                size="md"
                onClick={handleCreateSubmit}
                disabled={!newJournalTitle.trim()}
                className="flex-1"
              >
                Create Volume
              </MagneticCTA>
            </div>
          </div>
        </EditorialModal>

        {journals.length === 0 ? (
          <div className="bg-paper-card border border-leaf-rule rounded-3xl p-10 text-center">
            <p className="font-serif italic text-xl text-ink-900 mb-2">No journal volumes yet.</p>
            <p className="text-sm text-ink-muted mb-6">
              Create your first volume to save notes, photos, and coordinates on the road.
            </p>
            <MagneticCTA variant="matcha" size="md" onClick={() => setIsCreating(true)}>
              Start Your First Volume
            </MagneticCTA>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {journals.map((journal) => {
              const entryCount = journal.entries.length;
              const coverPhoto = journal.entries.find((e) => e.image)?.image;
              const lastEntry =
                journal.entries.length > 0
                  ? new Date(Math.max(...journal.entries.map((e) => e.timestamp))).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })
                  : 'New';

              return (
                <div
                  key={journal.id}
                  onClick={() => setSelectedJournalId(journal.id)}
                  className="group bg-paper-card rounded-3xl border border-leaf-rule overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:border-matcha-deep hover:shadow-[0_20px_40px_-24px_rgba(16,26,18,0.25)] flex flex-col"
                >
                  {coverPhoto && (
                    <div className="h-36 w-full overflow-hidden bg-matcha-inset">
                      <img
                        src={coverPhoto}
                        alt={journal.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                  )}
                  <div className="p-6 flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-matcha-deep font-semibold">
                        {entryCount} {entryCount === 1 ? 'ENTRY' : 'ENTRIES'} · LAST {lastEntry.toUpperCase()}
                      </p>
                      <h3 className="text-2xl font-serif text-ink-900 mt-1 leading-snug">
                        {journal.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteJournal(journal.id);
                      }}
                      aria-label={`Delete journal ${journal.title}`}
                      title="Delete Journal"
                      className="min-w-[44px] min-h-[44px] rounded-full bg-cream-canvas hover:bg-persimmon hover:text-white text-ink-muted flex items-center justify-center transition-colors shrink-0"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <EditorialToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </div>
    );
  }

  // --- VIEW: SELECTED JOURNAL (FIELD TIMELINE) ---
  return (
    <div className="w-full max-w-3xl mx-auto pb-24 animate-fade-in-up relative">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-leaf-rule pb-5 mb-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSelectedJournalId(null)}
            aria-label="Back to journal volumes"
            title="Back to Collection"
            className="min-w-[44px] min-h-[44px] rounded-full bg-paper-card border border-leaf-rule text-ink-900 hover:border-matcha-deep flex items-center justify-center transition-colors shrink-0"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
              FIELD VOLUME
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl text-ink-900 truncate">
              {selectedJournal?.title}
            </h2>
          </div>
        </div>

        <MagneticCTA variant="persimmon" size="md" onClick={() => setIsEntryModalOpen(true)}>
          + New Entry
        </MagneticCTA>
      </div>

      {/* Timeline Entries */}
      <div className="space-y-6">
        {selectedJournal?.entries && selectedJournal.entries.length > 0 ? (
          [...selectedJournal.entries]
            .sort((a, b) => b.timestamp - a.timestamp)
            .map((entry) => (
              <div key={entry.id} className="flex gap-4 group">
                <div className="flex flex-col items-center pt-7">
                  <div className="w-3 h-3 rounded-full bg-persimmon ring-4 ring-cream-canvas shrink-0" />
                  <div className="w-px bg-leaf-rule flex-1 mt-2 group-last:hidden" />
                </div>

                <article className="flex-1 bg-paper-card p-6 sm:p-7 rounded-3xl border border-leaf-rule space-y-4">
                  <div className="flex flex-wrap justify-between items-baseline gap-2 border-b border-leaf-rule pb-3">
                    <span className="font-serif italic text-lg text-ink-900">
                      {new Date(entry.timestamp).toLocaleDateString(undefined, {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">
                      {new Date(entry.timestamp).toLocaleTimeString(undefined, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {entry.location && (
                    <div className="inline-flex items-center gap-1.5 font-mono text-xs text-matcha-deep bg-acid-mint/70 px-3 py-1 rounded-full">
                      <PinIcon className="w-3.5 h-3.5 text-persimmon" />
                      <span>{entry.location.label}</span>
                    </div>
                  )}

                  {entry.image && (
                    <div className="rounded-2xl overflow-hidden border border-leaf-rule">
                      <img src={entry.image} alt="Journal entry" className="w-full h-auto object-cover max-h-96" />
                    </div>
                  )}

                  {entry.text && (
                    <p className="text-ink-700 leading-relaxed whitespace-pre-wrap text-[15px]">
                      {entry.text}
                    </p>
                  )}
                </article>
              </div>
            ))
        ) : (
          <div className="bg-paper-card border border-leaf-rule rounded-3xl p-10 text-center">
            <p className="font-serif italic text-xl text-ink-900 mb-2">The pages are open.</p>
            <p className="text-sm text-ink-muted mb-6">
              Add your first note, photo, or location stamp from this trip.
            </p>
            <MagneticCTA variant="matcha" size="md" onClick={() => setIsEntryModalOpen(true)}>
              Write First Entry
            </MagneticCTA>
          </div>
        )}
      </div>

      {/* New Entry Modal (with Escape support) */}
      <EditorialModal
        isOpen={isEntryModalOpen}
        onClose={() => setIsEntryModalOpen(false)}
        kicker="TRAVEL NOTES"
        title="New Journal Entry"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGetLocation}
              aria-label="Add current location"
              className={`min-h-[44px] px-4 py-2 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                journalLocation
                  ? 'bg-acid-mint text-matcha-deep border-matcha-deep/30'
                  : 'bg-cream-canvas text-ink-700 border-leaf-rule hover:border-matcha-deep'
              }`}
            >
              <PinIcon className="w-4 h-4 text-persimmon" />
              {isLocating ? 'Locating...' : journalLocation ? 'Location Added' : 'Add Location'}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Add photo"
              className={`min-h-[44px] px-4 py-2 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                journalImagePreview
                  ? 'bg-acid-mint text-matcha-deep border-matcha-deep/30'
                  : 'bg-cream-canvas text-ink-700 border-leaf-rule hover:border-matcha-deep'
              }`}
            >
              <CameraIcon className="w-4 h-4" />
              {journalImagePreview ? 'Change Photo' : 'Add Photo'}
            </button>
            <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />
          </div>

          {journalLocation && (
            <div className="inline-flex items-center gap-2 font-mono text-xs text-matcha-deep bg-acid-mint/70 px-3 py-1.5 rounded-full">
              <span>{journalLocation.label}</span>
              <button
                type="button"
                onClick={() => setJournalLocation(null)}
                aria-label="Remove location"
                className="hover:text-persimmon"
              >
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {journalImagePreview && (
            <div className="relative rounded-2xl overflow-hidden border border-leaf-rule">
              <img src={journalImagePreview} alt="Selected preview" className="w-full h-48 object-cover" />
              <button
                type="button"
                onClick={clearSelectedImage}
                aria-label="Remove selected photo"
                className="absolute top-2 right-2 min-w-[44px] min-h-[44px] bg-ink-900/75 text-white rounded-full flex items-center justify-center hover:bg-persimmon transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
          )}

          <textarea
            autoFocus
            className="w-full h-52 resize-none outline-none bg-cream-canvas/60 border border-leaf-rule focus:border-matcha-deep focus:bg-white rounded-2xl p-4 text-ink-900 placeholder:text-ink-muted leading-relaxed text-base transition-colors"
            placeholder="What stood out today? A café corner, a quiet street, a favorite meal..."
            value={journalText}
            onChange={(e) => setJournalText(e.target.value)}
          />

          <MagneticCTA
            variant="persimmon"
            size="lg"
            onClick={handleSaveEntry}
            disabled={(!journalText.trim() && !journalImageFile) || isSavingEntry}
            className="w-full"
          >
            {isSavingEntry ? 'Saving Entry...' : 'Save Entry'}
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