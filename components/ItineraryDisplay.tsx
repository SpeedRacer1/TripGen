import React, { useState, useEffect, useRef } from 'react';
import { GeneratedResponse, TripOption, TripFormData, ActivityDetail } from '../types';
import L from 'leaflet';
import * as XLSX from 'xlsx';

interface ItineraryDisplayProps {
  data: GeneratedResponse;
  formData: TripFormData;
  onReset: () => void;
  onBack: () => void;
  onRefine: (instructions: string) => void;
  onSave: () => void;
  isSaved: boolean;
  getShareLink: () => Promise<string>;
  isStreaming?: boolean;
  isGeneratingOption2?: boolean;
  onGenerateOption2?: () => void;
}

// Collapsible Day Card Component
const DayCard: React.FC<{ day: any, defaultOpen: boolean }> = ({ day, defaultOpen }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);

    return (
        <div className="bg-white rounded-[2rem] shadow-lg overflow-hidden border border-gray-100 hover:shadow-xl transition-shadow">
            <div 
                className="bg-navy-900 p-6 flex items-center justify-between cursor-pointer group"
                onClick={() => setIsOpen(!isOpen)}
            >
                <div className="flex items-center">
                    <span className="text-gold-500 font-bold text-2xl mr-3 font-serif">{day.day}</span>
                    <span className="text-white/60 text-sm uppercase tracking-widest">{day.date}</span>
                    {day.mainTransport && <span className="ml-3 text-[10px] font-bold bg-white/10 text-white px-3 py-1 rounded-full hidden sm:inline-block">{day.mainTransport}</span>}
                </div>
                <div className={`transform transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}>
                    <svg className="w-6 h-6 text-gold-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                </div>
            </div>
            
            {/* Collapsible Content */}
            <div className={`transition-all duration-500 ease-in-out overflow-hidden ${isOpen ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'}`}>
                <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-gray-100 p-6">
                    {['Morning', 'Afternoon', 'Evening'].map((period, pIdx) => {
                        const activities = pIdx === 0 ? day.morning : pIdx === 1 ? day.afternoon : day.evening;
                        return (
                            <div key={period} className="p-4 md:p-6">
                                <h4 className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-4">{period}</h4>
                                {activities.length > 0 ? activities.map((act: any, i: number) => (
                                    <div key={i} className="mb-5 last:mb-0 group">
                                        <div className="font-bold text-navy-900 mb-1 group-hover:text-gold-600 transition-colors">{act.title}</div>
                                        <div className="text-xs text-gray-400 mb-1">📍 {act.location}</div>
                                        <p className="text-sm text-gray-600 leading-relaxed mb-2">{act.description}</p>
                                        <a href={act.link} target="_blank" rel="noreferrer" className="text-xs font-bold text-navy-400 hover:text-navy-900">Details &rarr;</a>
                                    </div>
                                )) : <p className="text-sm text-gray-300 italic">Free time</p>}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

// Action Button Component
const ActionButton: React.FC<{ icon: React.ReactNode, label: string, onClick: () => void, active?: boolean }> = ({ icon, label, onClick, active }) => (
    <button onClick={onClick} className="flex flex-col items-center gap-2 group min-w-[60px]">
        <div className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300 shadow-md ${active ? 'bg-gold-500 text-navy-900 ring-4 ring-gold-100' : 'bg-white text-navy-900 group-hover:bg-navy-900 group-hover:text-gold-500'}`}>
            {icon}
        </div>
        <span className={`text-[10px] font-bold uppercase tracking-widest transition-colors ${active ? 'text-navy-900' : 'text-gray-400 group-hover:text-navy-900'}`}>{label}</span>
    </button>
);

export const ItineraryDisplay: React.FC<ItineraryDisplayProps> = ({ 
  data, 
  formData, 
  onReset, 
  onBack,
  onRefine, 
  onSave, 
  isSaved, 
  getShareLink,
  isStreaming = false,
  isGeneratingOption2 = false,
  onGenerateOption2
}) => {
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [generatedLink, setGeneratedLink] = useState("");
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [showRefineModal, setShowRefineModal] = useState(false);
  const [refineText, setRefineText] = useState("");
  const [activeSection, setActiveSection] = useState('overview');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const prevOptionsLengthRef = useRef(data.options.length);

  // Auto-switch to Option 2 as soon as it starts streaming in
  useEffect(() => {
    if (data.options.length > prevOptionsLengthRef.current && data.options.length >= 2) {
      setSelectedOptionIndex(1);
    } else if (selectedOptionIndex >= data.options.length) {
      setSelectedOptionIndex(0);
    }
    prevOptionsLengthRef.current = data.options.length;
  }, [data.options.length, selectedOptionIndex]);
  
  const selectedOption: TripOption = data.options[selectedOptionIndex] || data.options[0];

  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY + 200; 
      const sections = ['overview', 'daily-log', 'visual-log', 'accommodations', 'resources', 'map'];
      for (const section of sections) {
        const element = document.getElementById(section);
        if (element && element.offsetTop <= scrollPosition && (element.offsetTop + element.offsetHeight) > scrollPosition) {
          setActiveSection(section);
          break;
        }
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Generate Link when modal opens
  useEffect(() => {
    if (showShareModal && !generatedLink) {
        setIsGeneratingLink(true);
        getShareLink().then(link => {
            setGeneratedLink(link);
            setIsGeneratingLink(false);
        });
    }
  }, [showShareModal]);

  // Toast Timer
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  useEffect(() => {
    if (isStreaming) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
    if (!mapContainerRef.current || !selectedOption) return;
    const map = L.map(mapContainerRef.current).setView([0, 0], 2);
    mapInstanceRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    const markers: L.Layer[] = [];
    const addMarker = (lat: number, lng: number, title: string) => {
      const marker = L.circleMarker([lat, lng], {
        radius: 8,
        fillColor: "#d4af37",
        color: "#0a192f",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.8
      }).addTo(map);
      const popupEl = document.createElement('b');
      popupEl.textContent = title;
      marker.bindPopup(popupEl);
      markers.push(marker);
    };

    selectedOption.schedule.forEach(day => {
      [...day.morning, ...day.afternoon, ...day.evening].forEach(act => {
        if (act.coordinates) addMarker(act.coordinates.lat, act.coordinates.lng, act.title);
      });
    });

    if (markers.length > 0) {
      const group = L.featureGroup(markers);
      map.fitBounds(group.getBounds(), { padding: [50, 50] });
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [selectedOptionIndex, data, isStreaming]);

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    data.options.forEach((opt, idx) => {
      const rows = [];
      rows.push(["Date", "Day", "Time of Day", "Activity", "Location", "Description", "Link"]);
      opt.schedule.forEach(day => {
         const processSlot = (slotName: string, items: any[]) => {
           items.forEach(item => rows.push([day.date, day.day, slotName, item.title, item.location, item.description, item.link]));
         };
         processSlot("Morning", day.morning);
         processSlot("Afternoon", day.afternoon);
         processSlot("Evening", day.evening);
      });
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, `Option ${idx + 1}`);
    });
    XLSX.writeFile(wb, `${selectedOption.tripTitle.substring(0, 20)}_Plan.xlsx`);
    setToastMessage("Excel file downloaded");
  };
  
  const copyShareLink = () => {
    navigator.clipboard.writeText(generatedLink).then(() => setToastMessage("Link copied to clipboard!"));
  };

  const shareViaNative = () => {
      if (navigator.share) {
          navigator.share({
              title: selectedOption.tripTitle,
              text: `Check out this trip to ${formData.destination}!`,
              url: generatedLink
          }).catch(console.error);
      } else {
          setToastMessage("Share not supported on this device");
      }
  };

  const shareViaWhatsApp = () => {
      const text = `Check out this trip to ${formData.destination}: ${generatedLink}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const shareViaMessenger = () => {
     window.location.href = `fb-messenger://share/?link=${encodeURIComponent(generatedLink)}`;
  };

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) {
      const offset = 120;
      const elementPosition = el.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - offset;
      window.scrollTo({ top: offsetPosition, behavior: "smooth" });
    }
  };

  const navItems = [
    { id: 'overview', label: 'Briefing' },
    { id: 'daily-log', label: 'Course' },
    { id: 'visual-log', label: 'Sights' },
    { id: 'accommodations', label: 'Berths' },
    { id: 'resources', label: 'Intel' },
    { id: 'map', label: 'Chart' }
  ];

  const uniqueActivities = React.useMemo(() => {
    const allActivities: ActivityDetail[] = [];
    selectedOption.schedule.forEach(day => {
      allActivities.push(...day.morning, ...day.afternoon, ...day.evening);
    });
    const seen = new Set();
    return allActivities.filter(act => {
      const key = `${act.title}|${act.location}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 10);
  }, [selectedOption]);

  return (
    <div className="w-full max-w-6xl mx-auto pb-32 relative">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-24 left-1/2 transform -translate-x-1/2 bg-navy-900 text-white px-6 py-3 rounded-full shadow-2xl z-[70] animate-fade-in-up border border-gold-500/50 flex items-center gap-2">
            <svg className="w-5 h-5 text-gold-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
            <span className="text-xs font-bold uppercase tracking-widest">{toastMessage}</span>
        </div>
      )}

      {/* Header Row: Back Button + Options */}
      <div className="relative flex items-center justify-center mb-8 px-4">
          <button 
              onClick={onBack}
              className="absolute left-0 text-navy-700 hover:text-gold-600 p-2 rounded-full hover:bg-white/50 transition-all z-20"
              title="Back to Planner"
          >
             <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
          </button>

          {/* Option Pills */}
          <div className="flex gap-2 md:gap-3 overflow-x-auto no-scrollbar py-2 max-w-[75%] md:max-w-none justify-start md:justify-center px-2 items-center">
            {data.options.map((option, idx) => (
              <button
                key={idx}
                onClick={() => setSelectedOptionIndex(idx)}
                className={`whitespace-nowrap px-4 md:px-6 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all duration-300 transform hover:scale-105
                  ${selectedOptionIndex === idx 
                    ? 'bg-navy-900 text-gold-500 shadow-lg ring-2 ring-offset-2 ring-navy-900' 
                    : 'bg-white text-navy-600 hover:bg-gray-50 shadow-sm'}`}
              >
                Option {idx + 1}
              </button>
            ))}

            {/* Lazy Option 2 Button (Optimization 1) */}
            {data.options.length === 1 && onGenerateOption2 && (
              <button
                onClick={onGenerateOption2}
                disabled={isStreaming || isGeneratingOption2}
                className="whitespace-nowrap px-4 md:px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest transition-all duration-300 border-2 border-dashed border-gold-500 text-navy-900 bg-parchment-100 hover:bg-gold-500 hover:text-navy-900 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isGeneratingOption2 ? (
                  <>
                    <span className="inline-block w-3 h-3 rounded-full border-2 border-navy-900 border-t-transparent animate-spin" />
                    Charting Option 2...
                  </>
                ) : (
                  '+ Option 2'
                )}
              </button>
            )}
          </div>
      </div>

      {/* Progressive Streaming Status Banner (Optimization 2) */}
      {isStreaming && (
        <div className="flex justify-center mb-6 animate-fade-in">
          <div className="inline-flex items-center gap-2.5 bg-navy-900/95 text-gold-500 px-5 py-2 rounded-full shadow-lg border border-gold-500/30 text-[11px] font-bold uppercase tracking-widest">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-gold-500 border-t-transparent animate-spin" />
            <span>
              {selectedOption.schedule.length === 0
                ? 'Charting Day 1...'
                : `Charting remaining days (${selectedOption.schedule.length} ready)...`}
            </span>
          </div>
        </div>
      )}

      {/* Floating Dock Nav */}
      <div className="sticky top-20 md:top-6 z-40 flex justify-center mb-10 pointer-events-none transition-[top]">
         <div className="pointer-events-auto bg-navy-900/90 backdrop-blur-md rounded-full p-1.5 shadow-2xl flex space-x-1 border border-white/10 overflow-x-auto max-w-[95vw] no-scrollbar">
            {navItems.map((item) => (
               <button 
                  key={item.id}
                  onClick={() => scrollToSection(item.id)}
                  className={`
                    px-5 py-2.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all duration-300 whitespace-nowrap
                    ${activeSection === item.id 
                      ? 'bg-gold-500 text-navy-900 shadow-md transform scale-105' 
                      : 'text-gray-400 hover:text-white hover:bg-white/10'}
                  `}
               >
                  {item.label}
               </button>
            ))}
         </div>
      </div>

      <div className="space-y-8 animate-fade-in-up"> 

        {/* Overview Card */}
        <div id="overview" className="bg-white p-10 rounded-[2.5rem] shadow-xl border border-gray-100 text-center relative overflow-hidden group">
          <div className="relative z-10">
            <h2 className="text-4xl md:text-5xl font-serif font-bold text-navy-900 mb-6 tracking-tight leading-tight">{selectedOption.tripTitle}</h2>
            <p className="text-lg text-gray-600 font-sans max-w-3xl mx-auto leading-relaxed">
              {selectedOption.summary}
            </p>
            
            {/* New Icon Action Buttons Row */}
            <div className="mt-8 flex items-center justify-center gap-6 md:gap-10">
                <ActionButton 
                    icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"></path></svg>}
                    label="Refine"
                    onClick={() => setShowRefineModal(true)}
                />
                 <ActionButton 
                    icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"></path></svg>}
                    label="Share"
                    onClick={() => { setShowShareModal(true); setGeneratedLink(""); }}
                />
                 <ActionButton 
                    active={isSaved}
                    icon={<svg className="w-5 h-5" fill={isSaved ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"></path></svg>}
                    label={isSaved ? "Saved" : "Save"}
                    onClick={onSave}
                />
                 <ActionButton 
                    icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>}
                    label="Export"
                    onClick={handleExportExcel}
                />
            </div>
            
            <button onClick={onReset} className="mt-8 text-red-400 hover:text-red-600 text-[10px] font-bold uppercase tracking-widest opacity-60 hover:opacity-100 transition-opacity">
              Reset Planner
            </button>
          </div>
          <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-gold-500/10 to-transparent rounded-bl-full -mr-16 -mt-16"></div>
        </div>

        {/* ... (Rest of components are same as before) ... */}
        {/* Travel Tips Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
           <div className="bg-white p-8 rounded-[2rem] shadow-lg border border-gray-100 hover:shadow-xl transition-shadow">
             <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center text-2xl mb-4">🌤️</div>
             <h4 className="font-bold text-navy-900 mb-2">Conditions</h4>
             <p className="text-gray-600 text-sm whitespace-pre-line leading-relaxed">{selectedOption.travelTips.weatherExpectations}</p>
           </div>
           <div className="bg-white p-8 rounded-[2rem] shadow-lg border border-gray-100 hover:shadow-xl transition-shadow">
             <div className="w-12 h-12 bg-gold-100 rounded-2xl flex items-center justify-center text-2xl mb-4">💡</div>
             <h4 className="font-bold text-navy-900 mb-2">Captain's Notes</h4>
             <div className="space-y-2 text-sm text-gray-600">
                <p><span className="font-bold text-navy-700">Cost:</span> {selectedOption.travelTips.typicalPricing}</p>
                <p><span className="font-bold text-navy-700">Etiquette:</span> {selectedOption.travelTips.languageAndEtiquette}</p>
                <p><span className="font-bold text-navy-700">Food:</span> {selectedOption.travelTips.foodAndDrink}</p>
             </div>
           </div>
        </div>

        {/* Daily Log - Collapsible */}
        <div id="daily-log" className="space-y-6 scroll-mt-32">
          {selectedOption.schedule.map((day, idx) => (
             <DayCard key={idx} day={day} defaultOpen={idx === 0} />
          ))}
        </div>

        {/* Visual Log */}
        <div id="visual-log" className="py-6 scroll-mt-32">
           <h3 className="text-navy-900 font-serif font-bold text-2xl mb-6 ml-4">Visual Highlights</h3>
           <div className="flex overflow-x-auto snap-x snap-mandatory space-x-6 pb-8 px-4 custom-scrollbar">
              {uniqueActivities.map((act, i) => (
                <a 
                  key={i} 
                  href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(act.title + " " + act.location)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="snap-center shrink-0 w-72 h-80 bg-white shadow-lg rounded-[2rem] overflow-hidden border border-gray-100 relative group"
                >
                  <div className="absolute inset-0 bg-navy-900 flex items-center justify-center group-hover:scale-105 transition-transform duration-500">
                     <span className="text-6xl opacity-20">📷</span>
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/80 to-transparent pt-20">
                    <p className="font-bold text-white text-lg leading-tight">{act.title}</p>
                    <p className="text-xs text-white/70 uppercase tracking-wider mt-1">{act.location}</p>
                  </div>
                </a>
              ))}
          </div>
        </div>

        {/* Accommodations */}
        <div id="accommodations" className="scroll-mt-32">
          <h3 className="text-navy-900 font-serif font-bold text-2xl mb-6 ml-4">Recommended Stays</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {selectedOption.accommodations?.map((acc, i) => (
              <div key={i} className="bg-white p-8 rounded-[2.5rem] shadow-lg border border-gray-100 hover:-translate-y-2 transition-transform duration-300">
                  <div className="flex justify-between items-start mb-4">
                    <span className={`text-[10px] px-3 py-1 rounded-full font-bold uppercase tracking-wide
                      ${acc.type === 'Budget' ? 'bg-green-100 text-green-700' : 
                        acc.type === 'Luxury' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                      {acc.type}
                    </span>
                    <span className="text-xs font-bold text-gold-600">{acc.estimatedCost}</span>
                  </div>
                  <h4 className="font-bold text-xl text-navy-900 mb-2">{acc.name}</h4>
                  <p className="text-sm text-gray-600 mb-6 leading-relaxed">{acc.description}</p>
                  <a 
                    href={`https://www.booking.com/searchresults.html?ss=${encodeURIComponent(acc.name + " " + formData.destination)}`} 
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full text-center py-3 rounded-xl bg-gray-50 text-navy-900 text-xs font-bold uppercase tracking-widest hover:bg-navy-900 hover:text-white transition-colors"
                  >
                    Check Availability
                  </a>
              </div>
            ))}
          </div>
        </div>

        {/* Resources & Map */}
        <div className="grid md:grid-cols-3 gap-8">
           <div id="resources" className="md:col-span-1 bg-navy-900 text-white p-8 rounded-[2.5rem] shadow-xl">
              <h3 className="font-serif font-bold text-2xl mb-6 text-gold-500">Intel</h3>
              <div className="space-y-4">
                {selectedOption.resources?.map((res, i) => (
                  <a key={i} href={res.url} target="_blank" rel="noreferrer" className="block p-4 rounded-2xl bg-white/10 hover:bg-white/20 transition-colors">
                     <p className="font-bold text-sm mb-1">{res.title}</p>
                     <p className="text-[10px] uppercase tracking-widest opacity-60">{res.source}</p>
                  </a>
                ))}
              </div>
           </div>
           
           <div id="map" className="md:col-span-2 bg-white p-4 rounded-[2.5rem] shadow-xl border border-gray-100 h-96 relative z-0">
             <div ref={mapContainerRef} className="w-full h-full rounded-[2rem] z-0"></div>
           </div>
        </div>
      
      </div>

      {/* Simplified Modals */}
      {(showShareModal || showRefineModal) && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in-up">
           <div className="bg-white p-8 rounded-[2rem] shadow-2xl max-w-md w-full relative">
              {showShareModal ? (
                 <>
                  <h3 className="text-2xl font-bold text-navy-900 mb-6 text-center">Share Voyage</h3>
                  {isGeneratingLink ? (
                      <div className="flex flex-col items-center justify-center py-8">
                          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-gold-500 mb-4"></div>
                          <p className="text-xs text-gray-500 font-bold uppercase tracking-widest">Generating Link...</p>
                      </div>
                  ) : (
                      <>
                        <div className="bg-gray-100 p-3 rounded-xl text-xs text-gray-500 break-all mb-6 font-mono border border-gray-200">{generatedLink}</div>
                        <div className="flex justify-center gap-6 mb-8">
                           {/* Copy Link */}
                           <button onClick={copyShareLink} className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100" title="Copy Link">
                              <svg className="w-7 h-7 text-navy-900" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"></path></svg>
                           </button>

                           {/* WhatsApp */}
                           <button onClick={shareViaWhatsApp} className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100" title="Share via WhatsApp">
                              <svg className="w-8 h-8 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.008-.57-.008-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                           </button>

                           {/* Facebook Messenger */}
                           <button onClick={shareViaMessenger} className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100" title="Share via Messenger">
                              <svg className="w-8 h-8 text-[#0084FF]" viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M12 2C6.486 2 2 6.132 2 11.235c0 2.903 1.667 5.503 4.295 7.172.22.14.373.375.373.65v2.175a.69.69 0 001.07.575l2.766-1.758a.986.986 0 01.536-.157c.307.03.62.046.938.046 5.514 0 10-4.133 10-9.235C22 6.132 17.514 2 12 2zm1.26 12.355l-2.455-2.614-4.782 2.62c-.528.29-1.127-.406-.777-.905l5.05-7.203c.27-.384.79-.475 1.166-.204l2.454 1.766 4.67-2.558c.535-.292 1.134.42.775.922l-4.99 6.966a.822.822 0 01-1.11.21z"/>
                              </svg>
                           </button>
                           
                           {/* Native Share */}
                           {typeof navigator !== 'undefined' && !!navigator.share && (
                                <button onClick={shareViaNative} className="w-16 h-16 rounded-full bg-white flex items-center justify-center hover:scale-110 transition-transform shadow-lg border-2 border-transparent hover:border-gray-100" title="More Options">
                                   <svg className="w-7 h-7 text-gray-600" fill="currentColor" viewBox="0 0 24 24"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z"/></svg>
                                </button>
                           )}
                        </div>
                        <button onClick={() => setShowShareModal(false)} className="w-full text-gray-400 font-bold text-xs uppercase tracking-widest hover:text-navy-900">Close</button>
                      </>
                  )}
                 </>
              ) : (
                 <>
                  <h3 className="text-2xl font-bold text-navy-900 mb-4">Refine Course</h3>
                  <textarea 
                    value={refineText}
                    onChange={(e) => setRefineText(e.target.value)}
                    className="w-full bg-gray-50 p-4 rounded-xl text-base mb-4 focus:ring-2 focus:ring-gold-500 outline-none"
                    placeholder="e.g. Less museums, more hiking..."
                    rows={4}
                  />
                  <button 
                    onClick={() => { onRefine(refineText); setShowRefineModal(false); setRefineText(""); }}
                    className="w-full bg-navy-900 text-white py-4 rounded-xl font-bold uppercase text-xs tracking-widest mb-2"
                  >
                    Regenerate
                  </button>
                  <button onClick={() => setShowRefineModal(false)} className="w-full text-gray-400 font-bold text-xs uppercase tracking-widest hover:text-navy-900">Cancel</button>
                 </>
              )}
           </div>
        </div>
      )}

    </div>
  );
};