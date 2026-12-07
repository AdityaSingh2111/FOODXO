// src/components/patterns/food-image-with-fallback.tsx
// Leaf Client Component wrapping Next Image with automatic CulinaryArtwork fallback on load failure.
"use client";

import Image from "next/image";
import { useState } from "react";

import { CulinaryArtwork } from "@/components/patterns/culinary-artwork";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { cn } from "@/lib/utils/cn";

import type { CulinaryArtworkVariant } from "@/components/patterns/culinary-artwork";

export interface FoodImageWithFallbackProps {
  /** Primary image URL (R2 CDN, curated Unsplash, or local `/images/` path). */
  readonly src: string;
  /** Accessible alternative text; pass empty string for decorative thumbnails. */
  readonly alt: string;
  /** Responsive `sizes` attribute forwarded to `next/image`. */
  readonly sizes: string;
  /** Artwork variant rendered when the remote or local image fails to load. */
  readonly fallbackVariant: CulinaryArtworkVariant;
  /** Forwards high-priority preload hints for above-the-fold LCP hero/cover images. */
  readonly priority?: boolean | undefined;
  /** Optional `fetchPriority` attribute forwarded to `next/image`. */
  readonly fetchPriority?: "high" | "low" | "auto" | undefined;
  /** Optional `loading` strategy forwarded to `next/image`. */
  readonly loading?: "eager" | "lazy" | undefined;
  /** Optional `decoding` hint forwarded to `next/image`. */
  readonly decoding?: "sync" | "async" | "auto" | undefined;
  /** Optional class overrides applied to `<Image>`. */
  readonly className?: string | undefined;
  /** Optional class overrides applied to the fallback `<CulinaryArtwork>` container. */
  readonly fallbackClassName?: string | undefined;
}

/**
 * Renders a fill `<Image>` inside a `relative` container with AVIF/WebP optimization for
 * configured media hosts and switches cleanly to `<CulinaryArtwork>` if the image fails to load.
 */
export function FoodImageWithFallback({
  src,
  alt,
  sizes,
  fallbackVariant,
  priority = false,
  fetchPriority,
  loading,
  decoding,
  className,
  fallbackClassName,
}: FoodImageWithFallbackProps) {
  // Key error state to the failing URL so updating `src` retries automatically without an effect.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imageFailed = failedSrc === src;
  const resolvedLoading = loading ?? (priority ? "eager" : "lazy");
  const resolvedDecoding = decoding ?? (priority ? "sync" : "async");

  if (imageFailed) {
    return (
      <div
        aria-hidden="true"
        data-testid="food-image-fallback"
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center justify-center",
          fallbackClassName
        )}
      >
        <CulinaryArtwork variant={fallbackVariant} />
      </div>
    );
  }

  return (
    <Image
      unoptimized={!isOptimizableImageSrc(src)}
      fill
      priority={priority}
      {...(fetchPriority ? { fetchPriority } : {})}
      loading={resolvedLoading}
      decoding={resolvedDecoding}
      src={src}
      alt={alt}
      sizes={sizes}
      className={cn("object-cover", className)}
      onError={() => setFailedSrc(src)}
    />
  );
}
