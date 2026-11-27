# DESIGN_SYSTEM.md — Homemade Food Marketplace Design System

> **Status:** Authoritative — Prompt 01 Foundation (Documentation Only)
> **Token implementation:** `src/styles/tokens.css` is intentionally deferred to **Prompt 02**.
> **Last updated:** 2026-11-27
> **Contrast verification date:** 2026-11-27 (programmatically verified via Node.js WCAG 2.1 relative-luminance script)
> **Architecture owner:** Engineering Lead

---

## 1. Three-Layer CSS Token Architecture

All styling values are centralised into a three-layer CSS custom-property pipeline in `src/styles/tokens.css` (implemented in Prompt 02).

### Layer 1 — Primitive Tokens

Raw calibrated scale values using perceptually uniform `oklch()`. **Components MUST NEVER reference primitive tokens directly.**

```css
/* Naming: --primitive-{category}-{scale} (implemented in Prompt 02) */
:root {
  /* Brand orange/terracotta primitives */
  --primitive-orange-50: oklch(97.14% 0.0111 31.07); /* #FDF3F1 */
  --primitive-orange-100: oklch(93.45% 0.0288 33.68); /* #FCE3DD */
  --primitive-orange-200: oklch(86.62% 0.0621 33.24); /* #F9C5B9 */
  --primitive-orange-300: oklch(78.11% 0.1097 35.53); /* #F59E87 */
  --primitive-orange-400: oklch(71.06% 0.1506 35.02); /* #F07B5E — Dark mode accessible primary */
  /* #D1492B (4.47:1 on white) rejected for normal text; adjusted to #B8391E (5.77:1 on white) */
  --primitive-orange-600: oklch(52.83% 0.168 33.57); /* #B8391E — Light mode accessible primary */
  --primitive-orange-700: oklch(46% 0.1476 33.55); /* #992D16 */
  --primitive-orange-800: oklch(39.83% 0.1264 33.6); /* #7D2411 */
  --primitive-orange-900: oklch(32.86% 0.1005 33.52); /* #5E1B0D */
  --primitive-orange-950: oklch(24.39% 0.0703 33.84); /* #3B1007 */

  /* Neutral primitives */
  --primitive-neutral-0: oklch(100% 0 0); /* #FFFFFF */
  --primitive-neutral-50: oklch(98.51% 0 0); /* #FAFAFA */
  --primitive-neutral-100: oklch(96.74% 0.0013 286.38); /* #F4F4F5 */
  --primitive-neutral-200: oklch(91.97% 0.004 286.32); /* #E4E4E7 */
  --primitive-neutral-300: oklch(87.11% 0.0055 286.29); /* #D4D4D8 */
  --primitive-neutral-400: oklch(71.18% 0.0129 286.07); /* #A1A1AA */
  --primitive-neutral-450: oklch(63.97% 0.0133 286.02); /* #8B8B94 — 3:1+ UI control borders */
  --primitive-neutral-500: oklch(54.13% 0.0139 285.93); /* #6E6E77 */
  --primitive-neutral-600: oklch(44.19% 0.0146 285.79); /* #52525B */
  --primitive-neutral-700: oklch(37.03% 0.0119 285.81); /* #3F3F46 */
  --primitive-neutral-800: oklch(27.39% 0.0055 286.03); /* #27272A */
  --primitive-neutral-900: oklch(21.03% 0.0059 285.89); /* #18181B */
  --primitive-neutral-950: oklch(14.08% 0.0044 285.82); /* #09090B */

  /* Semantic status primitives */
  --primitive-green-50: oklch(98.19% 0.0181 155.83); /* #F0FDF4 */
  --primitive-green-400: oklch(80.03% 0.1821 151.71); /* #4ADE80 */
  --primitive-green-600: oklch(49.22% 0.1095 156.98); /* #157347 */
  --primitive-amber-50: oklch(98.69% 0.0214 95.28); /* #FFFBEB */
  --primitive-amber-400: oklch(83.69% 0.1644 84.43); /* #FBBF24 */
  --primitive-amber-700: oklch(53.1% 0.119 65.12); /* #9A5B00 */
  --primitive-red-50: oklch(97.05% 0.0129 17.38); /* #FEF2F2 */
  --primitive-red-400: oklch(71.06% 0.1661 22.22); /* #F87171 */
  --primitive-red-600: oklch(53.19% 0.1948 24.73); /* #C4232C */

  /* Spacing — 4px base grid */
  --primitive-space-0: 0;
  --primitive-space-1: 0.25rem; /* 4px */
  --primitive-space-2: 0.5rem; /* 8px */
  --primitive-space-3: 0.75rem; /* 12px */
  --primitive-space-4: 1rem; /* 16px */
  --primitive-space-5: 1.25rem; /* 20px */
  --primitive-space-6: 1.5rem; /* 24px */
  --primitive-space-8: 2rem; /* 32px */
  --primitive-space-10: 2.5rem; /* 40px */
  --primitive-space-12: 3rem; /* 48px */
  --primitive-space-16: 4rem; /* 64px */

  /* Radius */
  --primitive-radius-none: 0;
  --primitive-radius-sm: 0.25rem; /* 4px */
  --primitive-radius-md: 0.375rem; /* 6px */
  --primitive-radius-lg: 0.5rem; /* 8px */
  --primitive-radius-xl: 0.75rem; /* 12px */
  --primitive-radius-2xl: 1rem; /* 16px */
  --primitive-radius-full: 9999px;
}
```

