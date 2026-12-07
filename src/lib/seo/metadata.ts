// src/lib/seo/metadata.ts
// Central Next.js Metadata builder enforcing central brand identity, title/description budgets,
// canonical URLs, OpenGraph/Twitter tags, and route/query-param robots directives.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { sanitizePublicHttpsImageUrl } from "@/lib/config/site-url";
import {
  DIRECTORY_FOLLOW_QUERY_KEYS,
  DIRECTORY_NOFOLLOW_QUERY_KEYS,
  SEO_LIMITS,
} from "@/lib/seo/seo.config";

import type { Metadata } from "next";

export type SeoRobotsMode = "index" | "noindex-follow" | "noindex-nofollow";

export interface PageMetadataInput {
  /** Page-specific title; formatted cleanly within SERP character budgets. */
  readonly title: string;
  /** Concise meta description for search engines and social shares (budgeted <= 155 chars). */
  readonly description: string;
  /** Pathname relative to site origin (e.g., `/kitchens/annapurna`). */
  readonly canonicalPath: string;
  /** Optional absolute HTTPS or site-relative social preview image URL (never `/kyc/`). */
  readonly imageUrl?: string | undefined;
  /** Optional accessible alt text for social preview images. */
  readonly imageAlt?: string | undefined;
  /** OpenGraph resource type (`"website"` by default). */
  readonly openGraphType?: "website" | "article" | undefined;
  /** Prevents search engine indexing and link following on private/transactional routes. */
  readonly noIndex?: boolean | undefined;
  /** Fine-grained robots policy for filtered/empty discovery pages. */
  readonly robotsMode?: SeoRobotsMode | undefined;
}

/**
 * Collapses whitespace and truncates copy cleanly at word boundaries within `maxChars`.
 */
export function truncateAtWordBoundary(rawText: string, maxChars: number): string {
  const clean = rawText.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) {
    return clean;
  }
  const sliced = clean.slice(0, Math.max(1, maxChars - 1)).trimEnd();
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace >= Math.floor(maxChars * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.replace(/[,:;.\-–—\s]+$/, "")}…`;
}

function formatFullTitle(pageTitle: string): string {
  const trimmed = pageTitle.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed === brandConfig.name || trimmed === brandConfig.seo.defaultTitle) {
    return truncateAtWordBoundary(brandConfig.seo.defaultTitle, SEO_LIMITS.maxTitleChars);
  }
  if (trimmed === brandConfig.seo.homeTitle) {
    return truncateAtWordBoundary(brandConfig.seo.homeTitle, SEO_LIMITS.maxTitleChars);
  }
  const templated = brandConfig.seo.titleTemplate.replace("%s", trimmed);
  if (templated.length <= SEO_LIMITS.maxTitleChars) {
    return templated;
  }
  return truncateAtWordBoundary(trimmed, SEO_LIMITS.maxTitleChars);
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

function hasQueryValue(raw: string | string[] | undefined): boolean {
  if (typeof raw === "string") {
    return raw.trim().length > 0;
  }
  if (Array.isArray(raw)) {
    return raw.some((entry) => entry.trim().length > 0);
  }
  return false;
}

function resolveRobotsDirective(
  noIndex: boolean | undefined,
  robotsMode: SeoRobotsMode | undefined
): Metadata["robots"] | undefined {
  const effectiveMode: SeoRobotsMode =
    noIndex || robotsMode === "noindex-nofollow"
      ? "noindex-nofollow"
      : robotsMode === "noindex-follow"
        ? "noindex-follow"
        : "index";

  if (effectiveMode === "noindex-nofollow") {
    return { index: false, follow: false };
  }
  if (effectiveMode === "noindex-follow") {
    return { index: false, follow: true };
  }
  return undefined;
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
  const full = cleanBio
    ? `${prefix} — ${cleanBio}`
    : `${prefix}. Order fresh homemade meals on ${brandConfig.name}.`;
  return truncateAtWordBoundary(full, SEO_LIMITS.maxDescriptionChars);
}

/**
 * Builds Next.js `Metadata` from central `brandConfig.seo` and `brandConfig.urls`,
 * enforcing SERP title (`<= 60`) and description (`<= 155`) character budgets.
 */
export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const baseUrl = brandConfig.urls.canonicalUrl;
  const normalizedPath = input.canonicalPath.startsWith("/")
    ? input.canonicalPath
    : `/${input.canonicalPath}`;
  const canonicalUrl = new URL(normalizedPath, `${baseUrl}/`).toString();
  const fullTitle = formatFullTitle(input.title);
  const metaDescription = truncateAtWordBoundary(input.description, SEO_LIMITS.maxDescriptionChars);
  const fallbackImage = brandConfig.seo.openGraph.images[0];
  const validatedInputImage = resolveCandidateImageUrl(input.imageUrl, baseUrl);
  const resolvedImageUrl =
    validatedInputImage ??
    (fallbackImage ? new URL(fallbackImage.url, `${baseUrl}/`).toString() : undefined);
  const usesFallback = !validatedInputImage && Boolean(fallbackImage);
  const robotsDirective = resolveRobotsDirective(input.noIndex, input.robotsMode);

  return {
    title: fullTitle,
    description: metaDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: fullTitle,
      description: metaDescription,
      url: canonicalUrl,
      siteName: brandConfig.seo.openGraph.siteName,
      locale: brandConfig.seo.openGraph.locale,
      type: input.openGraphType ?? brandConfig.seo.openGraph.type,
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
      description: metaDescription,
      ...(resolvedImageUrl ? { images: [resolvedImageUrl] } : {}),
    },
    ...(robotsDirective ? { robots: robotsDirective } : {}),
  };
}

type DirectoryNoFollowKey = (typeof DIRECTORY_NOFOLLOW_QUERY_KEYS)[number];
type DirectoryFollowKey = (typeof DIRECTORY_FOLLOW_QUERY_KEYS)[number];
export type DirectoryQueryParamKey = DirectoryNoFollowKey | DirectoryFollowKey;

/**
 * Generates `/kitchens` directory metadata that keeps canonical at `/kitchens` while emitting
 * `noindex` for filtered, searched, paginated, or coordinate-parameterized URLs.
 */
export function buildKitchensDirectoryMetadata(
  searchParams: Readonly<Partial<Record<DirectoryQueryParamKey, string | string[] | undefined>>>
): Metadata {
  const hasNofollowParam = DIRECTORY_NOFOLLOW_QUERY_KEYS.some((key) =>
    hasQueryValue(searchParams[key])
  );
  const hasFollowOnlyParam = DIRECTORY_FOLLOW_QUERY_KEYS.some((key) =>
    hasQueryValue(searchParams[key])
  );

  const robotsMode: SeoRobotsMode = hasNofollowParam
    ? "noindex-nofollow"
    : hasFollowOnlyParam
      ? "noindex-follow"
      : "index";

  return buildPageMetadata({
    title: "Home Kitchens",
    description:
      "Fresh home-cooked meals and daily tiffins from FSSAI-verified home kitchens near you.",
    canonicalPath: routes.public.kitchens,
    robotsMode,
  });
}
