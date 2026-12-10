// src/lib/seo/structured-data.ts
// Pure Schema.org JSON-LD builders and XSS-safe JSON script serialiser.
import { appConfig } from "@/config/app";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { getConfiguredBrandSameAs, getOrganizationRasterLogoPath } from "@/lib/seo/seo.config";
import { assertPaise } from "@/lib/utils/money";

import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface KitchenJsonLdInput {
  readonly id?: string | undefined;
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly localityName?: string | undefined;
  readonly addressRegion?: string | undefined;
  readonly priceRange?: string | undefined;
  readonly hasMenuId?: string | undefined;
  readonly fssaiLicenseNumber?: string | undefined;
  readonly imageUrl?: string | undefined;
  readonly servesCuisine?: readonly string[] | undefined;
  readonly avgRating?: number | undefined;
  readonly reviewCount?: number | undefined;
}

export interface MealJsonLdInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly pricePaise: number;
  readonly isAvailable: boolean;
  readonly dietaryType?: DietaryType | undefined;
  readonly imageUrl?: string | undefined;
}

export interface BreadcrumbJsonLdItem {
  readonly name: string;
  readonly url: string;
}

const DIET_SCHEMA_MAP: Record<DietaryType, string> = {
  veg: "https://schema.org/VegetarianDiet",
  egg: "https://schema.org/VegetarianDiet",
  non_veg: "https://schema.org/OmnivoreDiet",
};

/**
 * Escapes `<`, `>`, and `&` as Unicode sequences so embedded `<script type="application/ld+json">`
 * payloads cannot break out of script tags via untrusted user strings.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

/**
 * Builds a Schema.org `FoodEstablishment` JSON-LD object with optional FSSAI identifier
 * and coarse locality-level PostalAddress (never exposing street address or home GPS coordinates).
 */