### Layer 2 — Semantic Tokens

Intent-based aliases consumed by components. **Light Mode (`:root`) is active in Stage 1; Dark Mode (`[data-theme="dark"]`) tokens are pre-wired in Prompt 02 with full UI activation deferred.**

```css
:root {
  --color-primary: var(--primitive-orange-600);
  --color-primary-hover: var(--primitive-orange-700);
  --color-primary-active: var(--primitive-orange-800);
  --color-primary-subtle: var(--primitive-orange-50);
  --color-primary-fg: var(--primitive-neutral-0);

  --color-bg: var(--primitive-neutral-0);
  --color-surface: var(--primitive-neutral-50);
  --color-surface-raised: var(--primitive-neutral-0);
  --color-surface-overlay: var(--primitive-neutral-0);

  --color-text-primary: var(--primitive-neutral-900);
  --color-text-secondary: var(--primitive-neutral-600);
  --color-text-tertiary: var(--primitive-neutral-500);
  --color-text-disabled: var(--primitive-neutral-400);
  --color-text-link: var(--primitive-orange-600);

  --color-border-subtle: var(--primitive-neutral-200);
  --color-border-control: var(--primitive-neutral-450); /* Interactive inputs/controls: >= 3:1 */
  --color-border-focus: var(--primitive-orange-600);

  --color-success: var(--primitive-green-600);
  --color-success-bg: var(--primitive-green-50);
  --color-warning: var(--primitive-amber-700);
  --color-warning-bg: var(--primitive-amber-50);
  --color-error: var(--primitive-red-600);
  --color-error-bg: var(--primitive-red-50);

  --z-base: 0;
  --z-raised: 1;
  --z-dropdown: 100;
  --z-sticky: 200;
  --z-overlay: 300;
  --z-modal: 400;
  --z-toast: 500;
  --z-tooltip: 600;
}

/* Pre-wired Dark Mode (activation deferred) */
[data-theme="dark"] {
  --color-primary: var(--primitive-orange-400);
  --color-primary-hover: var(--primitive-orange-300);
  --color-primary-fg: var(--primitive-neutral-950);

  --color-bg: var(--primitive-neutral-950);
  --color-surface: var(--primitive-neutral-900);
  --color-surface-raised: var(--primitive-neutral-900);

  --color-text-primary: var(--primitive-neutral-50);
  --color-text-secondary: var(--primitive-neutral-300);
  --color-text-tertiary: var(--primitive-neutral-400);

  --color-border-subtle: var(--primitive-neutral-800);
  --color-border-control: var(--primitive-neutral-450);
  --color-border-focus: var(--primitive-orange-400);

  --color-success: var(--primitive-green-400);
  --color-warning: var(--primitive-amber-400);
  --color-error: var(--primitive-red-400);
}
```

