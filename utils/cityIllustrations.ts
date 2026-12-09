export interface RouteSegmentTone {
  bg: string;
  soft: string;
  text: string;
  cardGrad: string;
  cardStroke: string;
  cardBorder: string;
}

export const ROUTE_SEGMENT_PALETTE: RouteSegmentTone[] = [
  {
    bg: '#166534',
    soft: '#D7F5DF',
    text: '#166534',
    cardGrad: 'linear-gradient(135deg, #F3F8EF 0%, #DFECD7 100%)',
    cardStroke: '#166534',
    cardBorder: 'rgba(22, 101, 52, 0.18)',
  },
  {
    bg: '#FF4B1F',
    soft: '#FFE9E2',
    text: '#FF4B1F',
    cardGrad: 'linear-gradient(135deg, #FDF5F0 0%, #F9E2D6 100%)',
    cardStroke: '#C9320C',
    cardBorder: 'rgba(201, 50, 12, 0.18)',
  },
  {
    bg: '#B45309',
    soft: '#FEF3C7',
    text: '#B45309',
    cardGrad: 'linear-gradient(135deg, #FDF9EE 0%, #F5E6C4 100%)',
    cardStroke: '#92400E',
    cardBorder: 'rgba(180, 83, 9, 0.18)',
  },
  {
    bg: '#1E3A5F',
    soft: '#DBEAFE',
    text: '#1E3A5F',
    cardGrad: 'linear-gradient(135deg, #F2F5F9 0%, #DCE6F2 100%)',
    cardStroke: '#1E3A5F',
    cardBorder: 'rgba(30, 58, 95, 0.18)',
  },
];

/**
 * Exact-match bundled mid-century gouache editorial illustrations.
 * Never returns another city's artwork for an unrelated destination.
 */
const BUNDLED_ILLUSTRATIONS: Record<string, string> = {
  lisbon: '/illustrations/lisbon.jpg',
  lisboa: '/illustrations/lisbon.jpg',
  porto: '/illustrations/porto.jpg',
  madrid: '/illustrations/madrid.jpg',
  seville: '/illustrations/seville.jpg',
  sevilla: '/illustrations/seville.jpg',
  tokyo: '/illustrations/tokyo.jpg',
  kyoto: '/illustrations/kyoto.jpg',
  rome: '/illustrations/rome.jpg',
  roma: '/illustrations/rome.jpg',
  paris: '/illustrations/paris.jpg',
  london: '/illustrations/london.jpg',
  'new-york': '/illustrations/new-york.jpg',
  barcelona: '/illustrations/barcelona.jpg',
  seoul: '/illustrations/seoul.jpg',
  chennai: '/illustrations/chennai.jpg',
  'las-vegas': '/illustrations/las-vegas.jpg',
  brussels: '/illustrations/brussels.jpg',
  amsterdam: '/illustrations/amsterdam.jpg',
  amalfi: '/illustrations/amalfi.jpg',
  singapore: '/illustrations/singapore.jpg',
  bangkok: '/illustrations/bangkok.jpg',
  'san-francisco': '/illustrations/san-francisco.jpg',
  dubai: '/illustrations/dubai.jpg',
};

const CITY_SLUG_ALIASES: Record<string, string> = {
  vegas: 'las-vegas',
  nyc: 'new-york',
  'new york city': 'new-york',
  manhattan: 'new-york',
  sf: 'san-francisco',
  la: 'los-angeles',
  cdmx: 'mexico-city',
  rio: 'rio-de-janeiro',
  belgium: 'brussels',
  'amalfi coast': 'amalfi',
  positano: 'amalfi',
  madras: 'chennai',
  lisboa: 'lisbon',
  sevilla: 'seville',
  roma: 'rome',
};

export function toCitySlug(raw: string): string {
  const base = (raw || '')
    .trim()
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!base) return '';
  if (CITY_SLUG_ALIASES[base]) return CITY_SLUG_ALIASES[base];
  return base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Pure editorial illustration resolver (Tier 1 bundled + Tier 2 CDN/Firebase Storage).
 *
 * When VITE_CITY_ILLUSTRATIONS_BASE_URL is configured (e.g. a Firebase Storage public bucket
 * folder), new city illustrations uploaded there appear live immediately with zero PRs or redeploys.
 * If an image doesn't exist yet (404) or no base URL is set, the UI renders the warm
 * Editorial Luggage-Tag fallback card.
 */
export function getCityIllustrationUrl(cityName: string): string | null {
  const slug = toCitySlug(cityName);
  if (!slug || slug.length < 2) return null;

  if (BUNDLED_ILLUSTRATIONS[slug]) {
    return BUNDLED_ILLUSTRATIONS[slug];
  }

  const cdnBase = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_CITY_ILLUSTRATIONS_BASE_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (cdnBase) {
    return `${cdnBase}/${slug}.jpg`;
  }

  return null;
}
