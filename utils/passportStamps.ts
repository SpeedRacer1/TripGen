import { SavedTrip, User } from '../types';
import { deriveTripRoute, toIata } from './iata';

export type StampShape = 'circle' | 'rect' | 'oval' | 'dashed' | 'chamfered';

export type StampLandmark =
  | 'torii'
  | 'pagoda'
  | 'tram'
  | 'arch'
  | 'tower'
  | 'mountain'
  | 'palm'
  | 'sun'
  | 'globe';

export interface PassportStampData {
  tripId: string;
  trip: SavedTrip;
  code: string;
  city: string;
  country: string;
  dateLabel: string;
  days: number;
  title: string;
  routeLabel: string;
  shape: StampShape;
  color: string;
  landmark: StampLandmark;
  tilt: number;
}

const STAMP_COLORS = [
  '#166534', // Matcha Deep
  '#C9320C', // Persimmon Ink
  '#1E4E5F', // Deep Slate-Teal
  '#7C2D47', // Burgundy Seal
  '#8C4A13', // Warm Ochre
];

const STAMP_SHAPES: StampShape[] = ['circle', 'rect', 'oval', 'dashed', 'chamfered'];
const STAMP_TILTS = [-5, 4, -3, 6, -6, 3, -4, 5, -2];

const CITY_COUNTRY_MAP: Record<string, string> = {
  tokyo: 'JAPAN',
  kyoto: 'JAPAN',
  osaka: 'JAPAN',
  hakone: 'JAPAN',
  honshu: 'JAPAN',
  japan: 'JAPAN',
  lisbon: 'PORTUGAL',
  porto: 'PORTUGAL',
  portugal: 'PORTUGAL',
  rome: 'ITALY',
  florence: 'ITALY',
  venice: 'ITALY',
  milan: 'ITALY',
  amalfi: 'ITALY',
  italy: 'ITALY',
  paris: 'FRANCE',
  lyon: 'FRANCE',
  nice: 'FRANCE',
  france: 'FRANCE',
  barcelona: 'SPAIN',
  madrid: 'SPAIN',
  seville: 'SPAIN',
  spain: 'SPAIN',
  london: 'UK',
  edinburgh: 'UK',
  dublin: 'IRELAND',
  banff: 'CANADA',
  vancouver: 'CANADA',
  toronto: 'CANADA',
  montreal: 'CANADA',
  reykjavik: 'ICELAND',
  iceland: 'ICELAND',
  zurich: 'SWITZERLAND',
  switzerland: 'SWITZERLAND',
  amsterdam: 'NETHERLANDS',
  berlin: 'GERMANY',
  munich: 'GERMANY',
  prague: 'CZECHIA',
  vienna: 'AUSTRIA',
  athens: 'GREECE',
  santorini: 'GREECE',
  greece: 'GREECE',
  seoul: 'SOUTH KOREA',
  bangkok: 'THAILAND',
  singapore: 'SINGAPORE',
  bali: 'INDONESIA',
  sydney: 'AUSTRALIA',
  melbourne: 'AUSTRALIA',
  dubai: 'UAE',
  istanbul: 'TURKEY',
  'mexico city': 'MEXICO',
  cancun: 'MEXICO',
  mexico: 'MEXICO',
  'new york': 'USA',
  'san francisco': 'USA',
  'los angeles': 'USA',
  chicago: 'USA',
  miami: 'USA',
  seattle: 'USA',
  honolulu: 'USA',
  maui: 'USA',
  hawaii: 'USA',
};

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function inferCountry(rawDestination: string): string {
  const lower = rawDestination.toLowerCase();
  if (rawDestination.includes(',')) {
    const parts = rawDestination.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return parts[parts.length - 1].toUpperCase().slice(0, 14);
    }
  }
  for (const [key, country] of Object.entries(CITY_COUNTRY_MAP)) {
    if (lower.includes(key)) {
      return country;
    }
  }
  return 'WORLDWIDE';
}

