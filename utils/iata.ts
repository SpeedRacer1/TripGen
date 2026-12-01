import { TripFormData } from '../types';

export const CITY_IATA: Record<string, string> = {
  tokyo: 'TYO',
  kyoto: 'KYO',
  osaka: 'OSA',
  japan: 'JPN',
  honshu: 'TYO',
  lisbon: 'LIS',
  porto: 'OPO',
  portugal: 'LIS',
  rome: 'ROM',
  london: 'LON',
  amalfi: 'NAP',
  'amalfi coast': 'NAP',
  paris: 'PAR',
  france: 'PAR',
  banff: 'YYC',
  'banff national park': 'YYC',
  newyork: 'NYC',
  'new york': 'NYC',
  'new york city': 'NYC',
  barcelona: 'BCN',
  madrid: 'MAD',
  spain: 'MAD',
  florence: 'FLR',
  venice: 'VCE',
  milan: 'MIL',
  italy: 'ROM',
  seoul: 'SEL',
  bali: 'DPS',
  sydney: 'SYD',
  melbourne: 'MEL',
  'san francisco': 'SFO',
  'los angeles': 'LAX',
  chicago: 'ORD',
  miami: 'MIA',
  seattle: 'SEA',
  honolulu: 'HNL',
  maui: 'OGG',
  hawaii: 'HNL',
  reykjavik: 'KEF',
  iceland: 'KEF',
  prague: 'PRG',
  vienna: 'VIE',
  zurich: 'ZRH',
  switzerland: 'ZRH',
  amsterdam: 'AMS',
  berlin: 'BER',
  munich: 'MUC',
  athens: 'ATH',
  santorini: 'JTR',
  greece: 'ATH',
  bangkok: 'BKK',
  singapore: 'SIN',
  dubai: 'DXB',
  istanbul: 'IST',
  'mexico city': 'MEX',
  cancun: 'CUN',
  vancouver: 'YVR',
  toronto: 'YYZ',
  montreal: 'YUL',
  dublin: 'DUB',
  edinburgh: 'EDI',
};

export function toIata(raw: string, fallback: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return fallback;
  if (CITY_IATA[clean]) return CITY_IATA[clean];

  // Match first token if string has country/region suffix like "Barcelona, Spain"
  const primary = clean.split(/[,(/]/)[0]?.trim() || '';
  if (primary && CITY_IATA[primary]) return CITY_IATA[primary];

  // Substring match against known cities
  for (const [city, code] of Object.entries(CITY_IATA)) {
    if (city.length >= 4 && clean.includes(city)) {
      return code;
    }
  }

  const letters = primary.replace(/[^a-z]/g, '');
  return (letters.slice(0, 3) || fallback).toUpperCase();
}

export interface DerivedRoute {
  originCode: string;
  originName: string;
  destCode: string;
  destName: string;
  isMultiCity: boolean;
}

export function deriveTripRoute(formData: Pick<TripFormData, 'destination' | 'legs'>): DerivedRoute {
  const validLegs = (formData.legs || []).filter((l) => l.destination?.trim());
  if (validLegs.length >= 2) {
    const first = validLegs[0].destination.trim();
    const last = validLegs[validLegs.length - 1].destination.trim();
    return {
      originCode: toIata(first, 'LEG1'),
      originName: first,
      destCode: toIata(last, 'NEXT'),
      destName: last,
      isMultiCity: true,
    };
  }

  const rawDest = (formData.destination || '').trim();
  const splitParts = rawDest
    .split(/\s*(?:&|→|->|\bto\b|\+)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (splitParts.length >= 2) {
    const first = splitParts[0];
    const last = splitParts[splitParts.length - 1];
    return {
      originCode: toIata(first, 'LEG1'),
      originName: first,
      destCode: toIata(last, 'NEXT'),
      destName: last,
      isMultiCity: true,
    };
  }

  return {
    originCode: 'HOME',
    originName: 'Origin',
    destCode: toIata(rawDest, 'ANY'),
    destName: rawDest || 'Destination',
    isMultiCity: false,
  };
}

const CITY_PHOTOS: Array<{ match: RegExp; url: string }> = [
  {
    match: /\bkyoto\b/i,
    url: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\btokyo\b/i,
    url: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bjapan|honshu|osaka|nagano|hakone|fuji\b/i,
    url: 'https://images.unsplash.com/photo-1528360983277-13d401cdc186?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bbarcelona\b/i,
    url: 'https://images.unsplash.com/photo-1539037116277-4db20889f2d4?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\blisbon|porto|portugal\b/i,
    url: 'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bamalfi|positano|sorrento\b/i,
    url: 'https://images.unsplash.com/photo-1533104816931-20fa691ff6ca?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\brome|italy|florence|venice|milan\b/i,
    url: 'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\blondon|uk|britain|edinburgh\b/i,
    url: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bparis|france\b/i,
    url: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bnew york|nyc|manhattan\b/i,
    url: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bseoul|korea\b/i,
    url: 'https://images.unsplash.com/photo-1538485399081-7191377e8241?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bbali|indonesia\b/i,
    url: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bsydney|australia\b/i,
    url: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bbanff|canada|rockies|alps|switzerland|zurich|interlaken\b/i,
    url: 'https://images.unsplash.com/photo-1503614472-8c93d56e92ce?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bsantorini|greece|athens\b/i,
    url: 'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\biceland|reykjavik\b/i,
    url: 'https://images.unsplash.com/photo-1504893524553-b855bce32c67?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bhawaii|maui|honolulu|oahu\b/i,
    url: 'https://images.unsplash.com/photo-1507876466758-bc54f384809c?q=80&w=400&auto=format&fit=crop',
  },
  {
    match: /\bspain|madrid|seville|andalusia\b/i,
    url: 'https://images.unsplash.com/photo-1539037116277-4db20889f2d4?q=80&w=400&auto=format&fit=crop',
  },
];

const DEFAULT_CITY_PHOTO =
  'https://images.unsplash.com/photo-1488646953014-85cb44e25828?q=80&w=400&auto=format&fit=crop';

export function getCityPhotoFallback(destination?: string, title?: string): string {
  const haystack = `${destination || ''} ${title || ''}`;
  for (const entry of CITY_PHOTOS) {
    if (entry.match.test(haystack)) {
      return entry.url;
    }
  }
  return DEFAULT_CITY_PHOTO;
}
