#!/usr/bin/env node
/**
 * Batch generator for TripGen's Tier-1 curated editorial city illustrations.
 *
 * Uses a single locked Monocle / New Yorker mid-century gouache art direction
 * so every destination blends seamlessly with TripGen's Matcha & Persimmon palette.
 *
 * Usage:
 *   GEMINI_API_KEY=... node scripts/generate-city-illustrations.mjs
 *   GEMINI_API_KEY=... node scripts/generate-city-illustrations.mjs --only=paris,chennai,seoul
 *   node scripts/generate-city-illustrations.mjs --dry-run
 *
 * Zero-PR Hosting:
 *   Upload the generated .jpg files to your public Firebase Storage / GCS folder
 *   (e.g. gs://<bucket>/city-illustrations/) and set VITE_CITY_ILLUSTRATIONS_BASE_URL.
 *   New cities appear live immediately without code changes, PRs, or redeploys.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

export const TOP_CITIES = [
  // Europe
  { slug: 'paris', scene: 'Paris France, Eiffel Tower rising over Haussmann limestone rooftops and Seine riverfront' },
  { slug: 'london', scene: 'London UK, Tower Bridge and red double-decker bus along the sunlit Thames river' },
  { slug: 'barcelona', scene: 'Barcelona Spain, Sagrada Familia spires and sunny palm-lined Eixample boulevard' },
  { slug: 'amsterdam', scene: 'Amsterdam Netherlands, narrow gabled canal houses, arched bridge and bicycles along calm water' },
  { slug: 'venice', scene: 'Venice Italy, Grand Canal sunlit palazzos, Rialto Bridge and moored wooden gondolas' },
  { slug: 'florence', scene: 'Florence Italy, terracotta Duomo dome and Ponte Vecchio over the golden Arno river' },
  { slug: 'milan', scene: 'Milan Italy, gothic Duomo spires and sunlit Galleria archway with vintage yellow tram' },
  { slug: 'amalfi', scene: 'Amalfi Coast Italy, pastel cliffside Positano villas tumbling down to turquoise Mediterranean sea' },
  { slug: 'athens', scene: 'Athens Greece, sunlit Acropolis Parthenon above whitewashed Plaka neighborhood and olive trees' },
  { slug: 'santorini', scene: 'Santorini Greece, whitewashed cliffside houses and cobalt blue domes overlooking the caldera' },
  { slug: 'istanbul', scene: 'Istanbul Turkey, domed mosques and slender minarets along the golden Bosphorus strait with ferries' },
  { slug: 'prague', scene: 'Prague Czech Republic, Charles Bridge stone arches and red-roofed Old Town spires at dusk' },
  { slug: 'vienna', scene: 'Vienna Austria, grand baroque palace domes, tree-lined Ringstrasse and classic cafe terrace' },
  { slug: 'zurich', scene: 'Zurich Switzerland, Limmat riverfront guild houses, twin church spires and distant snowy Alps' },
  { slug: 'brussels', scene: 'Brussels Belgium, ornate gilded Grand Place townhouses and lively sunlit cobblestone square' },
  { slug: 'bruges', scene: 'Bruges Belgium, medieval brick belfry tower and quiet tree-lined canal with stone bridge' },
  { slug: 'edinburgh', scene: 'Edinburgh Scotland, dramatic castle perched on volcanic rock above stone Old Town tenements' },
  { slug: 'dublin', scene: 'Dublin Ireland, Ha Penny pedestrian bridge over the Liffey river and Georgian brick facades' },
  { slug: 'reykjavik', scene: 'Reykjavik Iceland, colorful corrugated tin houses, Hallgrimskirkja church and distant snowy peaks' },
  { slug: 'berlin', scene: 'Berlin Germany, Brandenburg Gate and sunlit tree-lined boulevard with television tower in distance' },
  { slug: 'munich', scene: 'Munich Germany, Marienplatz gothic town hall spires and sunny chestnut-shaded beer garden' },
  { slug: 'stockholm', scene: 'Stockholm Sweden, warm ochre Gamla Stan waterfront buildings reflecting on calm archipelago water' },
  { slug: 'copenhagen', scene: 'Copenhagen Denmark, colorful Nyhavn harbor townhouses, wooden sailboats and bicycles' },
  // Asia & Middle East
  { slug: 'seoul', scene: 'Seoul South Korea, traditional Bukchon hanok tiled roofs with N Seoul Tower rising behind pine hills' },
  { slug: 'osaka', scene: 'Osaka Japan, sunlit Osaka Castle surrounded by blossoming trees and lively canal bridge' },
  { slug: 'bangkok', scene: 'Bangkok Thailand, golden Wat Arun temple spires along the Chao Phraya river with longtail boats' },
  { slug: 'singapore', scene: 'Singapore, tropical garden supertrees, waterfront promenade and colorful Peranakan shophouses' },
  { slug: 'hong-kong', scene: 'Hong Kong, Victoria Harbour Star Ferry crossing before terraced hillside skyline and green peaks' },
  { slug: 'taipei', scene: 'Taipei Taiwan, Taipei 101 tower rising above warm lantern-lit street markets and lush mountains' },
  { slug: 'bali', scene: 'Bali Indonesia, terraced emerald rice paddies, carved stone temple gate and swaying palm trees' },
  { slug: 'hanoi', scene: 'Hanoi Vietnam, red Huc bridge over Hoan Kiem lake and French-colonial yellow shophouses' },
  { slug: 'chiang-mai', scene: 'Chiang Mai Thailand, golden mountain temple stupa above warm brick old city gate and lanterns' },
  { slug: 'dubai', scene: 'Dubai UAE, soaring modern skyline silhouettes and traditional wooden abra boats on calm creek' },
  // India
  { slug: 'chennai', scene: 'Chennai India, sunlit Marina Beach promenade, colorful Dravidian temple gopuram and swaying coconut palms' },
  { slug: 'mumbai', scene: 'Mumbai India, Gateway of India stone arch beside the Arabian Sea and Marine Drive art deco skyline' },
  { slug: 'delhi', scene: 'New Delhi India, red sandstone Humayun Tomb domes framed by manicured gardens and sunlit arches' },
  { slug: 'jaipur', scene: 'Jaipur India, ornate terracotta-pink Hawa Mahal palace lattice facade under warm golden sky' },
  { slug: 'goa', scene: 'Goa India, sunlit Portuguese-style pastel villas, palm-fringed golden beach and calm coastal coves' },
  { slug: 'bengaluru', scene: 'Bengaluru India, grand neo-Dravidian Vidhana Soudha facade framed by blooming rain trees and gardens' },
  // Americas
  { slug: 'new-york', scene: 'New York City USA, sunlit Brooklyn Bridge cables and warm brick brownstones facing Manhattan skyline' },
  { slug: 'san-francisco', scene: 'San Francisco USA, iconic terracotta Golden Gate Bridge above coastal hills and Victorian painted houses' },
  { slug: 'los-angeles', scene: 'Los Angeles USA, tall palm-lined boulevard leading toward Griffith Observatory and golden coastal hills' },
  { slug: 'las-vegas', scene: 'Las Vegas USA, retro-modern desert boulevard lights at sunset with warm Red Rock canyon mountains behind' },
  { slug: 'miami', scene: 'Miami USA, pastel Art Deco oceanfront hotels, palm trees and turquoise Atlantic shoreline' },
  { slug: 'chicago', scene: 'Chicago USA, architectural riverfront towers, steel drawbridge and sunlit Lake Michigan promenade' },
  { slug: 'honolulu', scene: 'Honolulu Hawaii, Diamond Head volcanic crater rising above golden Waikiki beach and outrigger canoes' },
  { slug: 'mexico-city', scene: 'Mexico City Mexico, Palacio de Bellas Artes golden dome and leafy Roma Norte jacaranda-lined streets' },
  { slug: 'cancun', scene: 'Cancun Mexico, turquoise Caribbean coastline, swaying palms and ancient coastal limestone ruins' },
  { slug: 'rio-de-janeiro', scene: 'Rio de Janeiro Brazil, Sugarloaf Mountain rising above sweeping Copacabana bay and lush green peaks' },
  { slug: 'montreal', scene: 'Montreal Canada, cobblestone Old Montreal stone facades, copper domes and autumn-tinted Mount Royal' },
  { slug: 'vancouver', scene: 'Vancouver Canada, waterfront seawall, glass harbor skyline and misty evergreen coastal mountains' },
  { slug: 'toronto', scene: 'Toronto Canada, CN Tower rising over sunlit waterfront ferries and warm brick Distillery District' },
  { slug: 'banff', scene: 'Banff Canada, turquoise glacier lake surrounded by towering pine forests and jagged Rocky Mountain peaks' },
  // Africa & Oceania
  { slug: 'marrakech', scene: 'Marrakech Morocco, warm terracotta medina walls, Koutoubia minaret and palm-shaded courtyard arches' },
  { slug: 'cairo', scene: 'Cairo Egypt, golden pyramids on the desert horizon and felucca sailboats gliding along the Nile' },
  { slug: 'cape-town', scene: 'Cape Town South Africa, dramatic flat-topped Table Mountain above colorful Bo-Kaap houses and blue bay' },
  { slug: 'sydney', scene: 'Sydney Australia, sculptural white Opera House sails and Harbour Bridge gleaming over sunlit blue harbor' },
  { slug: 'melbourne', scene: 'Melbourne Australia, Flinders Street heritage dome, classic tram and leafy cobblestone cafe laneway' },
  { slug: 'queenstown', scene: 'Queenstown New Zealand, crystal alpine Lake Wakatipu framed by dramatic Remarkables mountain peaks' },
];

const STYLE_SUFFIX =
  'Stylish mid-century modern editorial travel illustration, Monocle and New Yorker magazine gouache and risograph art style, warm cream, sage green, terracotta and ochre palette, clean artistic brushwork, golden hour light, no text, no borders, no watermark';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const onlyArg = args.find((a) => a.startsWith('--only='));
  const outArg = args.find((a) => a.startsWith('--out='));
  const outDir = outArg
    ? path.resolve(outArg.replace('--out=', ''))
    : path.resolve('public/illustrations');

  const filterSlugs = onlyArg
    ? new Set(onlyArg.replace('--only=', '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  const targets = filterSlugs
    ? TOP_CITIES.filter((c) => filterSlugs.has(c.slug))
    : TOP_CITIES;

  await fs.mkdir(outDir, { recursive: true });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!dryRun && !apiKey) {
    console.error('Missing GEMINI_API_KEY. Run with --dry-run to preview prompts or set GEMINI_API_KEY.');
    process.exit(1);
  }

  console.log(`Target directory: ${outDir}`);
  console.log(`Cities queued: ${targets.length}${dryRun ? ' (dry-run)' : ''}`);

  for (const city of targets) {
    const destPath = path.join(outDir, `${city.slug}.jpg`);
    try {
      await fs.access(destPath);
      console.log(`  [skip] ${city.slug}.jpg already exists`);
      continue;
    } catch {
      // File does not exist yet
    }

    const prompt = `${city.scene}. ${STYLE_SUFFIX}`;
    if (dryRun) {
      console.log(`  [plan] ${city.slug}.jpg -> ${prompt}`);
      continue;
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: { sampleCount: 1, aspectRatio: '16:9', outputOptions: { mimeType: 'image/jpeg', compressionQuality: 82 } },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`  [fail] ${city.slug}: HTTP ${res.status} — ${errText.slice(0, 180)}`);
      continue;
    }

    const data = await res.json();
    const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
    if (!b64) {
      console.error(`  [fail] ${city.slug}: no image bytes returned`);
      continue;
    }

    await fs.writeFile(destPath, Buffer.from(b64, 'base64'));
    console.log(`  [done] ${city.slug}.jpg`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
