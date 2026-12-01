---
name: brand-review
description: "Audit TripGen UI files for Modern Editorial brand voice consistency, undefined Tailwind tokens, and WCAG/mobile accessibility."
---

# Brand & UX Review Playbook

1. Scan `App.tsx`, `components/`, `index.html`, and `index.css` for:
   - Legacy nautical copy (`Chart Your Course`, `Chart Voyage`, `Captain`, `Voyage`, `Logbook`, `Bridge`).
   - Undefined Tailwind `navy-*` classes (only `navy-900`, `navy-800`, `navy-700` exist in `tailwind.config.js`).
   - WCAG blockers (`user-scalable=no`, global `user-select: none`, icon-only buttons missing `aria-label`, native `alert()`, touch targets `< 44px`).
2. Summarize findings by severity and file GitHub Issues (`agent:brand`, `priority:p0..p2`) with exact file/line references.
