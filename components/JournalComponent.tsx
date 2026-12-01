import React, { useState, useRef } from 'react';
import { JournalEntry, Journal } from '../types';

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
  onLoginRequest
}) => {
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [newJournalTitle, setNewJournalTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  
  // New Entry Modal State
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [isSavingEntry, setIsSavingEntry] = useState(false);

  // Entry State
  const [journalText, setJournalText] = useState("");
  const [journalImagePreview, setJournalImagePreview] = useState<string | null>(null);
  const [journalImageFile, setJournalImageFile] = useState<File | null>(null);
  const [journalLocation, setJournalLocation] = useState<{lat: number, lng: number, label: string} | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedJournal = journals.find(j => j.id === selectedJournalId);

  const handleCreateSubmit = () => {
    if (newJournalTitle.trim()) {
      onCreateJournal(newJournalTitle);
      setNewJournalTitle("");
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
      alert("Geolocation is not supported by this browser.");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      setJournalLocation({
        lat,
        lng,
        label: `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`
      });
      setIsLocating(false);
    }, (error) => {
      console.error(error);
      alert("Unable to retrieve location. Please check your browser permissions.");
      setIsLocating(false);
    });
  };

  const handleSaveEntry = async () => {
    if ((!journalText.trim() && !journalImageFile) || !selectedJournalId || isSavingEntry) return;
    
    // Create entry object (image URL is populated by parent after Firebase Storage upload)
    const newEntry: JournalEntry = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      text: journalText
    };

    if (journalLocation) {
      newEntry.location = journalLocation;
    }

    setIsSavingEntry(true);
    try {
      await onAddEntry(selectedJournalId, newEntry, journalImageFile);

      // Reset Form & Close Modal
      setJournalText("");
      clearSelectedImage();
      setJournalLocation(null);
      setIsEntryModalOpen(false);
    } finally {
      setIsSavingEntry(false);
    }
  };

  // Theme configuration for the stacked cards
  const cardThemes = [
    { bg: 'bg-rose-500', text: 'text-white', badgeBorder: 'border-rose-200 text-rose-100', iconBg: 'bg-rose-700' },
    { bg: 'bg-emerald-500', text: 'text-white', badgeBorder: 'border-emerald-200 text-emerald-100', iconBg: 'bg-emerald-700' },
    { bg: 'bg-amber-400', text: 'text-navy-900', badgeBorder: 'border-navy-900/30 text-navy-800', iconBg: 'bg-amber-500' },
    { bg: 'bg-blue-500', text: 'text-white', badgeBorder: 'border-blue-200 text-blue-100', iconBg: 'bg-blue-700' },
    { bg: 'bg-indigo-500', text: 'text-white', badgeBorder: 'border-indigo-200 text-indigo-100', iconBg: 'bg-indigo-700' },
    { bg: 'bg-teal-500', text: 'text-white', badgeBorder: 'border-teal-200 text-teal-100', iconBg: 'bg-teal-700' },
  ];

  // --- VIEW: LOGIN WALL ---
  if (!currentUser) {
    return (
      <div className="w-full max-w-2xl mx-auto mt-12 px-4">
          <div className="bg-white/80 backdrop-blur-md p-10 rounded-[2.5rem] shadow-xl border border-gray-100 text-center transform transition-all hover:scale-105">
              <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-6 text-3xl shadow-inner">🔒</div>
              <h3 className="text-2xl font-bold text-navy-900 mb-3 font-serif">Captain's Journal Locked</h3>
              <p className="text-gray-500 mb-8 px-8 leading-relaxed font-sans">You must identify yourself to access the captain's private journals and field notes.</p>
              <button onClick={onLoginRequest} className="bg-navy-900 text-white px-8 py-4 rounded-xl font-bold uppercase text-xs tracking-widest hover:bg-navy-800 transition-all shadow-lg hover:shadow-xl">
                  Login / Register
              </button>
          </div>
      </div>
    );
  }

  // --- VIEW: LIST OF JOURNALS (STACKED) ---
  if (!selectedJournalId) {
    return (
      <div className="w-full max-w-2xl mx-auto pb-20 animate-fade-in-up px-4">
        {/* Header */}
        <div className="text-center mb-8">
           <h3 className="text-3xl font-serif font-bold text-navy-900 mb-1">My Journals</h3>
           <p className="text-slate-600 italic font-sans text-sm">Select a volume to open</p>
        </div>

        {/* Creation Modal */}
        {isCreating && (
           <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-navy-900/80 backdrop-blur-sm animate-fade-in-up">
                <div className="bg-white p-8 rounded-[2rem] w-full max-w-lg shadow-2xl relative border border-gray-100 transform transition-all">
                  <h4 className="font-bold text-navy-900 mb-6 text-center text-xl tracking-tight font-serif">Name your Adventure</h4>
                  <input 
                    autoFocus
                    type="text" 
                    value={newJournalTitle}
                    onChange={(e) => setNewJournalTitle(e.target.value)}
                    placeholder="e.g. Summer in Sicily"
                    className="w-full p-4 bg-gray-50 rounded-xl border-2 border-gray-100 mb-6 focus:outline-none focus:border-gold-500 focus:bg-white transition-colors text-lg font-sans text-navy-900"
                  />
                  <div className="flex justify-between items-center gap-4">
                    <button onClick={() => setIsCreating(false)} className="text-gray-400 hover:text-red-500 font-bold px-4 py-3 uppercase text-xs tracking-widest transition-colors">Cancel</button>
                    <button 
                      onClick={handleCreateSubmit}
                      disabled={!newJournalTitle.trim()}
                      className="flex-1 bg-navy-900 text-gold-500 px-8 py-4 rounded-xl font-bold uppercase text-xs tracking-widest disabled:opacity-50 hover:bg-navy-800 transition-colors shadow-lg"
                    >
                      Create Journal
                    </button>
                  </div>
               </div>
           </div>
        )}

        {/* Stacked List */}
        <div className="flex flex-col space-y-[-1.5rem] pb-24 isolate">
            {journals.length === 0 && (
                <div className="text-center py-12 opacity-50 border-2 border-dashed border-slate-200 rounded-3xl">
                    <p className="font-sans text-xl text-navy-800">No journals yet.</p>
                    <p className="text-sm mt-2 font-sans">Create one to start logging.</p>
                </div>
            )}
            
            {journals.map((journal, idx) => {
                const theme = cardThemes[idx % cardThemes.length];
                const entryCount = journal.entries.length;
                const lastEntry = journal.entries.length > 0 
                    ? new Date(Math.max(...journal.entries.map(e => e.timestamp))).toLocaleDateString(undefined, {month:'short', day:'numeric'})
                    : 'New';

                return (
                    <div 
                        key={journal.id}
                        onClick={() => setSelectedJournalId(journal.id)}
                        className={`${theme.bg} ${theme.text} p-8 rounded-3xl shadow-lg relative cursor-pointer transform transition-all duration-300 hover:-translate-y-4 hover:shadow-2xl flex items-center justify-between group border-t border-white/10`}
                        style={{ zIndex: journals.length - idx }}
                    >
                        {/* Card Content */}
                        <div className="flex-1 pr-6">
                            <h3 className="text-2xl md:text-3xl font-bold mb-4 leading-tight tracking-tight font-serif">{journal.title}</h3>
                            <div className="flex gap-3">
                                <span className={`border ${theme.badgeBorder} px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider backdrop-blur-sm`}>
                                    {entryCount} {entryCount === 1 ? 'Entry' : 'Entries'}
                                </span>
                                <span className={`border ${theme.badgeBorder} px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider backdrop-blur-sm`}>
                                    Last: {lastEntry}
                                </span>
                            </div>
                        </div>
                        
                        {/* Action Icons */}
                        <div className="flex flex-col items-center gap-2">
                             {/* Delete Button */}
                             <button 
                                onClick={(e) => { e.stopPropagation(); onDeleteJournal(journal.id); }}
                                className={`w-10 h-10 rounded-full ${theme.iconBg} bg-opacity-20 hover:bg-red-600 hover:text-white flex items-center justify-center transition-colors`}
                                title="Delete Journal"
                             >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                             </button>

                             <div className={`w-14 h-14 rounded-full ${theme.iconBg} bg-opacity-20 flex items-center justify-center group-hover:scale-110 transition-transform duration-300 shadow-inner`}>
                                <svg className="w-6 h-6 transform -rotate-45 group-hover:rotate-0 transition-transform duration-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
                             </div>
                        </div>
                    </div>
                );
            })}
        </div>

        {/* Floating Action Button for New Journal */}
        <button
            onClick={() => setIsCreating(true)}
            className="fixed bottom-32 right-6 md:bottom-10 md:right-10 w-16 h-16 bg-navy-900 text-gold-500 rounded-full shadow-2xl flex items-center justify-center hover:scale-110 transition-transform z-50 border-2 border-gold-500 group"
            title="Create New Journal"
        >
            <svg className="w-8 h-8 transition-transform group-hover:rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
        </button>

      </div>
    );
  }

  // --- VIEW: SELECTED JOURNAL (TIMELINE) ---
  return (
    <div className="w-full max-w-4xl mx-auto pb-32 animate-fade-in-up relative">
        
        {/* Header */}
        <div className="relative flex items-center justify-center mb-8 px-4 min-h-[50px]">
            <button 
                onClick={() => setSelectedJournalId(null)} 
                className="absolute left-0 md:left-4 top-1/2 -translate-y-1/2 text-navy-700 hover:text-gold-600 p-2 rounded-full hover:bg-slate-100 transition-all z-20"
                title="Back to Collection"
            >
               <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
            </button>
            <h3 className="font-serif font-bold text-3xl md:text-4xl text-navy-900 uppercase tracking-[0.2em] text-center border-b-4 border-gold-500 pb-2 px-6">
                {selectedJournal?.title}
            </h3>
        </div>

        {/* Timeline Entries */}
        <div className="px-4 space-y-8">
            {selectedJournal?.entries && selectedJournal.entries.length > 0 ? (
                [...selectedJournal.entries].sort((a,b) => b.timestamp - a.timestamp).map((entry) => (
                    <div key={entry.id} className="flex gap-4 group">
                        {/* Timeline Connector */}
                        <div className="flex flex-col items-center">
                            <div className="w-3 h-3 rounded-full bg-gold-500 ring-4 ring-white shadow-sm mt-8 z-10"></div>
                            <div className="w-0.5 bg-gray-200 flex-1 -mt-2 group-last:hidden"></div>
                        </div>

                        {/* Entry Card */}
                        <div className="flex-1 bg-white p-6 md:p-8 rounded-[2rem] shadow-lg border border-gray-100 hover:shadow-xl transition-shadow relative overflow-hidden">
                             {/* Date Header */}
                             <div className="flex justify-between items-baseline mb-4 border-b border-gray-100 pb-3">
                                <span className="font-bold text-navy-900 font-serif text-lg">
                                    {new Date(entry.timestamp).toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'})}
                                </span>
                                <span className="text-xs text-gray-400 font-bold uppercase tracking-wider">
                                    {new Date(entry.timestamp).toLocaleTimeString(undefined, {hour: '2-digit', minute:'2-digit'})}
                                </span>
                             </div>

                             {/* Location Tag */}
                             {entry.location && (
                                 <div className="mb-4 text-xs font-bold text-slate-500 flex items-center uppercase tracking-wider">
                                     <span className="mr-1 text-gold-500">📍</span> {entry.location.label}
                                 </div>
                             )}

                             {/* Image */}
                             {entry.image && (
                                 <div className="mb-6 rounded-2xl overflow-hidden shadow-md">
                                     <img src={entry.image} alt="Entry visual" className="w-full h-auto object-cover max-h-96" />
                                 </div>
                             )}

                             {/* Text Content */}
                             <p className="text-gray-700 leading-loose font-sans whitespace-pre-wrap">
                                 {entry.text}
                             </p>
                        </div>
                    </div>
                ))
            ) : (
                <div className="flex flex-col items-center justify-center py-20 opacity-40">
                    <div className="w-24 h-24 bg-gray-200 rounded-full flex items-center justify-center mb-4">
                        <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                    </div>
                    <p className="font-serif text-xl text-navy-900">The pages are empty.</p>
                    <p className="text-sm">Tap the + button to log your first discovery.</p>
                </div>
            )}
        </div>

        {/* Floating Action Button for New Entry */}
        <button
            onClick={() => setIsEntryModalOpen(true)}
            className="fixed bottom-32 right-6 md:bottom-10 md:right-10 w-16 h-16 bg-navy-900 text-gold-500 rounded-full shadow-2xl flex items-center justify-center hover:scale-110 transition-transform z-50 border-2 border-gold-500 group"
            title="Add New Entry"
        >
            <svg className="w-8 h-8 transition-transform group-hover:rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
        </button>

        {/* New Entry Modal */}
        {isEntryModalOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-navy-900/80 backdrop-blur-sm animate-fade-in-up">
                <div className="bg-white rounded-[2rem] w-full max-w-2xl shadow-2xl overflow-hidden relative border border-gray-100 flex flex-col max-h-[90vh]">
                    
                    {/* Modal Header */}
                    <div className="bg-gray-50 px-6 py-4 flex justify-between items-center border-b border-gray-100">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">New Entry Log</span>
                        <div className="flex items-center gap-3">
                            <button 
                                onClick={handleGetLocation} 
                                className={`p-2 rounded-full transition-colors ${journalLocation ? 'text-green-500 bg-green-50' : 'text-gray-400 hover:bg-gray-200'}`}
                                title="Add Location"
                            >
                                    {isLocating ? <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" opacity="0.3"></circle><path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> : <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>}
                            </button>
                            <button 
                                onClick={() => fileInputRef.current?.click()}
                                className={`p-2 rounded-full transition-colors ${journalImagePreview ? 'text-blue-500 bg-blue-50' : 'text-gray-400 hover:bg-gray-200'}`}
                                title="Add Photo"
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                            </button>
                            <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />
                            
                            <div className="w-px h-6 bg-gray-200 mx-1"></div>
                            
                            <button 
                                onClick={() => setIsEntryModalOpen(false)}
                                className="text-gray-400 hover:text-navy-900 transition-colors p-2"
                            >
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                            </button>
                        </div>
                    </div>

                    {/* Modal Content - Scrollable if needed */}
                    <div className="p-6 overflow-y-auto">
                        {journalLocation && (
                            <div className="mb-4 text-xs font-bold text-green-600 flex items-center bg-green-50 w-fit px-3 py-1 rounded-full">
                                <span className="mr-1">📍</span> {journalLocation.label}
                                <button onClick={() => setJournalLocation(null)} className="ml-2 hover:text-green-800">×</button>
                            </div>
                        )}
                        
                        {journalImagePreview && (
                            <div className="mb-4 relative rounded-xl overflow-hidden group">
                                <img src={journalImagePreview} alt="Preview" className="w-full h-48 object-cover" />
                                <button 
                                    onClick={clearSelectedImage}
                                    className="absolute top-2 right-2 bg-black/50 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                                </button>
                            </div>
                        )}

                        <textarea
                            autoFocus
                            className="w-full h-64 resize-none outline-none text-navy-800 placeholder-gray-300 font-sans leading-relaxed text-lg bg-transparent"
                            placeholder="What did you discover today?"
                            value={journalText}
                            onChange={(e) => setJournalText(e.target.value)}
                        ></textarea>
                    </div>

                    {/* Modal Footer */}
                    <div className="p-4 bg-gray-50 border-t border-gray-100">
                        <button 
                            onClick={handleSaveEntry}
                            disabled={(!journalText.trim() && !journalImageFile) || isSavingEntry}
                            className="w-full bg-navy-900 text-gold-500 py-4 rounded-xl font-bold uppercase text-xs tracking-widest hover:bg-navy-800 disabled:opacity-50 transition-all shadow-md"
                        >
                            {isSavingEntry ? 'Saving Entry...' : 'Log Entry'}
                        </button>
                    </div>

                </div>
            </div>
        )}

    </div>
  );
};