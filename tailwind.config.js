/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./App.tsx",
    "./index.tsx",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Matcha & Persimmon Editorial Design System Tokens
        'cream-canvas': '#F6F8F2',
        'paper-card': '#FFFFFF',
        'matcha-inset': '#E8EFE2',
        'leaf-rule': '#CAD8C0',
        'ink-900': '#101A12',
        'ink-700': '#28382B',
        'ink-muted': '#4E6152',
        'persimmon': '#FF4B1F',
        'persimmon-hover': '#E33C12',
        'persimmon-soft': '#FFE9E2',
        'matcha-deep': '#166534',
        'matcha-hover': '#14532D',
        'acid-mint': '#D7F5DF',
        // Legacy aliases remapped for seamless continuity across unmigrated code
        'navy-900': '#101A12',
        'navy-800': '#166534',
        'navy-700': '#28382B',
        'parchment-100': '#FFFFFF',
        'parchment-200': '#F6F8F2',
        'gold-500': '#FF4B1F',
        'gold-600': '#E33C12',
        'compass-red': '#FF4B1F',
      },
      fontFamily: {
        serif: ['"Newsreader"', 'Georgia', 'serif'],
        sans: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        shimmerSweep: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'fade-in-up': 'fadeInUp 0.4s cubic-bezier(0.22, 1, 0.36, 1)',
        'fade-in': 'fadeIn 0.3s ease-out',
        'shimmer-sweep': 'shimmerSweep 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
