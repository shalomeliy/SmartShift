# Design principles: SmartShift

Taken from the code. Change this file when the look changes on purpose.

- Hebrew first, right to left (`dir="rtl"`); 15 other languages, so check left-to-right too (directional icons flip).
- Dark theme: `slate-950` background, `slate-100` text, system font (`src/index.css`).
- Phone first, installable web app; the keyboard resizes the content.
- Amber outline blink means "press here" (the voice assistant's hint); respect reduced motion.
- Turning a feature off hides it and never deletes data.
- Reuse `src/components/` before adding a new one.
- Speed budget: LCP up to 2.5 s, INP up to 200 ms, CLS up to 0.1.
