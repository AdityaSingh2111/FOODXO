// src/lib/seo/metadata.ts
// Central Next.js Metadata builder enforcing central brand identity, canonical URLs,
// OpenGraph/Twitter tags, and private-route noIndex controls.
import { brandConfig } from "@/config/brand";

import type { Metadata } from "next";

export interface PageMetadataInput {
  /** Page-specific title; formatted cleanly using `brandConfig.seo.titleTemplate`. */
  readonly title: string;
  /** Concise meta description for search engines and social shares. */
  readonly description: string;
  /** Pathname relative to site origin (e.g., `/kitchens/annapurna`). */
  readonly canonicalPath: string;
  /** Optional absolute or site-relative social preview image URL. */
  readonly imageUrl?: string | undefined;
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
  const candidateImagePath = input.imageUrl ?? fallbackImage?.url;
  const resolvedImageUrl = candidateImagePath
    ? new URL(candidateImagePath, `${baseUrl}/`).toString()
    : undefined;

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
                ...(!input.imageUrl && fallbackImage
                  ? {
                      width: fallbackImage.width,
                      height: fallbackImage.height,
                      alt: fallbackImage.alt,
                    }
                  : {}),
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: input.imageUrl ? "summary_large_image" : "summary",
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