### Layer 3 — Component Tokens

Scoped per-component tokens mapped strictly to Layer-2 semantic tokens:

- `--btn-radius`, `--btn-height-base` (`44px`), `--btn-height-chef` (`48px`)
- `--sheet-z` (`var(--z-modal)`), `--sheet-radius-top`, `--sheet-bg`
- `--card-border`, `--card-radius`, `--card-padding`

---

## 2. Accessible Colour Palette & Programmatic Contrast Verification

> **Rejected Primary Colour:** The previously proposed primary `#D1492B` yields **4.47:1** against `#FFFFFF` (calculated via WCAG 2.1 relative luminance), failing the **4.5:1** WCAG AA normal-text requirement. It MUST NOT be used.
>
> **Selected Accessible Primary:** `#B8391E` (`oklch(52.83% 0.1680 33.57)`), which delivers **5.77:1** against `#FFFFFF`, **5.52:1** against `#FAFAFA`, and **5.29:1** against `#FDF3F1`.

All contrast ratios below were **programmatically calculated on 2026-11-27** using exact WCAG 2.1 sRGB linearisation and relative luminance `(L1 + 0.05) / (L2 + 0.05)`.

### A. Text / Background Combinations — Light Mode (Active)

| Combination                        | Foreground colour                    | Background colour                    | Calculated contrast ratio | Applicable WCAG AA threshold | Pass/fail result |
| ---------------------------------- | ------------------------------------ | ------------------------------------ | ------------------------- | ---------------------------- | ---------------- |
| **Rejected baseline (do not use)** | `#D1492B`                            | `#FFFFFF` (`--color-bg`)             | **4.47:1**                | `4.5:1` (normal text)        | **FAIL**         |
| Primary link / label on page bg    | `#B8391E` (`--color-primary`)        | `#FFFFFF` (`--color-bg`)             | **5.77:1**                | `4.5:1` (normal text)        | **PASS**         |
| Primary link / label on surface    | `#B8391E` (`--color-primary`)        | `#FAFAFA` (`--color-surface`)        | **5.52:1**                | `4.5:1` (normal text)        | **PASS**         |
| Primary label on subtle tint       | `#B8391E` (`--color-primary`)        | `#FDF3F1` (`--color-primary-subtle`) | **5.29:1**                | `4.5:1` (normal text)        | **PASS**         |
| Primary hover text on page bg      | `#992D16` (`--color-primary-hover`)  | `#FFFFFF` (`--color-bg`)             | **7.66:1**                | `4.5:1` (normal text)        | **PASS**         |
| Primary hover text on surface      | `#992D16` (`--color-primary-hover`)  | `#FAFAFA` (`--color-surface`)        | **7.34:1**                | `4.5:1` (normal text)        | **PASS**         |
| Button label on primary fill       | `#FFFFFF` (`--color-primary-fg`)     | `#B8391E` (`--color-primary`)        | **5.77:1**                | `4.5:1` (normal text)        | **PASS**         |
| Button label on primary hover fill | `#FFFFFF` (`--color-primary-fg`)     | `#992D16` (`--color-primary-hover`)  | **7.66:1**                | `4.5:1` (normal text)        | **PASS**         |
| Body text on page bg               | `#18181B` (`--color-text-primary`)   | `#FFFFFF` (`--color-bg`)             | **17.72:1**               | `4.5:1` (normal text)        | **PASS**         |
| Body text on surface               | `#18181B` (`--color-text-primary`)   | `#FAFAFA` (`--color-surface`)        | **16.97:1**               | `4.5:1` (normal text)        | **PASS**         |
| Secondary text on page bg          | `#52525B` (`--color-text-secondary`) | `#FFFFFF` (`--color-bg`)             | **7.73:1**                | `4.5:1` (normal text)        | **PASS**         |
| Secondary text on surface          | `#52525B` (`--color-text-secondary`) | `#FAFAFA` (`--color-surface`)        | **7.41:1**                | `4.5:1` (normal text)        | **PASS**         |
| Tertiary text on page bg           | `#6E6E77` (`--color-text-tertiary`)  | `#FFFFFF` (`--color-bg`)             | **5.05:1**                | `4.5:1` (normal text)        | **PASS**         |
| Tertiary text on surface           | `#6E6E77` (`--color-text-tertiary`)  | `#FAFAFA` (`--color-surface`)        | **4.84:1**                | `4.5:1` (normal text)        | **PASS**         |
| Success text on page bg            | `#157347` (`--color-success`)        | `#FFFFFF` (`--color-bg`)             | **5.87:1**                | `4.5:1` (normal text)        | **PASS**         |
| Success text on success tint       | `#157347` (`--color-success`)        | `#F0FDF4` (`--color-success-bg`)     | **5.61:1**                | `4.5:1` (normal text)        | **PASS**         |
| Warning text on page bg            | `#9A5B00` (`--color-warning`)        | `#FFFFFF` (`--color-bg`)             | **5.43:1**                | `4.5:1` (normal text)        | **PASS**         |
| Warning text on warning tint       | `#9A5B00` (`--color-warning`)        | `#FFFBEB` (`--color-warning-bg`)     | **5.23:1**                | `4.5:1` (normal text)        | **PASS**         |
| Error text on page bg              | `#C4232C` (`--color-error`)          | `#FFFFFF` (`--color-bg`)             | **5.79:1**                | `4.5:1` (normal text)        | **PASS**         |
| Error text on error tint           | `#C4232C` (`--color-error`)          | `#FEF2F2` (`--color-error-bg`)       | **5.30:1**                | `4.5:1` (normal text)        | **PASS**         |

