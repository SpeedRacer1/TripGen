export interface RouteSegmentTone {
  bg: string;
  soft: string;
  text: string;
}

export const ROUTE_SEGMENT_PALETTE: RouteSegmentTone[] = [
  { bg: '#166534', soft: '#D7F5DF', text: '#166534' }, // Matcha Deep
  { bg: '#FF4B1F', soft: '#FFE9E2', text: '#FF4B1F' }, // Persimmon
  { bg: '#B45309', soft: '#FEF3C7', text: '#B45309' }, // Warm Amber
  { bg: '#1E3A5F', soft: '#DBEAFE', text: '#1E3A5F' }, // Editorial Slate
];

const CURATED_ILLUSTRATIONS: Array<{ keywords: string[]; src: string }> = [
  { keywords: ['lisbon', 'lisboa', 'sintra', 'cascais', 'algarve'], src: '/illustrations/lisbon.jpg' },
  { keywords: ['porto', 'douro', 'portugal', 'coimbra', 'madeira'], src: '/illustrations/porto.jpg' },
  { keywords: ['madrid', 'barcelona', 'valencia', 'bilbao', 'paris', 'london', 'vienna', 'prague'], src: '/illustrations/madrid.jpg' },
  { keywords: ['seville', 'sevilla', 'granada', 'cordoba', 'spain', 'marrakech', 'morocco', 'andalusia'], src: '/illustrations/seville.jpg' },
  { keywords: ['tokyo', 'shibuya', 'shinjuku', 'osaka', 'seoul', 'singapore', 'taipei', 'hong kong'], src: '/illustrations/tokyo.jpg' },
  { keywords: ['kyoto', 'nara', 'hakone', 'kanazawa', 'japan', 'bali', 'chiang mai', 'hanoi'], src: '/illustrations/kyoto.jpg' },
  { keywords: ['rome', 'roma', 'italy', 'florence', 'venice', 'amalfi', 'naples', 'milan', 'athens', 'santorini', 'sicily'], src: '/illustrations/rome.jpg' },
];

const FALLBACK_POOL = [
  '/illustrations/lisbon.jpg',
  '/illustrations/madrid.jpg',
  '/illustrations/seville.jpg',
  '/illustrations/porto.jpg',
  '/illustrations/rome.jpg',
  '/illustrations/kyoto.jpg',
  '/illustrations/tokyo.jpg',
];

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * Returns a curated mid-century editorial gouache illustration path for a city.
 * Falls back deterministically across the curated set so multi-city routes stay
 * visually distinct and cohesive even for custom destinations.
 */
export function getCityIllustration(cityName: string, slotIndex = 0): string {
  const normalized = (cityName || '').trim().toLowerCase();
  if (normalized) {
    for (const entry of CURATED_ILLUSTRATIONS) {
      if (entry.keywords.some((kw) => normalized.includes(kw))) {
        return entry.src;
      }
    }
    return FALLBACK_POOL[(hashString(normalized) + slotIndex) % FALLBACK_POOL.length];
  }
  return FALLBACK_POOL[slotIndex % FALLBACK_POOL.length];
}
