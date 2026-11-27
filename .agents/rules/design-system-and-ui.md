---
trigger: glob
globs: "src/**/*.{tsx,css}"
---

# Design System and UI Rules

These rules apply to every React component file (`.tsx`) and stylesheet (`.css`) in `src/`. All AI agents working on UI files must comply fully.

## Three-Layer CSS Token Pipeline

Design tokens follow a strict three-layer hierarchy defined in `src/styles/tokens.css` (implemented in Prompt 02):

### Layer 1 — Primitive Tokens

Raw calibrated values on a scale. **Never referenced directly in components.**

```css
/* Example — not for direct use in components */
--primitive-orange-600: oklch(52.83% 0.168 33.57);
--primitive-space-4: 1rem;
```

### Layer 2 — Semantic Tokens

Intent-based aliases. These ARE what components reference.

```css
/* Light mode (:root) and pre-wired Dark mode ([data-theme="dark"]) */
:root {
  --color-primary: var(--primitive-orange-600);
  --color-surface: var(--primitive-neutral-50);
}
[data-theme="dark"] {
  --color-primary: var(--primitive-orange-400);
  --color-surface: var(--primitive-neutral-900);
}
```

### Layer 3 — Component Tokens

Scoped overrides for specific components:

```css
.btn {
  --btn-radius: var(--radius-md);
}
.sheet {
  --sheet-z: var(--z-modal);
}
```

**Light Mode:** Active and fully implemented in Prompt 02.
**Dark Mode:** Tokens pre-wired in Prompt 02; full Dark Mode activation deferred.

## Colour Palette & WCAG AA Compliance

> **IMPORTANT:** The previously proposed primary colour `#D1492B` does NOT meet WCAG AA requirements for normal text against white `#FFFFFF` (calculated WCAG 2.1 contrast ratio: **4.47:1**, below the **4.5:1** threshold). It must NOT be used for normal text.

**Adjusted accessible primary:** `#B8391E` (`oklch(52.83% 0.1680 33.57)`), achieving **5.77:1** against `#FFFFFF` and **5.52:1** against `#FAFAFA`. See `docs/architecture/DESIGN_SYSTEM.md` for the full programmatic contrast-verification table.

**WCAG AA thresholds:**

- Normal text (< 18px regular or < 14px bold): **4.5:1 minimum**
- Large text (≥ 18px regular or ≥ 14px bold): **3:1 minimum**
- Non-text UI components, focus indicators, active control borders: **3:1 minimum** (documented separately)

**Rule:** Never claim WCAG AA compliance for any colour combination that has not been programmatically verified. See `docs/architecture/DESIGN_SYSTEM.md` for the verification table.

## Typography

Two typefaces with distinct responsibilities:

| Typeface              | Usage                                                                    |
| --------------------- | ------------------------------------------------------------------------ |
| **Plus Jakarta Sans** | Display headings, section titles, UI numerals, ₹ prices (`tabular-nums`) |
| **Inter**             | Body copy, form labels, tables, operational UI                           |

Loading strategy: `next/font/google` with `display: 'swap'`.

**₹ prices and numerical data must always use `tabular-nums`** to prevent layout shift when values change.

## Scales

### Spacing Scale

Based on a 4px grid. Use CSS token aliases — never raw pixel values in components.

### Radius Scale

Consistent corner radii via tokens: `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-full`.

### Z-Index Scale

Defined z-index layers via tokens (e.g., `--z-base`, `--z-dropdown`, `--z-modal`, `--z-toast`). Never use arbitrary z-index numbers.

## Responsive Breakpoints (Mobile-First)

| Token | Width  | Description                    |
| ----- | ------ | ------------------------------ |
| Base  | 360px  | Minimum supported mobile width |
| `sm`  | 640px  | Large mobile / small tablet    |
| `md`  | 768px  | Tablet                         |
| `lg`  | 1024px | Small desktop                  |
| `xl`  | 1280px | Desktop                        |

Always design for 360px first, then enhance for larger viewports.

## Touch Target Requirements

| Context                                | Minimum Touch Target |
| -------------------------------------- | -------------------- |
| General interactive elements           | **44px × 44px**      |
| Chef operational actions (high-stakes) | **48px × 48px**      |

Use padding, not height alone, to achieve touch targets while maintaining visual design.

## Motion and Animation Principles

- Transitions must be purposeful — they communicate state changes, not decoration.
- Respect `prefers-reduced-motion` media query.
- **No Framer Motion** — not installed; keep bundle lean.
- No decorative blobs, neon gradients, or glassmorphism effects.
- No unnecessary page-level animations or scroll-triggered theatrics.

## Mandatory UI States

Every feature must handle all seven states:

| State                 | Description                                                    |
| --------------------- | -------------------------------------------------------------- |
| **Loading**           | Skeleton placeholders matching final layout (prevents CLS)     |
| **Empty**             | `EmptyState` component with clear recovery CTA                 |
| **Success**           | Positive confirmation (toast + state update)                   |
| **Error**             | `ErrorState` component with retry action; never silent failure |
| **Disabled**          | Visually clear, `aria-disabled`, tooltip explaining why        |
| **Offline**           | Graceful degradation; offline shell from service worker        |
| **Permission-Denied** | Clear messaging; redirect or restricted UI; never silent blank |

## Anti-AI-Slop Rules

- **No placeholder buttons** — if a button has no handler, do not ship it.
- **No fake/hardcoded data** passed off as real application state.
- **No inconsistent styling** — always use tokens, never raw hex or pixel values in components.
- **No unnecessary animations** added merely because they look impressive.
- **No copy-pasted component boilerplate** that serves no purpose in the current feature.
- **No `TODO: implement later`** comments in shipped UI — if it's not implemented, it doesn't ship.