_Note: All Light Mode normal-text combinations above also exceed the `3:1` WCAG AA threshold for large text (≥ 18px regular or ≥ 14px bold). Disabled text (`#A1A1AA` on `#FFFFFF` = `2.56:1`) is explicitly exempt under WCAG 2.1 SC 1.4.3._

### B. Text / Background Combinations — Dark Mode (Pre-Wired, Activation Deferred)

| Combination                         | Foreground colour                    | Background colour             | Calculated contrast ratio | Applicable WCAG AA threshold | Pass/fail result |
| ----------------------------------- | ------------------------------------ | ----------------------------- | ------------------------- | ---------------------------- | ---------------- |
| Dark primary on dark bg             | `#F07B5E` (`--color-primary`)        | `#09090B` (`--color-bg`)      | **7.29:1**                | `4.5:1` (normal text)        | **PASS**         |
| Dark primary on dark surface        | `#F07B5E` (`--color-primary`)        | `#18181B` (`--color-surface`) | **6.50:1**                | `4.5:1` (normal text)        | **PASS**         |
| Dark text on dark primary fill      | `#09090B` (`--color-primary-fg`)     | `#F07B5E` (`--color-primary`) | **7.29:1**                | `4.5:1` (normal text)        | **PASS**         |
| Dark body text on dark bg           | `#FAFAFA` (`--color-text-primary`)   | `#09090B` (`--color-bg`)      | **19.06:1**               | `4.5:1` (normal text)        | **PASS**         |
| Dark body text on dark surface      | `#FAFAFA` (`--color-text-primary`)   | `#18181B` (`--color-surface`) | **16.97:1**               | `4.5:1` (normal text)        | **PASS**         |
| Dark secondary text on dark bg      | `#D4D4D8` (`--color-text-secondary`) | `#09090B` (`--color-bg`)      | **13.46:1**               | `4.5:1` (normal text)        | **PASS**         |
| Dark secondary text on dark surface | `#D4D4D8` (`--color-text-secondary`) | `#18181B` (`--color-surface`) | **11.99:1**               | `4.5:1` (normal text)        | **PASS**         |
| Dark tertiary text on dark surface  | `#A1A1AA` (`--color-text-tertiary`)  | `#18181B` (`--color-surface`) | **6.91:1**                | `4.5:1` (normal text)        | **PASS**         |
| Dark success on dark bg             | `#4ADE80` (`--color-success`)        | `#09090B` (`--color-bg`)      | **11.42:1**               | `4.5:1` (normal text)        | **PASS**         |
| Dark warning on dark bg             | `#FBBF24` (`--color-warning`)        | `#09090B` (`--color-bg`)      | **11.92:1**               | `4.5:1` (normal text)        | **PASS**         |
| Dark error on dark bg               | `#F87171` (`--color-error`)          | `#09090B` (`--color-bg`)      | **7.19:1**                | `4.5:1` (normal text)        | **PASS**         |

