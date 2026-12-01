import React from 'react';

interface IconProps {
  className?: string;
}

const base = (className = 'w-4 h-4') => ({
  className,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.65,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
});

export const SunIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77" />
  </svg>
);

export const CameraIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M14.5 4h-5L7.5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5L14.5 4Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

export const BedIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M2 19V7M2 15h20v4M2 11h17a3 3 0 0 1 3 3v1M6 11V9a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
  </svg>
);

export const TrainIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <rect x="5" y="3" width="14" height="14" rx="3" />
    <path d="M5 11h14M9 17l-2 4M15 17l2 4M8.5 14h.01M15.5 14h.01" />
  </svg>
);

export const PinIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M12 21s-6.5-5.3-6.5-11a6.5 6.5 0 1 1 13 0c0 5.7-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.25" />
  </svg>
);

export const MapIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5ZM9 4v13.5M15 6.5V20" />
  </svg>
);

export const SparkIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
    <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" />
  </svg>
);

export const BookmarkIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1Z" />
  </svg>
);

export const ShareIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
  </svg>
);

export const CopyIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M4.5 12.75 9.5 17.5 19.5 6.5" />
  </svg>
);

export const ArrowRightIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" />
  </svg>
);

export const CalendarIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M3 10h18" />
  </svg>
);

export const UsersIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
    <circle cx="16.5" cy="9" r="2.5" />
    <path d="M16.5 14.5c2.2 0 4 1.5 4 4" />
  </svg>
);

export const ClockIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7.5a4 4 0 1 1 8 0V11" />
  </svg>
);

export const JournalIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M5 4h11a3 3 0 0 1 3 3v13H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
    <path d="M8 4v16M11.5 9h4M11.5 13h3" />
  </svg>
);

export const PrintIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M7 8V4h10v4M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="7" y="14" width="10" height="7" rx="1" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
  </svg>
);

export const NoteIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M5 4h14v12l-4 4H5V4Z" />
    <path d="M15 16v4M8.5 9h7M8.5 13h4.5" />
  </svg>
);

export const UploadIcon: React.FC<IconProps> = ({ className }) => (
  <svg {...base(className)}>
    <path d="M12 16V4M7.5 8.5 12 4l4.5 4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);
