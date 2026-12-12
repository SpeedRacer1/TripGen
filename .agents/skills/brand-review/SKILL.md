---
name: brand-review
description: "Audit TripGen UI files for Modern Editorial brand voice consistency, undefined Tailwind tokens, and WCAG/mobile accessibility."
---

# Brand & UX Review Playbook

1. Scan `App.tsx`, `components/`, `index.html`, and `index.css` for:
   - Legacy nautical copy (`Chart Your Course`, `Chart Voyage`, `Captain`, `Voyage`, `Logbook`, `Bridge`).
   - Undefined Tailwind `navy-*` classes (only `navy-900`, `navy-800`, `navy-700` exist in `tailwind.config.js`).
   - WCAG blockers (`user-scalable=no`, global `user-select: none`, icon-only buttons missing `aria-label`, native `alert()`, touch targets `< 44px`).
   - UI clutter & cohesion regressions: redundant stacked controls, duplicated metadata pills, mismatched sibling pill/track heights, un-collapsed secondary header actions, decorative "AI slop" colored borders or synthetic SVG placeholders, stretched/pixelated `640×360` gouache illustrations (`> 220px` wide), overlapping pills on `390px` mobile, clashing stock/Wikipedia photos on city headers or blank white fallback cards, and conditional `<input>` remounts that drop focus while typing.
2. Summarize findings by severity and file GitHub Issues (`agent:brand`, `priority:p0..p2`) with exact file/line references.
