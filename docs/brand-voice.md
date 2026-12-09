# TripGen — Brand Voice & Visual Identity Guide

> **Shareable operating brief for product, design, engineering, and marketing agents.**

---

## 1. One-Line Positioning
**“Modern Editorial Travel — *Monocle* magazine meets a bespoke first-class boarding pass.”**

TripGen feels like a well-traveled, discerning friend handing you a beautifully typeset itinerary on heavy cream stock—never a noisy booking engine, and never a gimmicky “AI tool.”

---

## 2. Brand Personality (4 Pillars)
1. **Composed, not frantic:** Calm cream canvas (`#F6F8F2`), generous breathing room, and quiet typography. Planning a trip should feel like the *start* of the vacation, not a spreadsheet chore.
2. **Visual-first, not wordy:** Users don’t read forms—they scan art, proportions, and cues. Prefer direct manipulation and visual shorthand over labels and instructions (e.g., one unified split timeline bar instead of two sliders; `• Slow · •• Balanced · ••• Packed` instead of prose; `AM → PM` instead of full sentences; drag-and-drop instead of permanent `← → ×` buttons).
3. **Tactile & analog-inspired, not sterile tech:** Boarding-pass perforations, IATA codes (`LIS → SVQ`), ink passport stamps, topographic luggage tags, and mid-century gouache city illustrations. Borrows the romance of classic print travel without feeling dated.
4. **Editorial & refined, never gimmicky:** Warm, grounded copy (*“Plan Your Trip”*, *“composed around how you travel”*, *“Travel Notes”*). Zero kitschy themes (no nautical metaphors like *Chart Your Course*, *Captain’s Notes*, *Logbook*) and zero “AI slop” (no gratuitous neon gradients, colored bottom stripes, or clashing stock photos).

---

## 3. Visual Signature

### Color Palette — *Matcha & Persimmon Editorial*
| Token | Hex | Role |
| :--- | :--- | :--- |
| `cream-canvas` | `#F6F8F2` | Primary page canvas; calm, paper-warm backdrop |
| `paper-card` | `#FFFFFF` | Elevated boarding-pass & folio surfaces |
| `matcha-inset` | `#E8EFE2` | Soft borderless pill/segmented control tracks |
| `leaf-rule` | `#CAD8C0` | Hairline editorial dividers & dashed perforations |
| `matcha-deep` | `#166534` | Brand anchor, active states, primary trust tone |
| `acid-mint` | `#D7F5DF` | Fresh highlight badges (`6d`, `+ Add city`, WhatsApp pill) |
| `persimmon` | `#FF4B1F` | Decisive primary CTA (`Generate Itinerary`) & route contrast |
| `ink-900` / `ink-700` / `ink-muted` | `#101A12` / `#28382B` / `#4E6152` | High-contrast editorial typography hierarchy |

### Typography Trio
- **Editorial Serif (`Newsreader`):** Magazine warmth for headings, calendar months, and journal moments.
- **Modern Sans (`Instrument Sans`):** Crisp, effortless clarity for UI controls and body copy.
- **Precision Mono (`IBM Plex Mono`):** Travel-document precision for IATA codes (`LIS`, `MAA`, `SEL`), day counts (`6d`), dates, and boarding-stub metadata.

### Imagery & Illustration Rules
- **Style:** Mid-century modern **gouache & risograph editorial travel illustrations** (warm cream, sage green, terracotta, ochre, golden-hour light, no text/borders/watermarks).
- **Strict visual cohesion:** Never mix raw stock or Wikipedia photos beside gouache illustrations, and never show a mismatched city’s illustration as a fallback.
- **Fallback standard:** When a city doesn’t have a gouache illustration yet (or is empty), render a **Warm Editorial Luggage-Tag Card**—soft palette-matched gradient, faint topographic contour lines, and a muted IATA watermark (`MAA`, `SEL`, `LAS`, or `STOP N`).

---

## 4. Tone of Voice Cheat Sheet

| Use This (Modern Editorial) | Never Use This |
| :--- | :--- |
| *"Plan Your Trip"* | *"Chart Your Course"* / *"Launch Your Voyage"* |
| *"Composed around how you travel."* | *"Supercharge your vacation with AI!"* |
| *"Route · 3 stops"* / *"Travel Notes"* | *"Captain’s Logbook"* / *"Input Parameters"* |
| *"Slow · Balanced · Packed"* | *"Select desired daily activity density"* |
| *"Shapes how full Day 1 is"* | *"Configure Day 1 temporal arrival window"* |
| *"Share Itinerary"* / *"My Trips"* / *"Journal"* | *"Share Voyage"* / *"Bridge"* |

---

## 5. UI & Copy Principles for Agents
- **Respect impatience:** Keep controls to one uniform height (`46px` pills/tracks), minimize eyebrow labels when icons or context already speak for themselves, and hide secondary actions (`−` remove, `+ Add travel notes`) until needed.
- **Zero clutter at rest:** Only show a timeline split bar when there are `>= 2` cities; only show one popover at a time on a segmented bar.
- **Mobile & accessibility baseline:** Preserve `>= 44px` interactive touch targets, clear `aria-label`s on icon-only controls, and zero horizontal overflow on `390px` viewports.

---

## 6. The 3-Question Litmus Test
Before shipping any screen, component, or sentence for TripGen, ask:
1. **Can we show this visually instead of asking the user to read?**
2. **Does it look like something you’d be proud to screenshot and text to a friend?**
3. **Would it feel at home in *Monocle* or *Cereal* magazine?**
