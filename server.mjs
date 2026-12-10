import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 8080);
const DIST_DIR = path.resolve(__dirname, 'dist');
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0706051933';
const SITE_ORIGIN = process.env.SITE_ORIGIN || 'https://tripgen.ai';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg?v=4`;

const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');
const INDEX_HTML = fs.readFileSync(INDEX_HTML_PATH, 'utf8');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.txt',
  '.xml',
]);

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFirestoreString(field) {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function getFirestoreArray(field) {
  return Array.isArray(field?.arrayValue?.values) ? field.arrayValue.values : [];
}

function getFirestoreMap(field) {
  return field?.mapValue?.fields && typeof field.mapValue.fields === 'object'
    ? field.mapValue.fields
    : {};
}

/**
 * Extracts dynamic OG metadata from a Firestore REST `shared_trips/{tripId}` document.
 */
async function fetchSharedTripMeta(tripId) {
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents/shared_trips/${encodeURIComponent(tripId)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const doc = await res.json();
    const fields = doc?.fields;
    if (!fields) return null;

    const formData = getFirestoreMap(fields.formData);
    const response = getFirestoreMap(fields.response);
    const optionsArr = getFirestoreArray(response.options);
    const primaryOption =
      optionsArr.length > 0
        ? getFirestoreMap(optionsArr[0])
        : getFirestoreMap(response.option1);

    const destination = getFirestoreString(formData.destination).trim();
    const tripTitle = getFirestoreString(primaryOption.tripTitle).trim();
    const tripSummary = getFirestoreString(primaryOption.summary).trim();
    const schedule = getFirestoreArray(primaryOption.schedule);

    const dayCount = schedule.length;
    let stopCount = 0;
    let heroImage = '';
    const daySummaries = [];

    for (let idx = 0; idx < schedule.length; idx++) {
      const dayFields = getFirestoreMap(schedule[idx]);
      const dayLabel = getFirestoreString(dayFields.day).trim() || `Day ${idx + 1}`;
      const dayStops = [
        ...getFirestoreArray(dayFields.morning),
        ...getFirestoreArray(dayFields.afternoon),
        ...getFirestoreArray(dayFields.evening),
        ...getFirestoreArray(dayFields.activities),
      ];
      stopCount += dayStops.length;
      const stopTitles = [];
      for (const stopItem of dayStops) {
        const stopFields = getFirestoreMap(stopItem);
        const stopTitle = getFirestoreString(stopFields.title).trim();
        if (stopTitle) stopTitles.push(stopTitle);
        if (!heroImage) {
          const photoUrl = getFirestoreString(stopFields.photoUrl).trim();
          if (photoUrl.startsWith('https://')) {
            heroImage = photoUrl;
          }
        }
      }
      daySummaries.push({ day: dayLabel, stops: stopTitles });
    }

    const displayTitle = tripTitle
      ? `${tripTitle} — TripGen`
      : destination && dayCount > 0
        ? `${dayCount}-Day ${destination} Itinerary — TripGen`
        : destination
          ? `${destination} Itinerary — TripGen`
          : 'Shared Itinerary — TripGen';

    const descParts = [];
    if (dayCount > 0) descParts.push(`${dayCount} ${dayCount === 1 ? 'day' : 'days'}`);
    if (stopCount > 0) descParts.push(`${stopCount} verified stops`);
    if (destination) descParts.push(`in ${destination}`);

    const displayDescription =
      descParts.length > 0
        ? `${descParts.join(' · ')} with daily walking routes & local notes. View or remix free on TripGen.`
        : 'Explore this curated travel itinerary with verified places and daily walking routes on TripGen.';

    const canonicalUrl = `${SITE_ORIGIN}/trip/${encodeURIComponent(tripId)}`;
    const imageUrl = heroImage
      ? `${SITE_ORIGIN}/card-image/${encodeURIComponent(tripId)}.jpg`
      : DEFAULT_OG_IMAGE;

    const itineraryItems = [];
    let pos = 1;
    for (const d of daySummaries) {
      for (const title of d.stops) {
        itineraryItems.push({
          '@type': 'ListItem',
          position: pos++,
          name: `${d.day}: ${title}`,
        });
      }
    }

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'TouristTrip',
      name: tripTitle || displayTitle,
      description: tripSummary || displayDescription,
      url: canonicalUrl,
      image: imageUrl,
      provider: {
        '@type': 'Organization',
        name: 'TripGen',
        url: `${SITE_ORIGIN}/`,
      },
      ...(itineraryItems.length > 0
        ? {
            itinerary: {
              '@type': 'ItemList',
              numberOfItems: itineraryItems.length,
              itemListElement: itineraryItems.slice(0, 40),
            },
          }
        : {}),
    };

    const daysHtml = daySummaries
      .map(
        (d) =>
          `<section style="margin-bottom:16px;"><h2 style="font-size:18px;margin:0 0 6px;">${escapeHtml(
            d.day
          )}</h2><ul style="padding-left:20px;margin:0;">${d.stops
            .map((s) => `<li>${escapeHtml(s)}</li>`)
            .join('')}</ul></section>`
      )
      .join('');

    const fallbackHtml = `<main style="max-width:760px;margin:0 auto;padding:48px 24px;font-family:'Instrument Sans',system-ui,sans-serif;color:#101A12;background:#F6F8F2;line-height:1.6;"><p style="font-family:'IBM Plex Mono',monospace;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#166534;margin:0 0 8px;">TRIPGEN SHARED ITINERARY</p><h1 style="font-family:'Newsreader',Georgia,serif;font-size:32px;line-height:1.2;margin:0 0 12px;">${escapeHtml(
      tripTitle || displayTitle
    )}</h1><p style="font-size:16px;color:#28382B;margin:0 0 24px;">${escapeHtml(
      tripSummary || displayDescription
    )}</p>${daysHtml}<p style="margin-top:24px;"><a href="${escapeHtml(
      SITE_ORIGIN
    )}/" style="color:#166534;">Plan or remix your own multi-city itinerary on TripGen</a></p></main>`;

    return {
      title: displayTitle,
      description: displayDescription,
      image: imageUrl,
      rawHeroImage: heroImage,
      url: canonicalUrl,
      jsonLd,
      fallbackHtml,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Resolves a shortlink code from Firestore `short_links/{code}` into a target redirect URL.
 */
async function fetchShortLink(code) {
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents/short_links/${encodeURIComponent(code)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const doc = await res.json();
    const fields = doc?.fields;
    if (!fields) return null;

    const tripId = getFirestoreString(fields.tripId).trim();
    if (!tripId) return null;

    const params = new URLSearchParams();
    const utmMedium = getFirestoreString(fields.utmMedium).trim();
    const claimToken = getFirestoreString(fields.claimToken).trim();
    if (utmMedium) params.set('utm_medium', utmMedium);
    if (claimToken) params.set('ct', claimToken);

    const qs = params.toString();
    return `${SITE_ORIGIN}/trip/${encodeURIComponent(tripId)}${qs ? `?${qs}` : ''}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const TRIPGEN_PILL_SVG = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="228" height="68" viewBox="0 0 228 68">
  <rect x="0" y="0" width="228" height="68" rx="34" fill="#0F172A" fill-opacity="0.72"/>
  <rect x="1" y="1" width="226" height="66" rx="33" fill="none" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="1.5"/>
  <text x="72" y="43" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="27" font-weight="700" letter-spacing="-0.4" fill="#FFFFFF">TripGen</text>
</svg>
`);

const LOGO_PNG_PATH = path.join(DIST_DIR, 'logo512.png');

let sharpLoader = null;
async function getSharp() {
  if (!sharpLoader) {
    sharpLoader = import('sharp')
      .then((m) => m.default || m)
      .catch(() => null);
  }
  return sharpLoader;
}

let resizedLogoPromise = null;
async function getResizedLogo(sharp) {
  if (!resizedLogoPromise) {
    resizedLogoPromise = fs.existsSync(LOGO_PNG_PATH)
      ? sharp(LOGO_PNG_PATH).resize(48, 48).png().toBuffer().catch(() => null)
      : Promise.resolve(null);
  }
  return resizedLogoPromise;
}

/**
 * Fetches a trip's hero photo, resizes to 1200x630, and composites the TripGen logo pill in the top-left.
 */
async function renderBrandedCardImage(tripId) {
  const sharp = await getSharp();
  if (!sharp) return null;

  const meta = await fetchSharedTripMeta(tripId);
  const sourceUrl = meta?.rawHeroImage || '';
  if (!sourceUrl.startsWith('https://')) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const imgRes = await fetch(sourceUrl, { signal: controller.signal });
    if (!imgRes.ok) return null;
    const inputBuf = Buffer.from(await imgRes.arrayBuffer());
    if (inputBuf.length === 0) return null;

    const overlays = [{ input: TRIPGEN_PILL_SVG, top: 28, left: 28 }];
    const logoBuf = await getResizedLogo(sharp);
    if (logoBuf) {
      overlays.push({ input: logoBuf, top: 38, left: 40 });
    }

    return await sharp(inputBuf)
      .resize(1200, 630, { fit: 'cover', position: 'centre' })
      .composite(overlays)
      .jpeg({ quality: 84, progressive: true, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function injectOgMetadata(html, meta) {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.image || DEFAULT_OG_IMAGE);
  const safeUrl = escapeHtml(meta.url);

  let out = html
    .replace(/<title>[^<]*<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="title" content="${safeTitle}">`
    )
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}">`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${safeUrl}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${safeUrl}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${safeImage}" />`
    )
    .replace(
      /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image:alt" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${safeImage}" />`
    )
    .replace(
      /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image:alt" content="${safeTitle}" />`
    );

  if (meta.robots) {
    out = out.replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="robots" content="${escapeHtml(meta.robots)}">`
    );
  }

  if (meta.jsonLd) {
    out = out.replace(
      /<script\s+id="tripgen-jsonld"\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script id="tripgen-jsonld" type="application/ld+json">${serializeJsonLd(meta.jsonLd)}</script>`
    );
  }

  if (meta.fallbackHtml) {
    out = out.replace(
      /<!--SSR_FALLBACK_START-->[\s\S]*?<!--SSR_FALLBACK_END-->/i,
      `<!--SSR_FALLBACK_START-->${meta.fallbackHtml}<!--SSR_FALLBACK_END-->`
    );
  }

  return out;
}

const STATIC_PAGE_META = {
  '/about': {
    title: 'About TripGen — Editorial AI Multi-City Travel Planner',
    description:
      'Learn how TripGen (tripgen.ai) turns destinations, dates, and pace into structured multi-city travel itineraries with verified places and interactive maps.',
    url: `${SITE_ORIGIN}/about`,
    image: DEFAULT_OG_IMAGE,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'AboutPage',
      name: 'About TripGen',
      url: `${SITE_ORIGIN}/about`,
      mainEntity: {
        '@type': 'Organization',
        name: 'TripGen',
        url: `${SITE_ORIGIN}/`,
        email: 'hello@tripgen.ai',
        description:
          'TripGen (tripgen.ai) is an editorial AI multi-city travel itinerary planner grounded in verified places, neighborhood geography, and walking cadence.',
      },
    },
    fallbackHtml: `<main style="max-width:760px;margin:0 auto;padding:48px 24px;font-family:'Instrument Sans',system-ui,sans-serif;color:#101A12;background:#F6F8F2;line-height:1.6;"><p style="font-family:'IBM Plex Mono',monospace;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#166534;margin:0 0 8px;">ABOUT TRIPGEN</p><h1 style="font-family:'Newsreader',Georgia,serif;font-size:34px;line-height:1.15;margin:0 0 12px;">Thoughtful multi-city itineraries, without the tab overload.</h1><p>TripGen turns a destination, your travel dates, and your preferred pace into a realistic, day-by-day itinerary — grounded in real places, neighborhood geography, and walking cadence.</p><p>Whether you are splitting a week across Lisbon &amp; Porto or planning a first trip to Japan, TripGen handles the logistics and day balance so you can focus on pinning favorites, swapping stops, and sharing the route with travel companions.</p><ul><li><strong>Multi-city ready:</strong> Combine cities and balance days across stops in one continuous route.</li><li><strong>Easy to tailor:</strong> Swap individual stops for 3 local alternatives or refine the whole pace.</li><li><strong>Built for sharing:</strong> Send a live itinerary link to friends or remix a shared route into your own.</li></ul><p>Contact: <a href="mailto:hello@tripgen.ai" style="color:#166534;">hello@tripgen.ai</a> · <a href="/" style="color:#166534;">Plan Your Trip</a> · <a href="/faq" style="color:#166534;">Read FAQ</a></p></main>`,
  },
  '/faq': {
    title: 'FAQ — TripGen AI Multi-City Travel Itinerary Planner',
    description:
      'Answers to common questions about TripGen: free Beta access, multi-city planning, Google Places verification, stop swapping, booking import, and privacy.',
    url: `${SITE_ORIGIN}/faq`,
    image: DEFAULT_OG_IMAGE,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      url: `${SITE_ORIGIN}/faq`,
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Is TripGen free?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes — TripGen is free during Beta. You can generate a route immediately as a guest, and create a free account to save itineraries across devices, share live links, and plan additional trips.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can I plan multi-city trips?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Tap + Add city in the planner to combine two or more cities, choose your overall dates, and adjust how many days you spend in each stop.',
          },
        },
        {
          '@type': 'Question',
          name: 'How does TripGen prevent hallucinated or closed places?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'TripGen grounds generated stops against real Google Places data for verified locations, coordinates, and ratings, and groups each day by neighborhood so walking routes stay realistic.',
          },
        },
        {
          '@type': 'Question',
          name: 'How is TripGen different from asking ChatGPT for an itinerary?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Instead of a static wall of text, TripGen builds a structured day-by-day itinerary with verified places on an interactive map, one-tap stop swapping for 3 local alternatives, booking PDF import, Excel export, and shareable links friends can remix.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can I edit an itinerary after it is generated?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Every stop can be pinned or swapped for 3 tailored alternatives, and you can use Refine Itinerary to adjust the pace, budget, neighborhood focus, or dietary preferences.',
          },
        },
        {
          '@type': 'Question',
          name: 'How do Booking Import and WhatsApp planning work?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Use Import booking to upload a flight or hotel PDF/screenshot (or paste confirmation text) so your cities and dates pre-fill automatically. You can also message TripGen on WhatsApp to build a route by text.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can I share or export my itinerary?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Click Share Itinerary to create a live link friends can view or remix into their own trip, or export your schedule to Excel (.xlsx).',
          },
        },
        {
          '@type': 'Question',
          name: 'How is my booking PDF or travel data handled?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Uploaded booking files are read transiently in memory to extract your dates and cities and are never stored. TripGen never sells your data or uses it to train AI models.',
          },
        },
      ],
    },
    fallbackHtml: `<main style="max-width:760px;margin:0 auto;padding:48px 24px;font-family:'Instrument Sans',system-ui,sans-serif;color:#101A12;background:#F6F8F2;line-height:1.6;"><p style="font-family:'IBM Plex Mono',monospace;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#166534;margin:0 0 8px;">FREQUENTLY ASKED QUESTIONS</p><h1 style="font-family:'Newsreader',Georgia,serif;font-size:34px;line-height:1.15;margin:0 0 20px;">TripGen FAQ</h1><h2>Is TripGen free?</h2><p>Yes — TripGen is free during Beta. You can generate a route immediately as a guest, and create a free account to save itineraries across devices, share live links, and plan additional trips.</p><h2>Can I plan multi-city trips?</h2><p>Yes. Tap + Add city in the planner to combine two or more cities, choose your overall dates, and adjust how many days you spend in each stop.</p><h2>How does TripGen prevent hallucinated or closed places?</h2><p>TripGen grounds generated stops against real Google Places data for verified locations, coordinates, and ratings, and groups each day by neighborhood so walking routes stay realistic.</p><h2>How is TripGen different from asking ChatGPT for an itinerary?</h2><p>Instead of a static wall of text, TripGen builds a structured day-by-day itinerary with verified places on an interactive map, one-tap stop swapping for 3 local alternatives, booking PDF import, Excel export, and shareable links friends can remix.</p><h2>Can I edit an itinerary after it is generated?</h2><p>Every stop can be pinned or swapped for 3 tailored alternatives, and you can use Refine Itinerary to adjust the pace, budget, neighborhood focus, or dietary preferences.</p><h2>How do Booking Import and WhatsApp planning work?</h2><p>Use Import booking to upload a flight or hotel PDF/screenshot (or paste confirmation text) so your cities and dates pre-fill automatically. You can also message TripGen on WhatsApp to build a route by text.</p><h2>Can I share or export my itinerary?</h2><p>Yes. Click Share Itinerary to create a live link friends can view or remix into their own trip, or export your schedule to Excel (.xlsx).</p><h2>How is my booking PDF or travel data handled?</h2><p>Uploaded booking files are read transiently in memory to extract your dates and cities and are never stored. Read more on <a href="/privacy" style="color:#166534;">Privacy &amp; Terms</a>.</p></main>`,
  },
  '/privacy': {
    title: 'Privacy & Terms — TripGen',
    description:
      'Plain-English privacy policy and Beta terms for TripGen (tripgen.ai). Uploaded booking PDFs are never stored; your trips are never sold or used to train AI models.',
    url: `${SITE_ORIGIN}/privacy`,
    image: DEFAULT_OG_IMAGE,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'TripGen Privacy & Terms',
      url: `${SITE_ORIGIN}/privacy`,
      isPartOf: { '@type': 'WebSite', name: 'TripGen', url: `${SITE_ORIGIN}/` },
    },
    fallbackHtml: `<main style="max-width:760px;margin:0 auto;padding:48px 24px;font-family:'Instrument Sans',system-ui,sans-serif;color:#101A12;background:#F6F8F2;line-height:1.6;"><p style="font-family:'IBM Plex Mono',monospace;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#166534;margin:0 0 8px;">PRIVACY &amp; TERMS</p><h1 style="font-family:'Newsreader',Georgia,serif;font-size:34px;line-height:1.15;margin:0 0 12px;">Your trips and bookings belong to you.</h1><p>Uploaded flight and hotel PDFs are processed transiently in memory solely to extract cities and dates and are never stored. TripGen never sells your personal information and never uses saved trips, journals, or uploaded bookings to train AI models.</p><p>Contact <a href="mailto:hello@tripgen.ai" style="color:#166534;">hello@tripgen.ai</a> for data or account deletion requests.</p></main>`,
  },
};

