// src/components/patterns/culinary-artwork.tsx
// Bespoke token-driven SVG culinary artwork illustrations replacing generic empty media boxes.
import { cn } from "@/lib/utils/cn";

export type CulinaryArtworkVariant =
  "hero-platter" | "kitchen-banner" | "dish-veg" | "dish-egg" | "dish-non-veg";

export interface CulinaryArtworkProps extends Omit<React.ComponentProps<"svg">, "children"> {
  /** Visual composition tailored to landing showcase, kitchen card banner, or dish dietary type. */
  readonly variant: CulinaryArtworkVariant;
  /** Accessible description when rendered standalone outside an aria-hidden wrapper. */
  readonly label?: string | undefined;
}

const ACCENT_TONE_CLASS: Record<CulinaryArtworkVariant, string> = {
  "hero-platter": "text-primary",
  "kitchen-banner": "text-primary",
  "dish-veg": "text-success",
  "dish-egg": "text-warning",
  "dish-non-veg": "text-error",
};

interface ArtworkSpec {
  readonly steamPath: string;
  readonly fills: readonly { readonly d: string; readonly opacity: number }[];
  readonly strokes: readonly {
    readonly d: string;
    readonly opacity: number;
    readonly width?: number;
  }[];
}

const ARTWORK_SPECS: Record<CulinaryArtworkVariant, ArtworkSpec> = {
  "hero-platter": {
    steamPath: "M94 34c-4-7 4-12 0-19M120 28c-4-7 4-12 0-19M146 34c-4-7 4-12 0-19",
    fills: [
      { d: "M54 92a66 38 0 1 0 132 0a66 38 0 1 0-132 0Z", opacity: 0.1 },
      { d: "M80 86a14 14 0 1 0 28 0a14 14 0 1 0-28 0Z", opacity: 0.24 },
      { d: "M132 86a14 14 0 1 0 28 0a14 14 0 1 0-28 0Z", opacity: 0.18 },
      { d: "M104 104a16 16 0 1 0 32 0a16 16 0 1 0-32 0Z", opacity: 0.3 },
      { d: "M112 68a8 6 0 1 0 16 0a8 6 0 1 0-16 0Z", opacity: 0.2 },
      { d: "M120 96c5-5 12-5 14 0-5 5-10 5-14 0Z", opacity: 0.7 },
    ],
    strokes: [
      { d: "M64 92a56 32 0 1 0 112 0a56 32 0 1 0-112 0Z", opacity: 0.5, width: 2 },
      { d: "M84 86a10 10 0 1 0 20 0a10 10 0 1 0-20 0Z", opacity: 0.45, width: 1.25 },
      { d: "M136 86a10 10 0 1 0 20 0a10 10 0 1 0-20 0Z", opacity: 0.45, width: 1.25 },
    ],
  },
  "kitchen-banner": {
    steamPath: "M96 40c-3-6 3-10 0-16M120 34c-3-6 3-10 0-16M144 40c-3-6 3-10 0-16",
    fills: [
      {
        d: "M90 54h60a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H90a6 6 0 0 1-6-6v-6a6 6 0 0 1 6-6Z",
        opacity: 0.2,
      },
      {
        d: "M90 76h60a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H90a6 6 0 0 1-6-6v-8a6 6 0 0 1 6-6Z",
        opacity: 0.28,
      },
      {
        d: "M91 100h58a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7H91a7 7 0 0 1-7-7v-8a7 7 0 0 1 7-7Z",
        opacity: 0.16,
      },
      { d: "M58 106a14 14 0 1 0 28 0a14 14 0 1 0-28 0Z", opacity: 0.14 },
      { d: "M154 106a14 14 0 1 0 28 0a14 14 0 1 0-28 0Z", opacity: 0.14 },
    ],
    strokes: [
      {
        d: "M90 54h60a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H90a6 6 0 0 1-6-6v-6a6 6 0 0 1 6-6Z",
        opacity: 0.5,
      },
      {
        d: "M90 76h60a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H90a6 6 0 0 1-6-6v-8a6 6 0 0 1 6-6Z",
        opacity: 0.55,
      },
      {
        d: "M91 100h58a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7H91a7 7 0 0 1-7-7v-8a7 7 0 0 1 7-7Z",
        opacity: 0.48,
      },
      { d: "M78 54v60c0 6 4 10 10 10h64c6 0 10-4 10-10V54", opacity: 0.36 },
      { d: "M104 48a16 12 0 0 1 32 0", opacity: 0.6, width: 2 },
    ],
  },
  "dish-veg": {
    steamPath: "M104 42c-3-6 3-10 0-15M120 36c-3-6 3-10 0-15M136 42c-3-6 3-10 0-15",
    fills: [
      { d: "M68 78h104c0 28-23 48-52 48s-52-20-52-48Z", opacity: 0.2 },
      { d: "M101 64a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z", opacity: 0.45 },
      { d: "M130 63a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z", opacity: 0.55 },
      { d: "M116 69c3-4 8-4 10 0c-3 4-7 4-10 0Z", opacity: 0.65 },
    ],
    strokes: [
      { d: "M68 78h104c0 28-23 48-52 48s-52-20-52-48Z", opacity: 0.6, width: 2 },
      { d: "M96 76c6-12 20-16 28-8 8-8 22-4 28 8", opacity: 0.65, width: 2 },
      { d: "M82 128h76", opacity: 0.4, width: 2 },
    ],
  },
  "dish-egg": {
    steamPath: "M110 38c-3-5 3-10 0-14M132 38c-3-5 3-10 0-14",
    fills: [
      { d: "M72 80h96c0 26-22 46-48 46s-48-20-48-46Z", opacity: 0.18 },
      { d: "M90 72a14 10 0 1 0 28 0a14 10 0 1 0-28 0Z", opacity: 0.2 },
      { d: "M99 72a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z", opacity: 0.75 },
      { d: "M125 74a13 9 0 1 0 26 0a13 9 0 1 0-26 0Z", opacity: 0.16 },
      { d: "M133.5 74a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0Z", opacity: 0.7 },
    ],
    strokes: [
      { d: "M72 80h96c0 26-22 46-48 46s-48-20-48-46Z", opacity: 0.58, width: 2 },
      { d: "M90 72a14 10 0 1 0 28 0a14 10 0 1 0-28 0Z", opacity: 0.62 },
      { d: "M125 74a13 9 0 1 0 26 0a13 9 0 1 0-26 0Z", opacity: 0.52 },
    ],
  },
  "dish-non-veg": {
    steamPath: "M104 38c-3-6 3-10 0-15M120 34c-3-6 3-10 0-15M136 38c-3-6 3-10 0-15",
    fills: [
      {
        d: "M84 68c-10 8-14 22-8 36 8 16 24 22 44 22s36-6 44-22c6-14 2-28-8-36H84Z",
        opacity: 0.2,
      },
      { d: "M83 60h74a5 5 0 0 1 0 10H83a5 5 0 0 1 0-10Z", opacity: 0.3 },
    ],
    strokes: [
      {
        d: "M84 68c-10 8-14 22-8 36 8 16 24 22 44 22s36-6 44-22c6-14 2-28-8-36H84Z",
        opacity: 0.6,
        width: 2,
      },
      { d: "M83 60h74a5 5 0 0 1 0 10H83a5 5 0 0 1 0-10Z", opacity: 0.58 },
      { d: "M112 56a8 5 0 0 1 16 0", opacity: 0.6, width: 2 },
    ],
  },
};

