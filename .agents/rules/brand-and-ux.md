---
trigger: glob
globs: "components/**,App.tsx,index.css,index.html,tailwind.config.js"
description: "TripGen Modern Editorial brand voice, Tailwind token integrity, and WCAG/mobile UI rules"
---

# Brand, UX & Accessibility Rules

1. **Modern Editorial Voice Only:** Use clean, editorial travel language (`Plan Your Trip`, `Generate Itinerary`, `My Trips`, `Journal`, `Profile`, `Share Itinerary`, `Travel Notes`). Do not introduce nautical metaphors (`Chart`, `Voyage`, `Captain`, `Logbook`, `Bridge`).
2. **Valid Tailwind Tokens Only:** Only use color tokens defined in `tailwind.config.js` (e.g., `navy-900`, `navy-800`, `navy-700`, `parchment-200`, `gold-500`) or standard Tailwind palette colors (`slate-*`, `gray-*`). Never reference undefined `navy-50`, `navy-200`, `navy-500`, or `navy-600`.
3. **WCAG & Mobile Hygiene:**
   - Never use `user-scalable=no` in `index.html`.
   - Never apply global `user-select: none` on body/content (users must be able to copy place names and addresses).
   - Every icon-only button (including mobile bottom nav) must have an explicit `aria-label`.
   - Maintain `>= 44px` touch targets and zero horizontal overflow at `390px` and `1440px`.
   - Avoid native `alert()`/`confirm()` dialogs; use inline feedback or modals with `Escape` key support.
4. **Stable Test Selectors:** Preserve `data-testid` attributes used by `scripts/smoke-test.py` when editing UI copy.
