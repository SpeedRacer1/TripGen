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

/**
 * Strict exact-match table for bespoke mid-century gouache illustrations.
 * Never returns a mismatched city illustration for an unrelated destination.
 */
const EXACT_CURATED_ILLUSTRATIONS: Record<string, string> = {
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
};

const COMMON_CITY_ALIASES: Record<string, string> = {
  vegas: 'Las Vegas',
  nyc: 'New York City',
  sf: 'San Francisco',
  la: 'Los Angeles',
  dc: 'Washington, D.C.',
  philly: 'Philadelphia',
  nola: 'New Orleans',
  cdmx: 'Mexico City',
  rio: 'Rio de Janeiro',
};

// In-memory cache (no localStorage/sessionStorage)
const visualCache = new Map<string, string | null>();

function normalizeQuery(raw: string): string {
  return (raw || '')
    .trim()
    .split(',')[0]
    .trim()
    .toLowerCase();
}

function isUsablePhotoUrl(url?: string): url is string {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (!lower.startsWith('https://')) return false;
  // Skip vector maps, flags, and locator diagrams
  if (
    lower.endsWith('.svg') ||
    lower.includes('.svg/') ||
    lower.includes('flag_of_') ||
    lower.includes('locator_map') ||
    lower.includes('coat_of_arms') ||
    lower.includes('seal_of_')
  ) {
    return false;
  }
  return true;
}

/**
 * Synchronously returns a bespoke editorial illustration ONLY when the city
 * matches one of our curated illustrations exactly. Returns null otherwise.
 */
export function getCuratedCityIllustration(cityName: string): string | null {
  const key = normalizeQuery(cityName);
  if (!key) return null;
  return EXACT_CURATED_ILLUSTRATIONS[key] || null;
}

/**
 * Returns a cached visual (curated illustration or previously resolved place photo)
 * synchronously if available, or undefined if not yet resolved.
 */
export function getCachedCityVisual(cityName: string): string | null | undefined {
  const key = normalizeQuery(cityName);
  if (!key) return null;
  const curated = EXACT_CURATED_ILLUSTRATIONS[key];
  if (curated) return curated;
  if (visualCache.has(key)) return visualCache.get(key) ?? null;
  return undefined;
}

/**
 * Resolves a real visual for any destination worldwide:
 * 1. Exact curated gouache illustration (instant, offline)
 * 2. In-memory cache
 * 3. Wikipedia REST summary thumbnail (free, CORS-enabled, covers virtually every city/country)
 * 4. Wikipedia pageimages search fallback
 * Returns null if no accurate visual is found (card renders cleanly as typographic B1 style).
 */
export async function resolveCityVisual(
  cityName: string,
  signal?: AbortSignal
): Promise<string | null> {
  const key = normalizeQuery(cityName);
  if (!key || key.length < 2) return null;

  const curated = EXACT_CURATED_ILLUSTRATIONS[key];
  if (curated) return curated;

  if (visualCache.has(key)) {
    return visualCache.get(key) ?? null;
  }

  const lookupTerm = COMMON_CITY_ALIASES[key] || cityName.trim();

  try {
    // 1. Direct Wikipedia REST summary lookup
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(lookupTerm)}`;
    const summaryRes = await fetch(summaryUrl, { signal });
    if (summaryRes.ok) {
      const data = await summaryRes.json();
      if (data?.type === 'standard' && isUsablePhotoUrl(data?.thumbnail?.source)) {
        // Upscale thumbnail width slightly for crisp retina cards
        const src = data.thumbnail.source.replace(/\/\d+px-/, '/640px-');
        visualCache.set(key, src);
        return src;
      }
    }

    // 2. Fallback: MediaWiki generator search with pageimages
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(lookupTerm)}` +
      `&gsrlimit=3&prop=pageimages&pithumbsize=640&format=json&origin=*`;
    const searchRes = await fetch(searchUrl, { signal });
    if (searchRes.ok) {
      const data = await searchRes.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) as Array<{ index?: number; thumbnail?: { source?: string } }> : [];
      pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
      for (const page of pages) {
        if (isUsablePhotoUrl(page?.thumbnail?.source)) {
          visualCache.set(key, page.thumbnail.source);
          return page.thumbnail.source;
        }
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return null;
    }
  }

  visualCache.set(key, null);
  return null;
}
