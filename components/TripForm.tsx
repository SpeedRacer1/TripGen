import React, { useEffect, useState } from 'react';
import {
  TripFormData,
  AdventureMode,
  UserSettings,
  TripPace,
  TripBudget,
  TRIP_PACES,
  TRIP_BUDGETS,
} from '../types';

interface TripFormProps {
  formData: TripFormData;
  setFormData: React.Dispatch<React.SetStateAction<TripFormData>>;
  onSubmit: () => void;
  isLoading: boolean;
  userSettings: UserSettings;
}

const DESTINATION_EXAMPLES = [
  'Tokyo & Kyoto, Japan',
  'Amalfi Coast, Italy',
  'Lisbon & Porto, Portugal',
  'Banff & Jasper, Canada',
  'Reykjavik & South Coast, Iceland',
];

const PACE_META: Record<TripPace, { caption: string }> = {
  Relaxed: { caption: 'Unhurried' },
  Balanced: { caption: 'Steady' },
  Packed: { caption: 'Full Sail' },
};

const BUDGET_META: Record<TripBudget, { symbol: string }> = {
  Budget: { symbol: '$' },
  'Mid-Range': { symbol: '$$' },
  Luxury: { symbol: '$$$' },
};

const ADVENTURE_ICONS: Record<AdventureMode, React.ReactNode> = {
  [AdventureMode.FAMILY]: (
    <svg className="w-6 h-6 md:w-7 md:h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"></path></svg>
  ),
  [AdventureMode.SOLO]: (
    <svg className="w-6 h-6 md:w-7 md:h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
  ),
  [AdventureMode.DAREDEVIL]: (
    <svg className="w-6 h-6 md:w-7 md:h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9.879 16.121A3 3 0 1012.015 11L11 14H9c0 .768.293 1.536.879 2.121z"></path></svg>
  ),
  [AdventureMode.MIXED]: (
    <svg className="w-6 h-6 md:w-7 md:h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"></path></svg>
  )
};

