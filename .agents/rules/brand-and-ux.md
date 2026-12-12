---
trigger: glob
globs: "components/**,App.tsx,index.css,index.html,tailwind.config.js"
description: "TripGen Modern Editorial brand voice, Tailwind token integrity, and WCAG/mobile UI rules"
---

# Brand, UX & Accessibility Rules

1. **Modern Editorial Voice Only:** Use clean, editorial travel language (`Plan Your Trip`, `Generate Itinerary`, `My Trips`, `Journal`, `Profile`, `Share Itinerary`, `Travel Notes`). Do not introduce nautical metaphors (`Chart`, `Voyage`, `Captain`, `Logbook`, `Bridge`).
2. **Valid Tailwind Tokens Only:** Prefer the active Matcha & Persimmon Editorial tokens from `tailwind.config.js` (`cream-canvas`, `paper-card`, `matcha-inset`, `leaf-rule`, `matcha-deep`, `acid-mint`, `persimmon`, `persimmon-soft`, `ink-900`, `ink-700`, `ink-muted`) or standard Tailwind palette colors. Never reference undefined `navy-50`, `navy-200`, `navy-500`, or `navy-600`.
3. **WCAG & Mobile Hygiene:**
   - Never use `user-scalable=no` in `index.html`.
   - Never apply global `user-select: none` on body/content (users must be able to copy place names and addresses).
   - Every icon-only button (including mobile bottom nav) must have an explicit `aria-label`.
   - Maintain `>= 44px` touch targets and zero horizontal overflow at `390px` and `1440px`.
   - Avoid native `alert()`/`confirm()` dialogs; use inline feedback or modals with `Escape` key support.
4. **Stable Test Selectors:** Preserve `data-testid` attributes used by `scripts/smoke-test.py` when editing UI copy.
5. **Visual-First, Zero-Clutter Craft (Preserve Tactile Identity):**
   - Users scan visually and don't read dense forms: cut redundant eyebrow labels, box-in-box nesting, and duplicated metadata (show route, dates, pace, and budget once).
   - **One control per job & conditional visibility:** Merge stacked visual displays + sliders into one direct-manipulation control; hide conditional UI until relevant (no split bar for 1 city, no `Ed. I / Ed. II` switcher until Edition II exists).
   - **Progressive disclosure & scroll discovery:** Keep headers calm (`Save`, `Share`), tuck secondary actions into `···`, and keep major sections scroll-discoverable via quiet jump links rather than burying them behind tabs.
   - **Tactile Boarding-Pass punch:** Avoid flat, generic minimalism—preserve Deep Matcha (`#166534`) top bands, perforated dashed dividers, crisp borders on stop cards, and vertical dashed transit connectors (`docs/brand-voice.md`).
   - **Uniform rhythm, direct manipulation & focus stability:** Keep sibling pills/tracks to `46px` on borderless `matcha-inset` fills; prefer drag-to-reorder/remove and hover-only `−` over permanent `← → ×` clutter; use self-explanatory labels (`Keep` / `Kept for Refine`, not ambiguous `Pin`); never unmount/remount an `<input>` during visual state transitions, and auto-focus newly added empty items.
6. **Zero "AI Slop" & Strict Media Discipline:**
   - Keep media/illustration cards frameless—never add decorative colored bottom borders/stripes or synthetic/cartoon SVG placeholder art.
   - **City-level headers & route cards:** Use curated/CDN mid-century gouache illustrations (`public/illustrations/*.jpg`, natively `640×360`—never stretch full-width; keep at crisp postcard proportions `<= 220px` wide and avoid floating overlapping controls on `390px` mobile). For cities without an illustration, render the Warm Editorial Luggage-Tag / Topographic fallback (`utils/cityIllustrations.ts`)—never mix raw Wikipedia/stock photos, never show a mismatched city's artwork, and never leave stark blank white cards.
   - **Stop-level cards (Itinerary):** Use real verified venue photography (`52×52px` thumbnails, expand-on-click) on individual activity/restaurant stops.
   - **Protected sections:** Do not alter `Visual Highlights`, `Recommended Stays`, or `TravelNotesSection.tsx` (Baggage Tags) unless explicitly asked.
7. **Preview-First UI Iteration:** Before editing code for non-trivial UI redesigns, pull latest `origin/main`, read `docs/brand-voice.md`, and present an interactive HTML preview with an accurate **"Current (Live)"** baseline tab alongside new options (using real photos/illustrations and showing full-page context against adjacent panes). Keep the user's chosen option as the baseline on follow-up rounds.
