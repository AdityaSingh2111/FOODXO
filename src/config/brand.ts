// src/config/brand.ts
// Authoritative single source of truth for platform brand identity, assets, SEO, PWA, and comms.
// Client-safe configuration only; colour values match src/styles/tokens.css semantic palette.
import { getClientEnv } from "@/config/env.client";
import { CURATED_LOCAL_MEAL_PHOTOS } from "@/config/meal-photos";
import { normalizeCanonicalSiteUrl } from "@/lib/config/site-url";

export interface BrandLogoAssets {
  readonly primary: string;
  readonly light: string;
  readonly dark: string;
  readonly icon: string;
}

export interface BrandIconAssets {
  readonly favicon: string;
  readonly appleTouch: string;
  readonly pwa192: string;
  readonly pwa512: string;
  readonly pwaMaskable512: string;
}

export interface BrandSocialLinks {
  readonly instagram?: string | undefined;
  readonly x?: string | undefined;
  readonly facebook?: string | undefined;
  readonly pinterest?: string | undefined;
  readonly youtube?: string | undefined;
}

export interface BrandOpenGraphImage {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export interface BrandMediaAssets {
  readonly cdnOrigin: string;
  readonly heroImages?: readonly (string | null | undefined)[] | undefined;
}

export interface BrandConfig {
  readonly name: string;
  readonly shortName: string;
  readonly tagline: string;
  readonly supportingMessage: string;
  readonly description: string;
  readonly positioning: string;
  readonly mission: string;
  readonly vision: string;
  readonly identity: {
    readonly logo: BrandLogoAssets;
    readonly icons: BrandIconAssets;
  };
  readonly media?: BrandMediaAssets | undefined;
  readonly theme: {
    // Verified WCAG AA primary terracotta (--primitive-orange-600) and warm cream (--primitive-orange-50).
    readonly themeColor: string;
    readonly backgroundColor: string;
  };
  readonly urls: {
    readonly siteUrl: string;
    readonly canonicalUrl: string;
    readonly socials: BrandSocialLinks;
  };
  readonly seo: {
    readonly defaultTitle: string;
    readonly titleTemplate: string;
    readonly defaultDescription: string;
    readonly homeTitle: string;
    readonly homeDescription: string;
    readonly openGraph: {
      readonly type: "website";
      readonly locale: string;
      readonly siteName: string;
      readonly images: readonly BrandOpenGraphImage[];
    };
  };
  readonly pwa: {
    readonly name: string;
    readonly shortName: string;
    readonly description: string;
  };
  readonly communications: {
    readonly emailSenderName: string;
    readonly supportEmail: string | null;
    readonly supportPhone: string | null;
    readonly whatsappUrl: string | null;
    readonly supportHours: string;
    readonly supportLabel: string;
  };
  readonly contact: {
    readonly supportEmail: string;
    readonly noReplyEmail: string;
    readonly grievanceOfficerTitle: string;
    readonly grievanceLocation: string;
    readonly grievanceResponseSla: string;
    readonly legalEntityName: string | null;
    readonly registeredAddress: string | null;
  };
}

const DEFAULT_CANONICAL_SITE_URL = "https://foodxo.in";
const DEFAULT_MEDIA_CDN_URL = "https://media.foodxo.in";
const DEFAULT_SUPPORT_EMAIL = "support@foodxo.in";
const DEFAULT_NO_REPLY_EMAIL = "no-reply@foodxo.in";
const DEFAULT_BRAND_NAME = "FOODXO";
const DEFAULT_TAGLINE = "Good Food. Good Feelings.";
const DEFAULT_SUPPORTING_MESSAGE = "Freshly cooked in verified neighborhood kitchens.";
const DEFAULT_DESCRIPTION = "Discover homemade food from independent home chefs and kitchens.";
const DEFAULT_POSITIONING =
  "A modern food marketplace connecting customers with independent home chefs and small cloud kitchens.";
const DEFAULT_MISSION =
  "To bring the warmth, purity, and care of real ghar ka khana to every dining table by replacing opaque cloud kitchens with an FSSAI-verified hyperlocal network—empowering neighbourhood home chefs to run predictable, small-batch daily tiffin businesses from home.";
const DEFAULT_VISION =
  "To become India’s most trusted daily meal network across every urban pin code, where living away from home or working long hours never means settling for mass-produced takeaway because a verified neighbour’s kitchen is always around the corner.";
const DEFAULT_SUPPORT_HOURS = "7:00 AM – 10:00 PM IST, Everyday";

function resolveBrandName(): string {
  return process.env.NEXT_PUBLIC_APP_NAME?.trim() || DEFAULT_BRAND_NAME;
}

function resolveBrandShortName(fallbackName: string): string {
  return process.env.NEXT_PUBLIC_APP_SHORT_NAME?.trim() || fallbackName;
}

function resolveBrandTagline(): string {
  return process.env.NEXT_PUBLIC_APP_TAGLINE?.trim() || DEFAULT_TAGLINE;
}

/**
 * Resolves the canonical public site origin, preferring `NEXT_PUBLIC_SITE_URL`,
 * then `NEXT_PUBLIC_APP_URL`, and defaulting to `https://foodxo.in`.
 */
export function getCanonicalSiteUrl(): string {
  const clientEnv = getClientEnv();
  const raw =
    clientEnv.NEXT_PUBLIC_SITE_URL ?? clientEnv.NEXT_PUBLIC_APP_URL ?? DEFAULT_CANONICAL_SITE_URL;
  return normalizeCanonicalSiteUrl(raw);
}

export const PUBLIC_MEDIA_CDN_ORIGIN = DEFAULT_MEDIA_CDN_URL;

function resolveSupportEmail(): string | null {
  return getClientEnv().NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null;
}

function resolveSupportPhone(): string | null {
  return getClientEnv().NEXT_PUBLIC_SUPPORT_PHONE?.trim() || null;
}

function resolveWhatsappUrl(): string | null {
  const raw = getClientEnv().NEXT_PUBLIC_SUPPORT_WHATSAPP?.trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}

function resolveLegalEntityName(): string | null {
  return getClientEnv().NEXT_PUBLIC_LEGAL_ENTITY_NAME?.trim() || null;
}

function resolveRegisteredAddress(): string | null {
  return getClientEnv().NEXT_PUBLIC_REGISTERED_ADDRESS?.trim() || null;
}

const brandName = resolveBrandName();
const brandShortName = resolveBrandShortName(brandName);
const brandTagline = resolveBrandTagline();

/**
 * Authoritative centralised platform brand configuration consumed across UI, SEO, PWA, and alerts.
 */
export const brandConfig: BrandConfig = {
  name: brandName,
  shortName: brandShortName,
  tagline: brandTagline,
  supportingMessage: DEFAULT_SUPPORTING_MESSAGE,
  description: DEFAULT_DESCRIPTION,
  positioning: DEFAULT_POSITIONING,
  mission: DEFAULT_MISSION,
  vision: DEFAULT_VISION,
  identity: {
    logo: {
      primary: "/assets/brand/logo.svg",
      light: "/assets/brand/logo-light.svg",
      dark: "/assets/brand/logo-dark.svg",
      icon: "/assets/brand/icon.svg",
    },
    icons: {
      favicon: "/favicon.ico",
      appleTouch: "/apple-touch-icon.png",
      pwa192: "/icons/icon-192.png",
      pwa512: "/icons/icon-512.png",
      pwaMaskable512: "/icons/icon-maskable-512.png",
    },
  },
  media: {
    cdnOrigin: DEFAULT_MEDIA_CDN_URL,
    // Guaranteed-reachable local meal photography for initial SSR hero paint (overrideable via props).
    heroImages: [
      CURATED_LOCAL_MEAL_PHOTOS.kitchenHeroPlatter,
      CURATED_LOCAL_MEAL_PHOTOS.vegThali,
      CURATED_LOCAL_MEAL_PHOTOS.dalTadkaRoti,
    ],
  },
  theme: {
    themeColor: "#B8391E",
    backgroundColor: "#FDF3F1",
  },
  urls: {
    get siteUrl(): string {
      return getCanonicalSiteUrl();
    },
    get canonicalUrl(): string {
      return getCanonicalSiteUrl();
    },
    socials: {
      instagram: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM_URL?.trim() || undefined,
      facebook: process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK_URL?.trim() || undefined,
      pinterest: process.env.NEXT_PUBLIC_SOCIAL_PINTEREST_URL?.trim() || undefined,
      youtube: process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE_URL?.trim() || undefined,
      x: process.env.NEXT_PUBLIC_SOCIAL_X_URL?.trim() || undefined,
    },
  },
  seo: {
    defaultTitle: `${brandName} — ${brandTagline}`,
    titleTemplate: `%s | ${brandName}`,
    defaultDescription: DEFAULT_DESCRIPTION,
    homeTitle: `${brandName} — Homemade Food & Daily Tiffins Near You`,
    homeDescription:
      "Order fresh ghar ka khana & daily tiffin subscriptions from FSSAI-verified home chefs near you. Small-batch meals from ₹115/meal.",
    openGraph: {
      type: "website",
      locale: "en_IN",
      siteName: brandName,
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: `${brandName} — ${brandTagline}`,
        },
      ],
    },
  },
  pwa: {
    name: brandName,
    shortName: brandShortName,
    description: DEFAULT_DESCRIPTION,
  },
  communications: {
    emailSenderName: brandName,
    get supportEmail(): string | null {
      return resolveSupportEmail();
    },
    get supportPhone(): string | null {
      return resolveSupportPhone();
    },
    get whatsappUrl(): string | null {
      return resolveWhatsappUrl();
    },
    supportHours: DEFAULT_SUPPORT_HOURS,
    supportLabel: `${brandName} Support`,
  },
  contact: {
    get supportEmail(): string {
      return resolveSupportEmail() || DEFAULT_SUPPORT_EMAIL;
    },
    noReplyEmail: DEFAULT_NO_REPLY_EMAIL,
    grievanceOfficerTitle: "Grievance Officer & Customer Support",
    grievanceLocation: "Delhi, India",
    grievanceResponseSla: "within 24–48 hours",
    get legalEntityName(): string | null {
      return resolveLegalEntityName();
    },
    get registeredAddress(): string | null {
      return resolveRegisteredAddress();
    },
  },
};
