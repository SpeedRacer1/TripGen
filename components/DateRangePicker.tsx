import React, { useEffect, useMemo, useRef, useState } from 'react';

export function parseIsoDate(iso: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoDate(iso);
  if (!dt) return iso;
  dt.setDate(dt.getDate() + days);
  return formatIsoDate(dt);
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (!s || !e || e < s) return 0;
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((e.getTime() - s.getTime()) / msPerDay) + 1;
}

export function formatShortDate(iso: string, includeYear = false): string {
  const dt = parseIsoDate(iso);
  if (!dt) return '';
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  error?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  startDate,
  endDate,
  onChange,
  error,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => formatIsoDate(new Date()), []);

  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const initial = parseIsoDate(startDate) || new Date();
    return new Date(initial.getFullYear(), initial.getMonth(), 1);
  });

  // Sync displayed month when opening with a selected startDate
  useEffect(() => {
    if (isOpen && startDate) {
      const parsed = parseIsoDate(startDate);
      if (parsed) {
        setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
      }
    }
  }, [isOpen, startDate]);

  // Close popover when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setHoverIso(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const totalDays = useMemo(
    () => (startDate && endDate ? diffDaysInclusive(startDate, endDate) : 0),
    [startDate, endDate]
  );

  const rangeLabel = useMemo(() => {
    if (!startDate) return '';
    if (!endDate || endDate === startDate) {
      return `${formatShortDate(startDate, true)} – Select return`;
    }
    const s = parseIsoDate(startDate);
    const e = parseIsoDate(endDate);
    const sameYear = s && e && s.getFullYear() === e.getFullYear();
    return `${formatShortDate(startDate, !sameYear)} – ${formatShortDate(endDate, true)}`;
  }, [startDate, endDate]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = formatIsoDate(new Date(year, month, d));
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [viewMonth]);

  const handleDayClick = (iso: string) => {
    // If no start yet, or both start & end are already selected, start a new range
    if (!startDate || (startDate && endDate)) {
      onChange(iso, '');
      return;
    }
    // Extending selection from startDate
    if (iso < startDate) {
      onChange(iso, startDate);
    } else {
      onChange(startDate, iso);
    }
    setHoverIso(null);
    setIsOpen(false);
  };

  // Effective preview end while user hovers after picking startDate
  const previewStart =
    startDate && !endDate && hoverIso && hoverIso < startDate ? hoverIso : startDate;
  const previewEnd =
    startDate && !endDate && hoverIso
      ? hoverIso >= startDate
        ? hoverIso
        : startDate
      : endDate;

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const monthHeading = viewMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-navy-700/70 mb-2 pl-1">
        Dates
      </label>

      {/* Single Clean Range Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full min-h-[52px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-all ${
          error
            ? 'border-red-400 bg-red-50/70'
            : isOpen
              ? 'border-gold-500 bg-white ring-2 ring-gold-500/20'
              : 'border-navy-900/10 bg-parchment-100/70 hover:bg-white hover:border-navy-900/20'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <svg
            className={`w-5 h-5 shrink-0 transition-colors ${
              isOpen ? 'text-gold-600' : 'text-navy-700/50'
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.75"
              d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <span
            className={`text-[15px] truncate ${
              rangeLabel ? 'font-semibold text-navy-900' : 'font-normal text-navy-700/45'
            }`}
          >
            {rangeLabel || 'Select departure & return dates'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {totalDays > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-navy-900 text-gold-500 text-xs font-semibold">
              {totalDays} {totalDays === 1 ? 'day' : 'days'}
            </span>
          )}
          <svg
            className={`w-4 h-4 text-navy-700/40 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {error && <p className="text-red-500 text-xs font-medium ml-2 mt-1.5">{error}</p>}

      {/* Interactive Range Calendar Popover */}
      {isOpen && (
        <div className="mt-2 bg-white rounded-2xl shadow-2xl border border-navy-900/10 p-4 animate-fade-in">
          {/* Month Header */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-navy-700 hover:bg-parchment-100 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <span className="text-[15px] font-semibold text-navy-900">{monthHeading}</span>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-navy-700 hover:bg-parchment-100 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="text-center text-[11px] font-semibold text-navy-700/45 py-1.5"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-y-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || cell.dayNum === null) {
                return <div key={`empty-${idx}`} className="h-10" />;
              }

              const iso = cell.iso;
              const isStart = Boolean(previewStart && iso === previewStart);
              const isEnd = Boolean(previewEnd && iso === previewEnd);
              const isInRange = Boolean(
                previewStart && previewEnd && iso > previewStart && iso < previewEnd
              );
              const isToday = iso === todayIso;
              const isPast = iso < todayIso;

              let cellBg = '';
              if (isInRange) {
                cellBg = 'bg-parchment-200/90';
              } else if (isStart && previewEnd && previewStart !== previewEnd) {
                cellBg = 'bg-gradient-to-r from-transparent from-50% to-parchment-200/90 to-50%';
              } else if (isEnd && previewStart && previewStart !== previewEnd) {
                cellBg = 'bg-gradient-to-l from-transparent from-50% to-parchment-200/90 to-50%';
              }

              return (
                <div key={iso} className={`flex items-center justify-center h-10 ${cellBg}`}>
                  <button
                    type="button"
                    onClick={() => handleDayClick(iso)}
                    onMouseEnter={() => {
                      if (startDate && !endDate) setHoverIso(iso);
                    }}
                    className={`w-10 h-10 rounded-full text-sm flex items-center justify-center transition-all ${
                      isStart || isEnd
                        ? 'bg-navy-900 text-gold-500 font-bold shadow-sm'
                        : isInRange
                          ? 'text-navy-900 font-semibold hover:bg-gold-500/20'
                          : isPast
                            ? 'text-navy-700/30 hover:bg-gray-100'
                            : 'text-navy-900 font-medium hover:bg-parchment-100'
                    } ${isToday && !isStart && !isEnd ? 'ring-1 ring-gold-500' : ''}`}
                  >
                    {cell.dayNum}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Calendar Footer */}
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
            <span className="text-xs text-navy-700/60 font-medium">
              {!startDate
                ? 'Tap departure date'
                : !endDate
                  ? 'Now tap return date'
                  : `${totalDays} ${totalDays === 1 ? 'day' : 'days'} selected`}
            </span>
            <div className="flex items-center gap-2">
              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('', '');
                    setHoverIso(null);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-navy-700/60 hover:text-navy-900 hover:bg-gray-100 transition-colors"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-navy-900 text-gold-500 text-xs font-semibold hover:bg-navy-800 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