function sendBody(req, res, statusCode, contentType, bodyBuffer, extraHeaders = {}) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const shouldGzip =
    acceptEncoding.includes('gzip') &&
    bodyBuffer.length >= 1024 &&
    (contentType.startsWith('text/') ||
      contentType.includes('javascript') ||
      contentType.includes('json') ||
      contentType.includes('xml'));

  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    ...extraHeaders,
  };

  if (shouldGzip) {
    const compressed = zlib.gzipSync(bodyBuffer);
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
    headers['Content-Length'] = String(compressed.length);
    res.writeHead(statusCode, headers);
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(compressed);
    }
    return;
  }

  headers['Content-Length'] = String(bodyBuffer.length);
  res.writeHead(statusCode, headers);
  if (req.method === 'HEAD') {
    res.end();
  } else {
    res.end(bodyBuffer);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, SECURITY_HEADERS);
      res.end('Method Not Allowed');
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(parsedUrl.pathname);

    // 0a. Branded hero card image route: /card-image/:tripId.jpg
    const cardImageMatch = pathname.match(/^\/card-image\/([A-Za-z0-9_-]{4,128})\.jpg$/);
    if (cardImageMatch) {
      const jpgBuf = await renderBrandedCardImage(cardImageMatch[1]);
      if (jpgBuf) {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'image/jpeg',
          'Content-Length': String(jpgBuf.length),
          'Cache-Control': 'public, max-age=86400',
        });
        if (req.method === 'HEAD') res.end();
        else res.end(jpgBuf);
        return;
      }
      res.writeHead(302, {
        ...SECURITY_HEADERS,
        Location: DEFAULT_OG_IMAGE,
        'Cache-Control': 'public, max-age=300',
      });
      res.end();
      return;
    }

    // 0b. Shortlink redirect route: /t/:code -> /trip/:tripId?utm_medium=...&ct=...
    const shortMatch = pathname.match(/^\/t\/([A-Za-z0-9_-]{4,32})\/?$/);
    if (shortMatch) {
      const targetUrl = await fetchShortLink(shortMatch[1]);
      res.writeHead(302, {
        ...SECURITY_HEADERS,
        Location: targetUrl || `${SITE_ORIGIN}/`,
        'Cache-Control': 'no-cache',
      });
      res.end();
      return;
    }

    // 1. Dynamic per-trip Open Graph, TouristTrip JSON-LD & fallback HTML route: /trip/:tripId
    const tripMatch = pathname.match(/^\/trip\/([A-Za-z0-9_-]{4,128})\/?$/);
    if (tripMatch) {
      const tripId = tripMatch[1];
      const meta = await fetchSharedTripMeta(tripId);
      const html = meta ? injectOgMetadata(INDEX_HTML, meta) : INDEX_HTML;
      sendBody(req, res, 200, 'text/html; charset=utf-8', Buffer.from(html, 'utf8'), {
        'Cache-Control': 'public, max-age=300',
      });
      return;
    }

    // 1b. Static editorial trust pages: /about, /faq, /privacy, /terms
    const normalizedPath = pathname.replace(/\/+$/, '').toLowerCase();
    const trustMetaKey = normalizedPath === '/terms' ? '/privacy' : normalizedPath;
    if (STATIC_PAGE_META[trustMetaKey]) {
      const html = injectOgMetadata(INDEX_HTML, STATIC_PAGE_META[trustMetaKey]);
      sendBody(req, res, 200, 'text/html; charset=utf-8', Buffer.from(html, 'utf8'), {
        'Cache-Control': 'public, max-age=3600',
      });
      return;
    }

    // 2. Static file resolution (with path traversal guard)
    const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidatePath = path.resolve(DIST_DIR, relativePath);

    if (
      candidatePath.startsWith(DIST_DIR + path.sep) &&
      fs.existsSync(candidatePath) &&
      fs.statSync(candidatePath).isFile()
    ) {
      const ext = path.extname(candidatePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const fileBuf = fs.readFileSync(candidatePath);
      const cacheHeaders = pathname.startsWith('/assets/')
        ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
        : { 'Cache-Control': 'public, max-age=3600' };

      if (COMPRESSIBLE_EXTS.has(ext)) {
        sendBody(req, res, 200, contentType, fileBuf, cacheHeaders);
      } else {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': contentType,
          'Content-Length': String(fileBuf.length),
          ...cacheHeaders,
        });
        if (req.method === 'HEAD') res.end();
        else res.end(fileBuf);
      }
      return;
    }

    // 3. SPA fallback (mark unknown paths noindex to prevent soft-404 crawl pollution)
    const fallbackHtml = INDEX_HTML.replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      '<meta name="robots" content="noindex, follow">'
    );
    sendBody(req, res, 200, 'text/html; charset=utf-8', Buffer.from(fallbackHtml, 'utf8'), {
      'Cache-Control': 'no-cache',
    });
  } catch (err) {
    console.error('Server error:', err);
    sendBody(req, res, 200, 'text/html; charset=utf-8', Buffer.from(INDEX_HTML, 'utf8'));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`TripGen server listening on port ${PORT}`);
});