/**
 * Server-compatible vector culinary artwork using `currentColor` and semantic tokens so
 * landing showcases, kitchen cards, and photo-free dish cards feel warm and crafted.
 */
export function CulinaryArtwork({ variant, label, className, ...props }: CulinaryArtworkProps) {
  const isDecorative = !label;
  const spec = ARTWORK_SPECS[variant];

  return (
    <svg
      viewBox="0 0 240 160"
      fill="none"
      role={isDecorative ? undefined : "img"}
      aria-label={label}
      aria-hidden={isDecorative ? true : undefined}
      className={cn("h-full w-full select-none", ACCENT_TONE_CLASS[variant], className)}
      {...props}
    >
      <circle
        cx="120"
        cy="88"
        r="64"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />
      <circle
        cx="120"
        cy="88"
        r="52"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeDasharray="4 4"
        strokeWidth="1.25"
      />
      <path
        d={spec.steamPath}
        stroke="currentColor"
        strokeOpacity="0.44"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {spec.fills.map((item, idx) => (
        <path key={`f-${String(idx)}`} d={item.d} fill="currentColor" fillOpacity={item.opacity} />
      ))}
      {spec.strokes.map((item, idx) => (
        <path
          key={`s-${String(idx)}`}
          d={item.d}
          stroke="currentColor"
          strokeOpacity={item.opacity}
          strokeWidth={item.width ?? 1.5}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
