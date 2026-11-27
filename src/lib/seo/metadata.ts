// src/lib/seo/metadata.ts
// Central Next.js Metadata builder enforcing neutral brand identity, canonical URLs,
// OpenGraph/Twitter tags, and private-route noIndex controls.
import { appConfig } from "@/config/app";
import { getClientEnv } from "@/config/env.client";

import type { Metadata } from "next";

export interface PageMetadataInput {
  /** Page-specific title; formatted cleanly using the configurable application name. */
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

function getNormalizedBaseUrl(): string {
  const { NEXT_PUBLIC_APP_URL } = getClientEnv();
  return NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
}

/**
 * Builds Next.js `Metadata` from central `appConfig` and `NEXT_PUBLIC_APP_URL`.
 */
export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const baseUrl = getNormalizedBaseUrl();
  const normalizedPath = input.canonicalPath.startsWith("/")
    ? input.canonicalPath
    : `/${input.canonicalPath}`;
  const canonicalUrl = new URL(normalizedPath, `${baseUrl}/`).toString();
  const fullTitle = `${input.title} | ${appConfig.name}`;
  const resolvedImageUrl = input.imageUrl
    ? new URL(input.imageUrl, `${baseUrl}/`).toString()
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
      siteName: appConfig.name,
      locale: "en_IN",
      type: "website",
      ...(resolvedImageUrl ? { images: [{ url: resolvedImageUrl }] } : {}),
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