### C. Non-Text Contrast (WCAG 2.1 SC 1.4.11 — Minimum 3:1)

Applies to interactive UI component boundaries (input borders, checkboxes, switches), focus indicators, and state icons. Purely decorative card dividers (`--color-border-subtle`: `#E4E4E7`) are exempt from SC 1.4.11, whereas interactive controls MUST use `--color-border-control` (`#8B8B94`).

| Element                                     | Foreground colour                    | Background colour             | Calculated contrast ratio | WCAG AA SC 1.4.11 threshold | Pass/fail result |
| ------------------------------------------- | ------------------------------------ | ----------------------------- | ------------------------- | --------------------------- | ---------------- |
| Interactive input/control border on bg      | `#8B8B94` (`--color-border-control`) | `#FFFFFF` (`--color-bg`)      | **3.38:1**                | `3:1` (non-text UI)         | **PASS**         |
| Interactive input/control border on surface | `#8B8B94` (`--color-border-control`) | `#FAFAFA` (`--color-surface`) | **3.24:1**                | `3:1` (non-text UI)         | **PASS**         |
| Light focus ring on bg                      | `#B8391E` (`--color-border-focus`)   | `#FFFFFF` (`--color-bg`)      | **5.77:1**                | `3:1` (non-text UI)         | **PASS**         |
| Dark focus ring on dark bg                  | `#F07B5E` (`--color-border-focus`)   | `#09090B` (`--color-bg`)      | **7.29:1**                | `3:1` (non-text UI)         | **PASS**         |
| Success icon/border on bg                   | `#157347` (`--color-success`)        | `#FFFFFF` (`--color-bg`)      | **5.87:1**                | `3:1` (non-text UI)         | **PASS**         |
| Warning icon/border on bg                   | `#9A5B00` (`--color-warning`)        | `#FFFFFF` (`--color-bg`)      | **5.43:1**                | `3:1` (non-text UI)         | **PASS**         |
| Error icon/border on bg                     | `#C4232C` (`--color-error`)          | `#FFFFFF` (`--color-bg`)      | **5.79:1**                | `3:1` (non-text UI)         | **PASS**         |

---

## 3. Typography & Numeral Standards

| Typeface                | Loading Strategy                                         | Strict Role Separation                                                    |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------- |
| **`Plus Jakarta Sans`** | `next/font/google` (`display: 'swap'`, `--font-display`) | Display headings, section titles, UI numerals, and all ₹ monetary amounts |
| **`Inter`**             | `next/font/google` (`display: 'swap'`, `--font-body`)    | Body copy, form labels, tables, badges, and operational UI                |

- **Monetary formatting:** Every ₹ amount MUST use `Plus Jakarta Sans` with `font-variant-numeric: tabular-nums`, converted from integer paise at presentation time. Never store floats.

---

## 4. Scales, Layout, Touch Targets & Motion