export const TripForm: React.FC<TripFormProps> = ({ formData, setFormData, onSubmit, isLoading, userSettings }) => {
  const [errors, setErrors] = useState<{ [key: string]: string }>({});

  const selectedPace: TripPace = formData.pace || 'Balanced';
  const selectedBudget: TripBudget = formData.budget || 'Mid-Range';

  // Auto-fill preferences if empty and settings exist
  useEffect(() => {
    if (!formData.preferences && userSettings.defaultPreferences) {
      setFormData(prev => ({ ...prev, preferences: userSettings.defaultPreferences }));
    }
  }, [userSettings.defaultPreferences, formData.preferences, setFormData]);

  const handleChange = (field: keyof TripFormData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear error for this field if it exists
    if (errors[field]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  const validateAndSubmit = () => {
    const newErrors: { [key: string]: string } = {};

    if (!formData.destination.trim() || formData.destination.trim().length < 2) {
      newErrors.destination = "Enter a city, region, or multi-city route.";
    }

    if (!formData.startDate) {
      newErrors.startDate = "Required";
    }

    if (!formData.endDate) {
      newErrors.endDate = "Required";
    }

    if (formData.startDate && formData.endDate && formData.startDate > formData.endDate) {
      newErrors.endDate = "Return cannot be before departure.";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length === 0) {
      onSubmit();
    }
  };

  const handleTravelerCount = (delta: number) => {
    const newCount = Math.max(1, Math.min(20, formData.travelers.count + delta));

    const currentAges = formData.travelers.ages.split(',').map(s => s.trim()).filter(s => s);
    let newAges: string[] = [];

    if (newCount > currentAges.length) {
      newAges = [...currentAges, ...Array(newCount - currentAges.length).fill('25')];
    } else {
      newAges = currentAges.slice(0, newCount);
    }

    setFormData(prev => ({
      ...prev,
      travelers: {
        count: newCount,
        ages: newAges.join(', ')
      }
    }));
  };

  const handleAgeChange = (index: number, age: string) => {
    const currentAges = formData.travelers.ages.split(',').map(s => s.trim());
    while (currentAges.length < formData.travelers.count) currentAges.push('25');
    currentAges[index] = age;
    setFormData(prev => ({
      ...prev,
      travelers: { ...prev.travelers, ages: currentAges.join(', ') }
    }));
  };

  const ageOptions = Array.from({ length: 100 }, (_, i) => i + 1);
  const currentAgesArray = formData.travelers.ages.split(',').map(s => s.trim()).filter(s => s);

  return (
    <div className="max-w-xl mx-auto perspective-1000 animate-fade-in-up">
       <div className="bg-white rounded-[2.5rem] shadow-2xl overflow-hidden relative border border-white/20">

          {/* Header - Compacted for Mobile */}
          <div className="bg-navy-900 p-6 pt-6 pb-10 md:p-8 md:pt-8 md:pb-12 relative overflow-hidden text-center">
             {/* Decorative background elements */}
             <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full pointer-events-none">
                <div className="w-64 h-64 bg-gold-500/10 rounded-full blur-3xl absolute top-0 left-10"></div>
                <div className="w-64 h-64 bg-blue-500/10 rounded-full blur-3xl absolute bottom-0 right-10"></div>
                <div className="absolute top-4 right-4 opacity-10">
                   <svg className="w-24 h-24 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="0.5" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
                </div>
             </div>

             <div className="relative z-10">
                <span className="inline-block py-1 px-3 rounded-full bg-white/10 text-gold-500 text-[10px] font-bold uppercase tracking-[0.2em] mb-1 backdrop-blur-md border border-white/10 shadow-lg">
                    AI Voyage Planner
                </span>
                <h2 className="text-2xl md:text-3xl font-serif font-bold text-white tracking-tight leading-tight">
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-gold-400 to-amber-200">Chart Your Course</span>
                </h2>
             </div>
          </div>

          {/* Form Body - Overlapping header */}
          <div className="relative z-20 -mt-8 md:-mt-6 px-4 pb-6 md:px-10 md:pb-10 space-y-4 md:space-y-6">

             {/* Free-Text Destination Input - Ticket Style */}
             <div>
                 <div className={`bg-white p-2 rounded-3xl shadow-lg border transition-colors ${errors.destination ? 'border-red-400 bg-red-50' : 'border-gray-100'}`}>
                    <div className="relative group">
                        <div className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors pointer-events-none ${errors.destination ? 'text-red-400' : 'text-navy-700/50 group-focus-within:text-gold-500'}`}>
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                        </div>
                        <input
                            type="text"
                            value={formData.destination}
                            onChange={(e) => handleChange('destination', e.target.value)}
                            placeholder="City, region, or route (e.g. Tokyo & Kyoto)"
                            aria-label="Destination"
                            className="w-full min-h-[52px] bg-transparent hover:bg-white/50 focus:bg-white text-navy-900 font-serif font-bold text-base md:text-xl py-3 md:py-4 pl-14 pr-10 rounded-2xl outline-none border-2 border-transparent focus:border-gold-500 transition-all placeholder:font-sans placeholder:font-normal placeholder:text-gray-400 placeholder:text-sm md:placeholder:text-base"
                        />
                        {formData.destination && (
                          <button
                            type="button"
                            onClick={() => handleChange('destination', '')}
                            aria-label="Clear destination"
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-navy-900 hover:bg-gray-100 transition-colors"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                          </button>
                        )}
                    </div>
                 </div>
                 {/* Quick inspiration chips */}
                 <div className="flex gap-2 overflow-x-auto no-scrollbar pt-2.5 pb-1 px-1">
                    {DESTINATION_EXAMPLES.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => handleChange('destination', example)}
                        className={`shrink-0 px-3 py-1.5 min-h-[34px] rounded-full text-[11px] font-bold transition-all border ${
                          formData.destination === example
                            ? 'bg-navy-900 text-gold-500 border-navy-900 shadow-sm'
                            : 'bg-parchment-100 text-navy-700 border-parchment-200 hover:border-gold-500 hover:bg-white'
                        }`}
                      >
                        {example}
                      </button>
                    ))}
                 </div>
                 {errors.destination && <p className="text-red-500 text-xs font-bold ml-4 mt-1 animate-fade-in">{errors.destination}</p>}
             </div>

             {/* Dates Row - Stamp Style */}
             <div className="grid grid-cols-2 gap-4">
                 <div className="flex flex-col">
                     <div className={`bg-gray-50 p-3 rounded-3xl border transition-all group ${errors.startDate ? 'border-red-400 bg-red-50' : 'border-gray-100 focus-within:ring-2 focus-within:ring-gold-500 focus-within:bg-white'}`}>
                        <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ml-1 transition-colors ${errors.startDate ? 'text-red-400' : 'text-gray-400 group-focus-within:text-gold-600'}`}>Departure</label>
                        <input
                            type="date"
                            value={formData.startDate}
                            onChange={(e) => handleChange('startDate', e.target.value)}
                            className="w-full bg-transparent font-bold text-navy-900 outline-none text-base cursor-pointer placeholder-gray-400"
                        />
                     </div>
                     {errors.startDate && <p className="text-red-500 text-[10px] font-bold ml-3 mt-1 animate-fade-in">{errors.startDate}</p>}
                 </div>

                 <div className="flex flex-col">
                     <div className={`bg-gray-50 p-3 rounded-3xl border transition-all group ${errors.endDate ? 'border-red-400 bg-red-50' : 'border-gray-100 focus-within:ring-2 focus-within:ring-gold-500 focus-within:bg-white'}`}>
                        <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ml-1 transition-colors ${errors.endDate ? 'text-red-400' : 'text-gray-400 group-focus-within:text-gold-600'}`}>Return</label>
                        <input
                            type="date"
                            value={formData.endDate}
                            onChange={(e) => handleChange('endDate', e.target.value)}
                            className="w-full bg-transparent font-bold text-navy-900 outline-none text-base cursor-pointer placeholder-gray-400"
                        />
                     </div>
                     {errors.endDate && <p className="text-red-500 text-[10px] font-bold ml-3 mt-1 animate-fade-in">{errors.endDate}</p>}
                 </div>
             </div>

             {/* Pace & Budget Selectors */}
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-dashed border-gray-200 pt-4">
                <div>
                  <label className="block text-xs font-bold text-navy-900 uppercase tracking-widest mb-2 pl-1">Pace</label>
                  <div className="grid grid-cols-3 gap-1.5 bg-parchment-100 p-1.5 rounded-2xl border border-parchment-200">
                    {TRIP_PACES.map((pace) => {
                      const active = selectedPace === pace;
                      return (
                        <button
                          key={pace}
                          type="button"
                          onClick={() => handleChange('pace', pace)}
                          className={`min-h-[44px] px-2 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
                            active
                              ? 'bg-navy-900 text-gold-500 shadow-md'
                              : 'text-navy-700 hover:bg-white/80'
                          }`}
                        >
                          <span className="text-[11px] font-bold tracking-wide leading-tight">{pace}</span>
                          <span className={`text-[9px] uppercase tracking-wider mt-0.5 ${active ? 'text-white/70' : 'text-gray-400'}`}>
                            {PACE_META[pace].caption}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-navy-900 uppercase tracking-widest mb-2 pl-1">Budget</label>
                  <div className="grid grid-cols-3 gap-1.5 bg-parchment-100 p-1.5 rounded-2xl border border-parchment-200">
                    {TRIP_BUDGETS.map((budget) => {
                      const active = selectedBudget === budget;
                      return (
                        <button
                          key={budget}
                          type="button"
                          onClick={() => handleChange('budget', budget)}
                          className={`min-h-[44px] px-2 py-2 rounded-xl flex flex-col items-center justify-center transition-all ${
                            active
                              ? 'bg-navy-900 text-gold-500 shadow-md'
                              : 'text-navy-700 hover:bg-white/80'
                          }`}
                        >
                          <span className="text-[11px] font-bold tracking-wide leading-tight">{budget}</span>
                          <span className={`text-[10px] font-bold mt-0.5 ${active ? 'text-white/80' : 'text-gray-400'}`}>
                            {BUDGET_META[budget].symbol}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
             </div>

             {/* Travelers Counter Section */}
             <div className="border-t border-dashed border-gray-200 pt-4">
                <div className="flex items-center justify-between mb-3">
                    <div>
                        <label className="text-xs font-bold text-navy-900 uppercase tracking-widest block">Crew Size</label>
                        <span className="text-[10px] text-gray-400 font-bold">Who is coming aboard?</span>
                    </div>
                    <div className="flex items-center gap-3 bg-gray-100 rounded-full p-1.5 shadow-inner">
                        <button
                            type="button"
                            onClick={() => handleTravelerCount(-1)}
                            className="w-11 h-11 rounded-full bg-white text-navy-900 shadow-sm flex items-center justify-center hover:bg-gold-500 hover:text-white transition-colors active:scale-95"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 12H4"></path></svg>
                        </button>
                        <span className="w-8 text-center font-bold text-navy-900 text-lg">{formData.travelers.count}</span>
                        <button
                            type="button"
                            onClick={() => handleTravelerCount(1)}
                            className="w-11 h-11 rounded-full bg-white text-navy-900 shadow-sm flex items-center justify-center hover:bg-gold-500 hover:text-white transition-colors active:scale-95"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
                        </button>
                    </div>
                </div>

                {/* Ages Chips */}
                {formData.travelers.count > 0 && (
                    <div className="bg-gray-50 rounded-2xl p-4 mt-2 border border-gray-100 transition-all animate-fade-in">
                        <label className="block text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-3 ml-1">Traveler Ages</label>
                        <div className="flex flex-wrap gap-3">
                            {Array.from({ length: formData.travelers.count }).map((_, idx) => (
                                 <div key={idx} className="relative group">
                                    <div className="relative">
                                        <select
                                            value={currentAgesArray[idx] || '25'}
                                            onChange={(e) => handleAgeChange(idx, e.target.value)}
                                            className="appearance-none bg-white border border-gray-200 text-navy-900 text-base font-bold py-3 pl-4 pr-12 rounded-xl focus:outline-none focus:ring-1 focus:ring-gold-500 cursor-pointer hover:border-gold-300 transition-colors shadow-sm min-w-[5rem]"
                                        >
                                            {ageOptions.map(age => <option key={age} value={age}>{age}</option>)}
                                        </select>
                                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                                            <span className="text-[10px] font-bold mr-1 text-gray-400">yrs</span>
                                          <svg className="fill-current h-3 w-3" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
                                        </div>
                                    </div>
                                 </div>
                            ))}
                        </div>
                    </div>
                )}
             </div>

             {/* Adventure Mode Circular Buttons */}
             <div>
                <label className="block text-xs font-bold text-navy-900 uppercase tracking-widest mb-3 pl-1">Vibe</label>
                <div className="flex justify-between items-start pt-2 px-1">
                    {Object.values(AdventureMode).map((mode) => {
                        const isSelected = formData.mode === mode;
                        return (
                            <label key={mode} className="cursor-pointer group relative flex flex-col items-center justify-center w-1/4">
                               <input
                                type="radio"
                                name="adventureMode"
                                value={mode}
                                checked={isSelected}
                                onChange={(e) => handleChange('mode', e.target.value)}
                                className="sr-only"
                              />
                              <div className={`w-12 h-12 md:w-14 md:h-14 rounded-full flex items-center justify-center shadow-sm transition-all duration-300 border-2
                                ${isSelected
                                    ? 'bg-navy-900 text-gold-500 border-navy-900 scale-110 shadow-lg'
                                    : 'bg-white text-gray-400 border-transparent group-hover:border-gray-200 group-hover:text-navy-900'
                                }`}>
                                <div className="transform scale-90 md:scale-100">
                                    {ADVENTURE_ICONS[mode]}
                                </div>
                              </div>
                              <span className={`mt-2 text-[10px] font-bold text-center leading-tight transition-colors ${isSelected ? 'text-navy-900' : 'text-gray-400'}`}>
                                {mode}
                              </span>
                            </label>
                        );
                    })}
                </div>
             </div>

             {/* Notes - Parchment style */}
             <div>
                <label className="block text-xs font-bold text-navy-900 uppercase tracking-widest mb-2 pl-1">Travel Notes & Preferences</label>
                <div className="relative group">
                    <textarea
                        value={formData.preferences}
                        onChange={(e) => handleChange('preferences', e.target.value)}
                        placeholder="e.g. Loves history, scenic trains, vegetarian-friendly..."
                        rows={2}
                        className="w-full bg-parchment-100 border-2 border-transparent focus:border-gold-500 rounded-2xl p-4 text-base text-navy-800 placeholder-navy-700/40 resize-none transition-all shadow-inner group-hover:bg-parchment-200/50 focus:bg-white"
                    />
                    <div className="absolute bottom-3 right-3 text-navy-700/40 group-focus-within:text-gold-500 transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                    </div>
                </div>
             </div>

             {/* Submit Button */}
             <button
                type="button"
                onClick={validateAndSubmit}
                disabled={isLoading}
                className={`w-full min-h-[52px] py-4 rounded-xl text-xs font-bold tracking-[0.2em] uppercase shadow-lg transform transition-all duration-300
                  ${isLoading
                    ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                    : 'bg-navy-900 text-gold-500 hover:bg-navy-800 hover:-translate-y-1 hover:shadow-xl active:translate-y-0'}`}
              >
                {isLoading ? (
                  <span className="flex items-center justify-center">
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-gold-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Calibrating...
                  </span>
                ) : 'Chart Voyage'}
              </button>

          </div>
       </div>
    </div>
  );
};