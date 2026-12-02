// src/lib/seo/metadata.ts
// Central Next.js Metadata builder enforcing central brand identity, canonical URLs,
// OpenGraph/Twitter tags, and private-route noIndex controls.
import { brandConfig } from "@/config/brand";
import { sanitizePublicHttpsImageUrl } from "@/lib/config/site-url";

import type { Metadata } from "next";

export interface PageMetadataInput {
  /** Page-specific title; formatted cleanly using `brandConfig.seo.titleTemplate`. */
  readonly title: string;
  /** Concise meta description for search engines and social shares. */
  readonly description: string;
  /** Pathname relative to site origin (e.g., `/kitchens/annapurna`). */
  readonly canonicalPath: string;
  /** Optional absolute HTTPS or site-relative social preview image URL (never `/kyc/`). */
  readonly imageUrl?: string | undefined;
  /** Optional accessible alt text for social preview images. */
  readonly imageAlt?: string | undefined;
  /** Prevents search engine indexing and link following on private/transactional routes. */
  readonly noIndex?: boolean | undefined;
}

function formatFullTitle(pageTitle: string): string {
  const trimmed = pageTitle.trim();
  if (!trimmed || trimmed === brandConfig.name || trimmed === brandConfig.seo.defaultTitle) {
    return brandConfig.seo.defaultTitle;
  }
  return brandConfig.seo.titleTemplate.replace("%s", trimmed);
}

function resolveCandidateImageUrl(rawUrl: string | undefined, baseUrl: string): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("/")) {
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith("/kyc/") ||
      lower.includes("/kyc/") ||
      trimmed.includes("..") ||
      trimmed.includes("//")
    ) {
      return undefined;
    }
    return new URL(trimmed, `${baseUrl}/`).toString();
  }

  return sanitizePublicHttpsImageUrl(trimmed) ?? undefined;
}

/**
 * Picks the first valid public HTTPS image URL from ordered candidates, rejecting `/kyc/` and non-HTTPS URLs.
 */
export function pickSafePublicImageUrl(
  candidates: readonly (string | null | undefined)[]
): string | undefined {
  for (const candidate of candidates) {
    const validated = sanitizePublicHttpsImageUrl(candidate);
    if (validated) {
      return validated;
    }
  }
  return undefined;
}

/**
 * Builds a concise public kitchen SEO summary combining diet badge, locality name, and storefront bio (zero PII).
 */
export function buildKitchenMetaDescription(input: {
  readonly description: string;
  readonly isPureVeg: boolean;
  readonly localityName?: string | undefined;
}): string {
  const dietLabel = input.isPureVeg ? "100% Pure Veg home kitchen" : "Fresh homestyle kitchen";
  const prefix = input.localityName ? `${dietLabel} in ${input.localityName}` : dietLabel;
  const cleanBio = input.description.trim();
  return cleanBio
    ? `${prefix} — ${cleanBio}`
    : `${prefix}. Order fresh homemade meals on ${brandConfig.name}.`;
}

/**
 * Builds Next.js `Metadata` from central `brandConfig.seo` and `brandConfig.urls`.
 */
export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const baseUrl = brandConfig.urls.canonicalUrl;
  const normalizedPath = input.canonicalPath.startsWith("/")
    ? input.canonicalPath
    : `/${input.canonicalPath}`;
  const canonicalUrl = new URL(normalizedPath, `${baseUrl}/`).toString();
  const fullTitle = formatFullTitle(input.title);
  const fallbackImage = brandConfig.seo.openGraph.images[0];
  const validatedInputImage = resolveCandidateImageUrl(input.imageUrl, baseUrl);
  const resolvedImageUrl =
    validatedInputImage ??
    (fallbackImage ? new URL(fallbackImage.url, `${baseUrl}/`).toString() : undefined);
  const usesFallback = !validatedInputImage && Boolean(fallbackImage);

  return {
    title: fullTitle,
    description: input.description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: fullTitle,
      description: input.description,
      url: canonicalUrl,
      siteName: brandConfig.seo.openGraph.siteName,
      locale: brandConfig.seo.openGraph.locale,
      type: brandConfig.seo.openGraph.type,
      ...(resolvedImageUrl
        ? {
            images: [
              {
                url: resolvedImageUrl,
                ...(usesFallback && fallbackImage
                  ? {
                      width: fallbackImage.width,
                      height: fallbackImage.height,
                      alt: fallbackImage.alt,
                    }
                  : input.imageAlt
                    ? { alt: input.imageAlt }
                    : {}),
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: resolvedImageUrl ? "summary_large_image" : "summary",
      title: fullTitle,
      description: input.description,
      ...(resolvedImageUrl ? { images: [resolvedImageUrl] } : {}),
    },
    ...(input.noIndex
      ? {
          robots: {
            index: false,
            follow: false,
          },
        }
      : {}),
  };
}
