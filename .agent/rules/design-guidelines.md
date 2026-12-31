# Presso Design Guidelines & Anti-AI-Slop Rules

These rules apply to every UI, CSS, icon, copy, and layout change in Presso.

## 1. Corner Radius and Shapes
1. Use different corner radii for components of different sizes.
2. Adjust inner corner radii based on the outer corner radius and spacing (`outer = inner + padding`).
3. Do not make all buttons and tags pill-shaped.
4. Keep the corner radius consistent for components of the same type.

Scale:
- `--radius-panel`: `12px` (dialogs, popovers, drop zone, toasts)
- `--radius-control`: `8px` (buttons, segmented tracks, queue rows, media frames)
- `--radius-inner`: `6px` (inputs, selects, small status chips)
- `--radius-micro`: `4px` (segmented active tab, thumbnails, keycaps)

## 2. Spacing and White Space
5. Prioritize the following pixel spacings: `4, 8, 12, 16, 24, 32, 48`.
6. Spacing within a group must be smaller than spacing between groups.
7. Text must not sit flush against card or panel edges.
8. Avoid large areas of pointless white space.

## 3. Alignment and Layout
9. Strictly align headings, body text, icons, and buttons.
10. Standardize icon size (`16px`), stroke weight (`regular`, `fill` only for active/status), and text spacing (`8px`).
11. Use indentation to distinguish menu levels.
12. Do not make all content into cards of the same size.

## 4. Typography and Information Hierarchy
13. Every section needs a clear visual focal point.
14. Avoid bolding all text at once.
15. Secondary text should be de-emphasized but still clearly readable.
16. Highlight key numbers and align numbers consistently (`font-variant-numeric: tabular-nums`).

## 5. Color and Decoration
17. Do not default to blue-purple gradients and glow effects.
18. Do not give every icon a colored background.
19. Reduce nested cards and redundant borders.
20. Keep shadows soft and natural; avoid heavy shadows.
21. Do not rely on color alone to distinguish different states (always pair color with icon and/or text).

## 6. Product Identity
22. Avoid cookie-cutter homepage design templates.
23. Choose a design style based on the product's purpose (quiet, calibrated media workbench).
24. Use real content; do not make up data and features.
25. Keep the brand, typography, and interaction style consistent.

## 7. Anti-AI-Slop Constraints
- Delete redundant text, eyebrow text, and unnecessary section labels.
- Ban middle dots (`·`) and arrow symbols (`→`) in interface copy.
- One typeface: `"Segoe UI Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.
- Three sizes only: `12px` (`--text-meta`), `13px` (`--text-body`), `16px` (`--text-title`).
- No serif fonts in the product.
- No bold font weights (`600`, `700`, `800` banned; use `400` and `500` only).
- One icon set: `@phosphor-icons/react` (no `lucide-react`, no emojis).
- Name tokens for what they do (`--canvas-bg`, `--panel-bg`, `--ink-primary`, `--action-primary`, etc.).
- Zero layout shifts: reserve width for dynamic numeric readouts (`tabular-nums`).
- Design every state: `default`, `hover` (gated by `@media (hover: hover)`), `active`, `focus-visible`, `disabled`, `loading`, `empty`, `dragging`, `processing`, `done`, `error`.

## 8. Mandatory Visual Verification
Before delivery, open a real browser and take actual screenshots on:
- Computer (`1440×900`)
- Tablet (`820×1180`)
- Phone (`390×844`)

Inspect every screenshot for corner radius, spacing, alignment, visual focal points, decoration, information density, color, multi-screen adaptation, and product identity. Fix any issues found and re-capture screenshots to verify. Do not report done based on code checks alone.
