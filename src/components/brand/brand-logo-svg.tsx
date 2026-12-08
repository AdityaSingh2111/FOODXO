// src/components/brand/brand-logo-svg.tsx
// Theme-reactive inline vector logo bound to semantic CSS tokens using pure evenodd geometric cutouts.
import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export interface BrandLogoSvgProps {
  /** Intrinsic width in px. */
  readonly width: number;
  /** Intrinsic height in px. */
  readonly height: number;
  /** Marks the SVG decorative when wrapped by an outer `aria-label` link. */
  readonly decorative?: boolean | undefined;
  /** Optional class override on the `<svg>`. */
  readonly className?: string | undefined;
}

/**
 * Inline platform vector logo that follows the live DOM theme (`tokens.css` light/dark)
 * via CSS variables and pure `evenodd` vector cutouts (no `<mask>` dependencies).
 */
export function BrandLogoSvg({ width, height, decorative = false, className }: BrandLogoSvgProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 360 128"
      width={width}
      height={height}
      fill="none"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : brandConfig.name}
      aria-hidden={decorative ? true : undefined}
      className={cn("shrink-0", className)}
    >
      {/* Chef hat tilted over F (transparent interior so outline & creases stay crisp in all themes) */}
      <g transform="translate(42 36) rotate(-19)">
        <path
          fill="none"
          stroke="var(--color-text-primary, #1C1917)"
          strokeWidth="3"
          strokeLinejoin="round"
          d="M-16 3 C-25 1 -27 -11 -18 -15 C-15 -23 -3 -25 2 -20 C 9 -25 21 -21 21 -11 C28 -7 25 3 16 3 Z"
        />
        <path
          fill="none"
          stroke="var(--color-text-primary, #1C1917)"
          strokeWidth="3"
          strokeLinejoin="round"
          d="M-15 3 Q0 -1 15 3 L12 13 Q0 10 -12 13 Z"
        />
        <path
          stroke="var(--color-text-primary, #1C1917)"
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
          d="M-9 -12 C-8 -8 -7 -5 -6 -2 M8 -12 C7 -8 6 -5 5 -2"
        />
      </g>

      {/* F */}
      <path
        fill="var(--color-text-primary, #1C1917)"
        d="M36 51 C36 48.8 37.8 47 40 47 L72 47 C74.2 47 76 48.8 76 51 L76 56 C76 58.2 74.2 60 72 60 L51 60 L51 66 L67 66 C69.2 66 71 67.8 71 70 L71 75 C71 77.2 69.2 79 67 79 L51 79 L51 91 C51 93.2 49.2 95 47 95 L40 95 C37.8 95 36 93.2 36 91 Z"
      />

      {/* First O with pure evenodd spoon cutout */}
      <path
        fill="var(--color-text-primary, #1C1917)"
        fillRule="evenodd"
        d="M103 46.5 A25 24.5 0 1 0 103 95.5 A25 24.5 0 1 0 103 46.5 Z M109.83 55.65 C113.12 57.12 113.89 62.28 111.69 67.21 C109.86 71.32 106.51 73.44 104.02 73.86 L94.69 96.31 L89.75 94.11 L100.19 72.16 C98.84 70.02 98.17 66.11 100 62 C102.2 57.07 106.54 54.19 109.83 55.65 Z"
      />

      {/* Second O with pure evenodd 4-tine fork cutout */}
      <path
        fill="var(--color-text-primary, #1C1917)"
        fillRule="evenodd"
        d="M156 46.5 A25 24.5 0 1 0 156 95.5 A25 24.5 0 1 0 156 46.5 Z M148.5 54.2 C148.5 53.5 149 53 149.7 53 C150.4 53 150.9 53.5 150.9 54.2 L150.9 63.5 L152.7 63.5 L152.7 53.7 C152.7 53 153.2 52.5 153.9 52.5 C154.6 52.5 155.1 53 155.1 53.7 L155.1 63.5 L156.9 63.5 L156.9 53.7 C156.9 53 157.4 52.5 158.1 52.5 C158.8 52.5 159.3 53 159.3 53.7 L159.3 63.5 L161.1 63.5 L161.1 54.2 C161.1 53.5 161.6 53 162.3 53 C163 53 163.5 53.5 163.5 54.2 L163.5 64.5 C163.5 69.5 159.2 71.5 157.8 72.5 L158.1 97 L153.9 97 L154.2 72.5 C152.8 71.5 148.5 69.5 148.5 64.5 Z"
      />

      {/* D */}
      <path
        fill="var(--color-text-primary, #1C1917)"
        fillRule="evenodd"
        d="M186 51 C186 48.8 187.8 47 190 47 L206 47 C221.5 47 232 57.5 232 71 C232 84.5 221.5 95 206 95 L190 95 C187.8 95 186 93.2 186 91 Z M200 60 L200 82 L205.5 82 C213 82 218 77.2 218 71 C218 64.8 213 60 205.5 60 Z"
      />

      {/* XO + cloche + rays + smile (tracks semantic --color-primary terracotta) */}
      <path
        fill="var(--color-primary, #B8391E)"
        d="M232.5 49.5 C231.5 48 232.5 47 234.5 47 L245.5 47 C247 47 248.2 47.8 249 49 L257 61.5 L265 49 C265.8 47.8 267 47 268.5 47 L279.5 47 C281.5 47 282.5 48 281.5 49.5 L266 70.8 L282.2 92.5 C283.2 94 282.2 95 280.2 95 L269 95 C267.5 95 266.2 94.2 265.4 93 L257 80 L248.6 93 C247.8 94.2 246.5 95 245 95 L233.8 95 C231.8 95 230.8 94 231.8 92.5 L248 70.8 Z"
      />
      <path
        fill="var(--color-primary, #B8391E)"
        fillRule="evenodd"
        d="M310 46.5 C324.4 46.5 335.5 57.2 335.5 71 C335.5 84.8 324.4 95.5 310 95.5 C295.6 95.5 284.5 84.8 284.5 71 C284.5 57.2 295.6 46.5 310 46.5 Z M310 59.5 C303.4 59.5 298.5 64.5 298.5 71 C298.5 77.5 303.4 82.5 310 82.5 C316.6 82.5 321.5 77.5 321.5 71 C321.5 64.5 316.6 59.5 310 59.5 Z"
      />
      <circle fill="var(--color-primary, #B8391E)" cx="310" cy="17.5" r="3" />
      <path
        fill="var(--color-primary, #B8391E)"
        fillRule="evenodd"
        d="M287 40.5 C288 27 297.5 20.5 310 20.5 C322.5 20.5 332 27 333 40.5 Z M290.2 36.8 C291.5 29.2 296.8 24.5 304 23.3 C304.8 23.2 305.2 24.7 304.3 24.9 C298 26 293.5 30.2 292.4 37.1 C292.2 38 290 37.8 290.2 36.8 Z"
      />
      <path
        fill="var(--color-primary, #B8391E)"
        d="M278 43 Q310 38.5 342 43 Q344 45 339.5 46 Q310 42 280.5 46 Q276 45 278 43 Z"
      />
      <rect
        fill="var(--color-primary, #B8391E)"
        x="333"
        y="11.5"
        width="4.2"
        height="13.5"
        rx="2.1"
        transform="rotate(24 335.1 18.25)"
      />
      <rect
        fill="var(--color-primary, #B8391E)"
        x="342"
        y="19.5"
        width="4.2"
        height="13.5"
        rx="2.1"
        transform="rotate(56 344.1 26.25)"
      />
      <path
        fill="var(--color-primary, #B8391E)"
        d="M104 99.5 C144 114.5 206 114.5 245 97.5 C247.5 96.5 248.5 98.5 246 100.5 C206 121.5 142 120.5 102.5 102 C100.5 101 101.5 98.5 104 99.5 Z"
      />
    </svg>
  );
}