function inferLandmark(rawDestination: string): StampLandmark {
  const d = rawDestination.toLowerCase();
  if (/(tokyo|japan|honshu|hakone|nara|hiroshima|fuji)/.test(d)) return 'torii';
  if (/(kyoto|osaka|seoul|bangkok|chiang|beijing|taipei|vietnam|hanoi)/.test(d)) return 'pagoda';
  if (/(lisbon|porto|san francisco|milan|melbourne|prague|vienna|amsterdam)/.test(d)) return 'tram';
  if (/(rome|italy|barcelona|spain|madrid|florence|venice|athens|greece|istanbul)/.test(d)) return 'arch';
  if (/(paris|france|london|seattle|toronto|berlin|dubai|new york|chicago)/.test(d)) return 'tower';
  if (/(banff|zurich|switzerland|iceland|reykjavik|alps|patagonia|denver|chamonix|queenstown|vancouver)/.test(d)) return 'mountain';
  if (/(bali|hawaii|honolulu|maui|cancun|miami|amalfi|santorini|maldives|sydney|costa rica|phuket)/.test(d)) return 'palm';
  if (/(mexico|marrakech|cairo|seville|austin|phoenix|desert|morocco|peru)/.test(d)) return 'sun';
  return 'globe';
}

function formatStampDate(startDate?: string, fallbackTimestamp?: number): string {
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  if (startDate) {
    const parsed = new Date(`${startDate}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      const dd = String(parsed.getDate()).padStart(2, '0');
      const mmm = months[parsed.getMonth()];
      const yyyy = parsed.getFullYear();
      return `${dd} ${mmm} ${yyyy}`;
    }
  }
  const d = fallbackTimestamp ? new Date(fallbackTimestamp) : new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mmm = months[d.getMonth()];
  return `${dd} ${mmm} ${d.getFullYear()}`;
}

function computeTripDays(trip: SavedTrip): number {
  const scheduleLen = trip.response?.options?.[0]?.schedule?.length;
  if (scheduleLen && scheduleLen > 0) return scheduleLen;
  const { startDate, endDate } = trip.formData;
  if (startDate && endDate) {
    const start = new Date(`${startDate}T00:00:00`).getTime();
    const end = new Date(`${endDate}T00:00:00`).getTime();
    if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
      return Math.max(1, Math.round((end - start) / 86400000) + 1);
    }
  }
  return 3;
}

export function buildPassportStamp(trip: SavedTrip, index: number): PassportStampData {
  const route = deriveTripRoute(trip.formData);
  const rawDest = trip.formData.destination || route.destName || 'Destination';
  const primaryCity = route.isMultiCity
    ? route.originName
    : rawDest.split(/[,(/]/)[0]?.trim() || rawDest;

  const code = toIata(primaryCity, route.destCode || 'TRG');
  const country = inferCountry(rawDest);
  const landmark = inferLandmark(rawDest);
  const seed = hashString(`${trip.id}-${rawDest}`);

  const shapeOffset = hashString(rawDest) % STAMP_SHAPES.length;
  const colorOffset = hashString(trip.id) % STAMP_COLORS.length;
  const shape = STAMP_SHAPES[(index + shapeOffset) % STAMP_SHAPES.length];
  const color = STAMP_COLORS[(index + colorOffset) % STAMP_COLORS.length];
  const tilt = STAMP_TILTS[(seed + index) % STAMP_TILTS.length];

  const title = trip.response?.options?.[0]?.tripTitle || rawDest;
  const routeLabel = route.isMultiCity
    ? `${route.originName} → ${route.destName}`
    : rawDest;

  return {
    tripId: trip.id,
    trip,
    code,
    city: primaryCity,
    country,
    dateLabel: formatStampDate(trip.formData.startDate, trip.timestamp),
    days: computeTripDays(trip),
    title,
    routeLabel,
    shape,
    color,
    landmark,
    tilt,
  };
}

export function buildPassportMrz(
  currentUser: User | null,
  passportCode: string,
  tripsCount: number
): [string, string] {
  const rawName = (currentUser?.displayName || currentUser?.email?.split('@')[0] || 'TRAVELER')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .trim();
  const parts = rawName.split(/\s+/).filter(Boolean);
  const surname = parts.length > 1 ? parts[parts.length - 1] : parts[0] || 'TRAVELER';
  const given = parts.length > 1 ? parts.slice(0, -1).join('<') : 'TRIPGEN';

  const width = 28;
  const line1 = `P<TRG${surname}<<${given}`.slice(0, width).padEnd(width, '<');
  const cleanCode = passportCode.replace(/[^A-Z0-9]/g, '').slice(0, 9).padEnd(9, '0');
  const tripTag = `${String(tripsCount).padStart(2, '0')}TRIPS`;
  const prefix = `${cleanCode}0TRG`;
  const fillerCount = Math.max(2, width - prefix.length - tripTag.length);
  const line2 = `${prefix}${'<'.repeat(fillerCount)}${tripTag}`.slice(0, width);
  return [line1, line2];
}
