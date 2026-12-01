#!/usr/bin/env node
/**
 * Syncs daily GA4 traffic & TripGen funnel events into the `GA4_Daily` tab of
 * the TripGen Weekly Scorecard Google Sheet.
 *
 * Zero external dependencies — uses Node 22 built-in `crypto` and `fetch`.
 *
 * Required environment variables:
 *   GA4_PROPERTY_ID       - Numeric GA4 Property ID (e.g. "412345678", NOT "G-...")
 *   GCP_SCORECARD_SA_JSON - Service account JSON key with:
 *                           1) GA4 Property "Viewer" role
 *                           2) Google Sheet "Editor" access
 * Optional environment variables:
 *   SCORECARD_SHEET_ID    - Defaults to TripGen — Weekly Scorecard
 *   GA4_LOOKBACK_DAYS     - Defaults to 14 (inclusive of today)
 *   GA4_SHEET_TAB         - Defaults to "GA4_Daily"
 */

import crypto from 'node:crypto';

const DEFAULT_SHEET_ID = '1_LOfdBz_hQaeo6sDQB7w5J7bHHqLXdF-UaTKRu1fzKc';
const DEFAULT_TAB_NAME = 'GA4_Daily';
const DEFAULT_LOOKBACK_DAYS = 14;

const FUNNEL_EVENTS = [
  'trip_form_started',
  'trip_generation_started',
  'trip_generation_completed',
  'trip_generation_failed',
  'itinerary_option2_generated',
  'trip_saved',
  'trip_shared',
  'shared_trip_viewed',
  'trip_exported',
  'auth_completed',
];

const HEADERS = [
  'Date',
  'Active Users',
  'New Users',
  'Sessions',
  'Page Views',
  'Form Started',
  'Gen Started',
  'Gen Completed',
  'Gen Failed',
  'Option 2 Gen',
  'Trip Saved',
  'Trip Shared',
  'Shared Viewed',
  'Trip Exported',
  'Auth Completed',
  'Synced At (UTC)',
];

function base64UrlEncode(input) {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: [
        'https://www.googleapis.com/auth/analytics.readonly',
        'https://www.googleapis.com/auth/spreadsheets',
      ].join(' '),
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );

  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), serviceAccount.private_key);
  const assertion = `${signingInput}.${base64UrlEncode(signature)}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OAuth2 token exchange failed (${res.status}): ${body}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function runGa4Report(accessToken, propertyId, body) {
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GA4 runReport failed (${res.status}): ${text}`);
  }
  return res.json();
}

function formatGa4Date(yyyymmdd) {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd;
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

async function ensureSheetTabExists(accessToken, sheetId, tabName) {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=sheets.properties.title`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!metaRes.ok) {
    const text = await metaRes.text();
    throw new Error(`Sheets metadata fetch failed (${metaRes.status}): ${text}`);
  }
  const meta = await metaRes.json();
  const exists = (meta.sheets || []).some((s) => s.properties?.title === tabName);
  if (exists) return;

  const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`;
  const addRes = await fetch(batchUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: [{ addSheet: { properties: { title: tabName } } }],
    }),
  });
  if (!addRes.ok) {
    const text = await addRes.text();
    throw new Error(`Failed to create sheet tab "${tabName}" (${addRes.status}): ${text}`);
  }
}

async function writeRowsToSheet(accessToken, sheetId, tabName, rows) {
  const range = encodeURIComponent(`${tabName}!A1`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ values: rows }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Sheets values update failed (${res.status}): ${text}`);
  }
}

async function main() {
  const propertyId = (process.env.GA4_PROPERTY_ID || '').trim();
  const saJsonRaw = (process.env.GCP_SCORECARD_SA_JSON || '').trim();
  const sheetId = (process.env.SCORECARD_SHEET_ID || DEFAULT_SHEET_ID).trim();
  const tabName = (process.env.GA4_SHEET_TAB || DEFAULT_TAB_NAME).trim();
  const lookbackDays = Math.max(1, Number(process.env.GA4_LOOKBACK_DAYS || DEFAULT_LOOKBACK_DAYS));

  if (!propertyId) {
    throw new Error('Missing required env var: GA4_PROPERTY_ID (numeric GA4 Property ID)');
  }
  if (propertyId.startsWith('G-')) {
    throw new Error(
      `GA4_PROPERTY_ID must be the numeric Property ID from GA4 Admin → Property Details, not the Measurement ID (${propertyId})`,
    );
  }
  if (!saJsonRaw) {
    throw new Error('Missing required env var: GCP_SCORECARD_SA_JSON');
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(saJsonRaw);
  } catch (err) {
    throw new Error(`Failed to parse GCP_SCORECARD_SA_JSON as JSON: ${err.message}`);
  }

  const accessToken = await getAccessToken(serviceAccount);
  const startDate = `${lookbackDays - 1}daysAgo`;
  const endDate = 'today';

  const [trafficReport, eventsReport] = await Promise.all([
    runGa4Report(accessToken, propertyId, {
      dateRanges: [{ startDate, endDate }],
      dimensions: [{ name: 'date' }],
      metrics: [
        { name: 'activeUsers' },
        { name: 'newUsers' },
        { name: 'sessions' },
        { name: 'screenPageViews' },
      ],
      orderBys: [{ dimension: { dimensionName: 'date' }, desc: true }],
    }),
    runGa4Report(accessToken, propertyId, {
      dateRanges: [{ startDate, endDate }],
      dimensions: [{ name: 'date' }, { name: 'eventName' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: {
        filter: {
          fieldName: 'eventName',
          inListFilter: { values: FUNNEL_EVENTS },
        },
      },
    }),
  ]);

  const byDate = new Map();

  for (const row of trafficReport.rows || []) {
    const rawDate = row.dimensionValues?.[0]?.value;
    if (!rawDate) continue;
    const date = formatGa4Date(rawDate);
    byDate.set(date, {
      activeUsers: Number(row.metricValues?.[0]?.value || 0),
      newUsers: Number(row.metricValues?.[1]?.value || 0),
      sessions: Number(row.metricValues?.[2]?.value || 0),
      screenPageViews: Number(row.metricValues?.[3]?.value || 0),
      events: Object.fromEntries(FUNNEL_EVENTS.map((e) => [e, 0])),
    });
  }

  for (const row of eventsReport.rows || []) {
    const rawDate = row.dimensionValues?.[0]?.value;
    const eventName = row.dimensionValues?.[1]?.value;
    const count = Number(row.metricValues?.[0]?.value || 0);
    if (!rawDate || !eventName) continue;
    const date = formatGa4Date(rawDate);
    if (!byDate.has(date)) {
      byDate.set(date, {
        activeUsers: 0,
        newUsers: 0,
        sessions: 0,
        screenPageViews: 0,
        events: Object.fromEntries(FUNNEL_EVENTS.map((e) => [e, 0])),
      });
    }
    byDate.get(date).events[eventName] = count;
  }

  const syncedAt = new Date().toISOString();
  const sortedDates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));

  const sheetRows = [
    HEADERS,
    ...sortedDates.map((date) => {
      const entry = byDate.get(date);
      return [
        date,
        entry.activeUsers,
        entry.newUsers,
        entry.sessions,
        entry.screenPageViews,
        ...FUNNEL_EVENTS.map((ev) => entry.events[ev] || 0),
        syncedAt,
      ];
    }),
  ];

  await ensureSheetTabExists(accessToken, sheetId, tabName);
  await writeRowsToSheet(accessToken, sheetId, tabName, sheetRows);

  console.log(`Synced ${sortedDates.length} day(s) of GA4 metrics to "${tabName}" in sheet ${sheetId}.`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