- **Spacing scale:** 4px base grid (`4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `40px`, `48px`, `64px`).
- **Radius scale:** `--primitive-radius-sm` (`4px`), `md` (`6px`), `lg` (`8px`), `xl` (`12px`), `2xl` (`16px`), `full` (`9999px`).
- **Z-index scale:** `--z-base` (`0`), `--z-raised` (`1`), `--z-dropdown` (`100`), `--z-sticky` (`200`), `--z-overlay` (`300`), `--z-modal` (`400`), `--z-toast` (`500`), `--z-tooltip` (`600`).
- **Mobile-first breakpoints:** `360px` (base), `sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`. Zero horizontal overflow at `360px`.
- **Touch targets:** Minimum **44px × 44px** for all general interactive elements; minimum **48px × 48px** for Chef operational action targets.
- **Motion:** Purposeful micro-transitions (100–250ms) respecting `prefers-reduced-motion: reduce`. **No Framer Motion, no neon gradients, no glassmorphism, no decorative blobs, no gratuitous scroll animations.**

---

## 5. Seven Mandatory UI States

Every product feature MUST support all seven UI states:

1. **Loading** (`Skeleton` matched to final geometry — zero CLS)
2. **Empty** (`EmptyState` with actionable CTA)
3. **Success** (`Toast` feedback + immediate state update)
4. **Error** (`ErrorState` with retry recovery — never silent failure)
5. **Disabled** (`aria-disabled`, clear visual treatment, contextual explanation)
6. **Offline** (service-worker offline shell; never serves stale transactional cache)
7. **Permission-Denied** (explicit access-denied UI or redirect — never blank screens)

---

## 6. Planned Component Inventory (Documentation-Only — Deferred to Prompt 02+)

### 19 Core Shared Components

1. `Button` — Primary/secondary/outline/ghost/destructive actions with `cva` variants and `44px`/`48px` touch sizes.
2. `Input` — Accessible single-line text/number/phone input with error and helper states.
3. `Textarea` — Multi-line input for dish descriptions, kitchen bios, and audit/rejection notes.
4. `Select` — Accessible Radix dropdown select for localities, categories, and filters.
5. `Checkbox` — Binary selection control for dietary filters and confirmations.
6. `Switch` — Immediate toggle control (e.g., Chef emergency kill switch, locality active toggle).
7. `Card` — Consistent surface container with subtle 1px border for meals, kitchens, and order tickets.
8. `Badge` — Compact label pill for categories, dietary markers, and metadata.
9. `StatusIndicator` — Unified status pill mapped directly to domain state machines across all roles.
10. `Dialog` — Desktop-centred accessible modal via Radix Dialog.
11. `BottomSheet` — Mobile-first swipeable bottom sheet via Vaul.
12. `ResponsiveModal` — Adaptive wrapper rendering `BottomSheet` below `640px` and `Dialog` at `640px+`.
13. `ConfirmDialog` — Standardised destructive confirmation modal (cancel, reject, suspend, rollback).
14. `Tabs` — Accessible Radix tab navigation (e.g., Chef Dish Library vs. Daily Menu).
15. `NavigationShell` — Shared role-aware mobile bottom bar and desktop sidebar shell.
16. `Skeleton` — Layout-matched loading placeholder to prevent CLS.
17. `EmptyState` — Standardised zero-data panel with clear recovery CTA.
18. `ErrorState` — Standardised recoverable error panel with retry action.
19. `Toast` — Non-blocking feedback notifications via Sonner.

### 11 Just-In-Time (JIT) Shared Components

1. `RadioGroup` — Single-choice options (e.g., saved addresses, rejection reasons).
2. `DropdownMenu` — Contextual row/card action menu.
3. `Drawer` — Side panel for secondary desktop detail views.
4. `Tooltip` — Short desktop hover/focus hints for icon buttons and disabled states.
5. `Breadcrumbs` — Hierarchical navigation trail for desktop Admin/Chef views.
6. `DataTable` — Sortable operational table with mobile card-stack fallback for Admin ops/payouts.
7. `Pagination` — Consistent page/cursor controls for order history and audit logs.
8. `SearchBar` — Debounced search input with clear button for catalog and admin queues.
9. `FilterPanel` — Collapsible filter bar/sheet for dietary, status, and date filters.
10. `ImageUploader` — Client-side preview and bandwidth compression/EXIF-strip UX paired with mandatory server-side validation and metadata stripping.
11. `DateTimePicker` — IST (`Asia/Kolkata`) locked date and cut-off time selector.

---

## 7. Anti-AI-Slop Rules

- Zero placeholder buttons, dead links, or `onClick={() => {}}` handlers.
- Zero hardcoded fake/dummy product or financial data.
- Zero raw hex colours or arbitrary pixel spacing outside tokens.
- Zero `TODO` stubs in shipped components.
