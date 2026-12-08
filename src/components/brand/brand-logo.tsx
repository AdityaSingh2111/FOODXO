// src/components/brand/brand-logo.tsx
// Shared platform brand mark and vector logo driven strictly by brandConfig and semantic tokens.
import Image from "next/image";

import { BrandLogoSvg } from "@/components/brand/brand-logo-svg";
import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export type BrandLogoVariant = "full" | "wordmark" | "icon";
export type BrandLogoSize = "sm" | "md" | "lg";
export type BrandLogoTone = "auto" | "light" | "dark";

export interface BrandLogoProps {
  /** Controls whether icon badge, wordmark text, or full vector logo renders. */
  readonly variant?: BrandLogoVariant | undefined;
  /** Appends `brandConfig.tagline` beneath the logo/wordmark when `variant !== "icon"`. */
  readonly showTagline?: boolean | undefined;
  /** Responsive visual scale preset. */
  readonly size?: BrandLogoSize | undefined;
  /** Optional explicit surface polarity; `"auto"` adapts dynamically to light/dark themes. */
  readonly tone?: BrandLogoTone | undefined;
  /** Marks the logo image decorative when wrapped by an outer `aria-label` link. */
  readonly decorative?: boolean | undefined;
  /** Optional wrapper class overrides. */
  readonly className?: string | undefined;
}

const SIZE_STYLES: Record<
  BrandLogoSize,
  {
    readonly iconPx: number;
    readonly iconClass: string;
    readonly wordmarkClass: string;
    readonly taglineClass: string;
    readonly svgWidth: number;
    readonly svgHeight: number;
    readonly logoClass: string;
  }
> = {
  sm: {
    iconPx: 28,
    iconClass: "size-7",
    wordmarkClass: "text-base",
    taglineClass: "text-xs",
    svgWidth: 102,
    svgHeight: 36,
    logoClass: "h-8 w-auto sm:h-9",
  },
  md: {
    iconPx: 36,
    iconClass: "size-8 sm:size-9",
    wordmarkClass: "text-lg sm:text-xl",
    taglineClass: "text-xs",
    svgWidth: 135,
    svgHeight: 48,
    logoClass: "h-10 w-auto sm:h-11",
  },
  lg: {
    iconPx: 44,
    iconClass: "size-11",
    wordmarkClass: "text-xl sm:text-2xl",
    taglineClass: "text-sm",
    svgWidth: 168,
    svgHeight: 60,
    logoClass: "h-12 w-auto sm:h-14",
  },
};

function resolveFullLogoSrc(tone: BrandLogoTone): string {
  if (tone === "dark") return brandConfig.identity.logo.dark;
  if (tone === "light") return brandConfig.identity.logo.light;
  return brandConfig.identity.logo.primary;
}

/**
 * Renders the centralised platform brand mark via `brandConfig` consistently across
 * customer navigation, Chef/Admin portals, auth cards, system boundaries, and footers.
 */
export function BrandLogo({
  variant = "full",
  showTagline = false,
  size = "md",
  tone = "auto",
  decorative = false,
  className,
}: BrandLogoProps) {
  const styles = SIZE_STYLES[size];

  if (variant === "icon") {
    return (
      <span className={cn("inline-flex shrink-0 items-center", className)}>
        <Image
          unoptimized
          src={brandConfig.identity.logo.icon}
          alt={decorative ? "" : brandConfig.name}
          aria-hidden={decorative ? true : undefined}
          width={styles.iconPx}
          height={styles.iconPx}
          className={cn("shrink-0 rounded-[var(--radius-md)] shadow-xs", styles.iconClass)}
        />
      </span>
    );
  }

  if (variant === "full") {
    return (
      <span className={cn("inline-flex min-w-0 flex-col items-start", className)}>
        {tone === "auto" ? (
          <BrandLogoSvg
            width={styles.svgWidth}
            height={styles.svgHeight}
            decorative={decorative}
            className={cn("object-contain", styles.logoClass)}
          />
        ) : (
          <Image
            unoptimized
            src={resolveFullLogoSrc(tone)}
            alt={decorative ? "" : brandConfig.name}
            aria-hidden={decorative ? true : undefined}
            width={styles.svgWidth}
            height={styles.svgHeight}
            className={cn("shrink-0 object-contain", styles.logoClass)}
          />
        )}
        {showTagline ? (
          <span
            className={cn("text-text-secondary mt-1 truncate leading-tight", styles.taglineClass)}
          >
            {brandConfig.tagline}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <span className={cn("inline-flex min-w-0 flex-col", className)}>
      <span
        className={cn(
          "font-display text-text-primary truncate leading-none font-extrabold tracking-tight",
          styles.wordmarkClass
        )}
      >
        {brandConfig.name}
      </span>
      {showTagline ? (
        <span
          className={cn("text-text-secondary mt-0.5 truncate leading-tight", styles.taglineClass)}
        >
          {brandConfig.tagline}
        </span>
      ) : null}
    </span>
  );
}
