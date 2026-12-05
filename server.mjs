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
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg?v=3`;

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
    const schedule = getFirestoreArray(primaryOption.schedule);

    const dayCount = schedule.length;
    let stopCount = 0;
    let heroImage = '';

    for (const dayItem of schedule) {
      const dayFields = getFirestoreMap(dayItem);
      const dayStops = [
        ...getFirestoreArray(dayFields.morning),
        ...getFirestoreArray(dayFields.afternoon),
        ...getFirestoreArray(dayFields.evening),
        ...getFirestoreArray(dayFields.activities),
      ];
      stopCount += dayStops.length;
      if (!heroImage) {
        for (const stopItem of dayStops) {
          const stopFields = getFirestoreMap(stopItem);
          const photoUrl = getFirestoreString(stopFields.photoUrl).trim();
          if (photoUrl.startsWith('https://')) {
            heroImage = photoUrl;
            break;
          }
        }
      }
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

    return {
      title: displayTitle,
      description: displayDescription,
      image: heroImage || DEFAULT_OG_IMAGE,
      url: `${SITE_ORIGIN}/trip/${encodeURIComponent(tripId)}`,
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

function injectOgMetadata(html, meta) {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.image);
  const safeUrl = escapeHtml(meta.url);

  return html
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
}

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

    // 0. Shortlink redirect route: /t/:code -> /trip/:tripId?utm_medium=...&ct=...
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

    // 1. Dynamic per-trip Open Graph route: /trip/:tripId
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

    // 3. SPA fallback
    sendBody(req, res, 200, 'text/html; charset=utf-8', Buffer.from(INDEX_HTML, 'utf8'), {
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
