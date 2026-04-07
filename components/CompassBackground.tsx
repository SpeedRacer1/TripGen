import React from 'react';

export const CompassBackground: React.FC = () => {
  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden opacity-10">
      {/* Abstract Map Grid Lines */}
      <svg className="absolute w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#112240" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
        
        {/* Large Decorative Compass Rose Top Right */}
        <g transform="translate(800, 200) scale(3)" opacity="0.3">
           <circle cx="50" cy="50" r="45" fill="none" stroke="#112240" strokeWidth="1" />
           <path d="M50 5 L55 40 L90 50 L55 60 L50 95 L45 60 L10 50 L45 40 Z" fill="#112240" />
        </g>
        
        {/* Sextant-like arcs Bottom Left */}
        <circle cx="10%" cy="90%" r="300" fill="none" stroke="#112240" strokeWidth="1" strokeDasharray="10 5" />
        <circle cx="10%" cy="90%" r="250" fill="none" stroke="#112240" strokeWidth="2" />
        <circle cx="10%" cy="90%" r="200" fill="none" stroke="#112240" strokeWidth="0.5" />
      </svg>
    </div>
  );
};