export function buildKitchenJsonLd(input: KitchenJsonLdInput): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FoodEstablishment",
    ...(input.id ? { "@id": input.id } : {}),
    name: input.name,
    description: input.description,
    url: input.url,
    ...(input.priceRange ? { priceRange: input.priceRange } : {}),
    ...(input.imageUrl ? { image: input.imageUrl } : {}),
    ...(input.servesCuisine && input.servesCuisine.length > 0
      ? { servesCuisine: [...input.servesCuisine] }
      : {}),
    ...(input.localityName
      ? {
          address: {
            "@type": "PostalAddress",
            addressLocality: input.localityName,
            ...(input.addressRegion ? { addressRegion: input.addressRegion } : {}),
            addressCountry: "IN",
          },
        }
      : {}),
    ...(input.hasMenuId ? { hasMenu: { "@id": input.hasMenuId } } : {}),
    ...(input.fssaiLicenseNumber
      ? {
          identifier: {
            "@type": "PropertyValue",
            propertyID: "FSSAI",
            value: input.fssaiLicenseNumber,
          },
        }
      : {}),
    ...(typeof input.reviewCount === "number" &&
    input.reviewCount > 0 &&
    typeof input.avgRating === "number" &&
    input.avgRating > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(input.avgRating.toFixed(2)),
            reviewCount: input.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/**
 * Builds a Schema.org `MenuItem` JSON-LD object converting integer paise to `INR` decimal price.
 */
export function buildMealJsonLd(input: MealJsonLdInput): Record<string, unknown> {
  const validatedPaise = assertPaise(input.pricePaise, "pricePaise");
  const priceInr = (validatedPaise / 100).toFixed(2);

  return {
    "@context": "https://schema.org",
    "@type": "MenuItem",
    name: input.name,
    description: input.description,
    url: input.url,
    ...(input.imageUrl ? { image: input.imageUrl } : {}),
    ...(input.dietaryType ? { suitableForDiet: DIET_SCHEMA_MAP[input.dietaryType] } : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: appConfig.currency,
      price: priceInr,
      availability: input.isAvailable
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  };
}

/**
 * Builds a Schema.org `BreadcrumbList` JSON-LD object with 1-based item positions.
 */
export function buildBreadcrumbJsonLd(
  items: readonly BreadcrumbJsonLdItem[]
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * Builds Schema.org `Organization` JSON-LD for the marketplace platform using `brandConfig`
 * and a 512x512 raster PNG logo compliant with Google Search rich-result requirements.
 */
export function buildOrganizationJsonLd(options?: {
  readonly siteUrl?: string | undefined;
}): Record<string, unknown> {
  const baseUrl = (options?.siteUrl ?? brandConfig.urls.siteUrl).replace(/\/+$/, "");
  const logoUrl = new URL(getOrganizationRasterLogoPath(), `${baseUrl}/`).toString();
  const sameAs = getConfiguredBrandSameAs();
  const supportEmail = brandConfig.communications.supportEmail ?? brandConfig.contact.supportEmail;

  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${baseUrl}/#organization`,
    name: brandConfig.name,
    ...(brandConfig.shortName !== brandConfig.name ? { alternateName: brandConfig.shortName } : {}),
    description: brandConfig.positioning,
    url: `${baseUrl}/`,
    logo: {
      "@type": "ImageObject",
      url: logoUrl,
      width: 512,
      height: 512,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: supportEmail,
      areaServed: "IN",
      availableLanguage: ["en", "hi"],
    },
  };
}

/**
 * Builds Schema.org `WebSite` JSON-LD linked via `@id` to the marketplace `Organization` entity.
 */
export function buildWebsiteJsonLd(options?: {
  readonly siteUrl?: string | undefined;
}): Record<string, unknown> {
  const baseUrl = (options?.siteUrl ?? brandConfig.urls.siteUrl).replace(/\/+$/, "");

  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${baseUrl}/#website`,
    name: brandConfig.name,
    url: `${baseUrl}/`,
    inLanguage: "en-IN",
    publisher: {
      "@id": `${baseUrl}/#organization`,
    },
  };
}

/**
 * Builds Schema.org `AboutPage` JSON-LD linked via `@id` to the platform `Organization` entity.
 */
export function buildAboutPageJsonLd(options?: {
  readonly siteUrl?: string | undefined;
  readonly path?: string | undefined;
}): Record<string, unknown> {
  const baseUrl = (options?.siteUrl ?? brandConfig.urls.siteUrl).replace(/\/+$/, "");
  const pageUrl = `${baseUrl}${options?.path ?? routes.public.about}`;

  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: `About ${brandConfig.name}`,
    description: brandConfig.mission,
    inLanguage: "en-IN",
    isPartOf: { "@id": `${baseUrl}/#website` },
    about: { "@id": `${baseUrl}/#organization` },
  };
}

/**
 * Builds Schema.org `ContactPage` JSON-LD linked to the platform `Organization` and support `ContactPoint`.
 */
export function buildContactPageJsonLd(options?: {
  readonly siteUrl?: string | undefined;
  readonly path?: string | undefined;
}): Record<string, unknown> {
  const baseUrl = (options?.siteUrl ?? brandConfig.urls.siteUrl).replace(/\/+$/, "");
  const pageUrl = `${baseUrl}${options?.path ?? routes.public.contact}`;
  const supportEmail = brandConfig.communications.supportEmail ?? brandConfig.contact.supportEmail;
  const supportPhone = brandConfig.communications.supportPhone;

  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: `Contact ${brandConfig.name}`,
    description: `Reach ${brandConfig.communications.supportLabel} and ${brandConfig.contact.grievanceOfficerTitle}.`,
    inLanguage: "en-IN",
    isPartOf: { "@id": `${baseUrl}/#website` },
    mainEntity: {
      "@type": "Organization",
      "@id": `${baseUrl}/#organization`,
      name: brandConfig.contact.legalEntityName ?? brandConfig.name,
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: supportEmail,
        ...(supportPhone ? { telephone: supportPhone } : {}),
        areaServed: "IN",
        availableLanguage: ["en", "hi"],
      },
    },
  };
}
