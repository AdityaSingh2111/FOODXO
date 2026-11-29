// src/components/brand/brand-logo.tsx
// Shared platform brand mark and wordmark driven strictly by brandConfig and semantic tokens.
import Image from "next/image";

import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/utils/cn";

export type BrandLogoVariant = "full" | "wordmark" | "icon";
export type BrandLogoSize = "sm" | "md" | "lg";
export type BrandLogoTone = "auto" | "light" | "dark";

export interface BrandLogoProps {
  /** Controls whether icon badge, wordmark text, or full horizontal lockup renders. */
  readonly variant?: BrandLogoVariant | undefined;
  /** Appends `brandConfig.tagline` beneath the wordmark when `variant !== "icon"`. */
  readonly showTagline?: boolean | undefined;
  /** Responsive visual scale preset. */
  readonly size?: BrandLogoSize | undefined;
  /** Optional explicit surface polarity; `"auto"` adapts dynamically to light/dark themes. */
  readonly tone?: BrandLogoTone | undefined;
  /** Marks the icon image decorative when wrapped by an outer `aria-label` link. */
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
    readonly gapClass: string;
    readonly svgWidth: number;
    readonly svgHeight: number;
  }
> = {
  sm: {
    iconPx: 28,
    iconClass: "size-7",
    wordmarkClass: "text-base",
    taglineClass: "text-xs",
    gapClass: "gap-2",
    svgWidth: 132,
    svgHeight: 28,
  },
  md: {
    iconPx: 36,
    iconClass: "size-8 sm:size-9",
    wordmarkClass: "text-lg sm:text-xl",
    taglineClass: "text-xs",
    gapClass: "gap-2.5",
    svgWidth: 165,
    svgHeight: 36,
  },
  lg: {
    iconPx: 44,
    iconClass: "size-11",
    wordmarkClass: "text-xl sm:text-2xl",
    taglineClass: "text-sm",
    gapClass: "gap-3",
    svgWidth: 200,
    svgHeight: 44,
  },
};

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

  if (variant === "full" && tone !== "auto" && !showTagline) {
    const assetPath =
      tone === "dark" ? brandConfig.identity.logo.dark : brandConfig.identity.logo.light;
    return (
      <span className={cn("inline-flex shrink-0 items-center", className)}>
        <Image
          unoptimized
          src={assetPath}
          alt={decorative ? "" : brandConfig.name}
          aria-hidden={decorative ? true : undefined}
          width={styles.svgWidth}
          height={styles.svgHeight}
          className="h-auto w-auto shrink-0"
        />
      </span>
    );
  }

  return (
    <span className={cn("inline-flex min-w-0 items-center", styles.gapClass, className)}>
      {variant === "full" ? (
        <Image
          unoptimized
          src={brandConfig.identity.logo.icon}
          alt=""
          aria-hidden="true"
          width={styles.iconPx}
          height={styles.iconPx}
          className={cn("shrink-0 rounded-[var(--radius-md)] shadow-xs", styles.iconClass)}
        />
      ) : null}

      <span className="flex min-w-0 flex-col">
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
    </span>
  );
}
