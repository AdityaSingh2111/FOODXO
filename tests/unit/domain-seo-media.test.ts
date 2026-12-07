// tests/unit/domain-seo-media.test.ts
// Unit tests for foodxo.in canonical origin, media.foodxo.in R2/CSP/Image allowlists,
// 1200x630 OpenGraph assets, robots.ts, and resilient sitemap.ts generation.

import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/font/google", () => ({
  Plus_Jakarta_Sans: () => ({ variable: "--font-display" }),
  Inter: () => ({ variable: "--font-sans" }),
}));

import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { normalizeCanonicalSiteUrl, sanitizePublicHttpsImageUrl } from "@/lib/config/site-url";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { buildPageMetadata, pickSafePublicImageUrl } from "@/lib/seo/metadata";
import { resolveValidatedPublicCoverUrl } from "@/server/adapters/storage/kitchen-cover-storage";
import { buildPublicR2ObjectUrl } from "@/server/adapters/storage/r2.adapter";

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("Production Domain Canonical Origin (foodxo.in)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to https://foodxo.in, strips trailing slashes, and rejects malformed protocols", () => {
    expect(getCanonicalSiteUrl()).toBe("https://foodxo.in");
    expect(brandConfig.urls.siteUrl).toBe("https://foodxo.in");
    expect(brandConfig.urls.canonicalUrl).toBe("https://foodxo.in");

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foodxo.in///");
    expect(getCanonicalSiteUrl()).toBe("https://foodxo.in");

    expect(normalizeCanonicalSiteUrl("https://foodxo.in/")).toBe("https://foodxo.in");
    expect(normalizeCanonicalSiteUrl("http://localhost:3000/")).toBe("http://localhost:3000");

    for (const bad of ["ftp://foodxo.in", "javascript:alert(1)", "https://u:p@foodxo.in", "bad"]) {
      expect(() => normalizeCanonicalSiteUrl(bad)).toThrow();
    }
  });
});

describe("Custom Media CDN (media.foodxo.in) & R2 / CSP / Image Config", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("formats https://media.foodxo.in URLs without double slashes and rejects non-HTTPS or /kyc/ paths", () => {
    const coverKey = `kitchens/${KITCHEN_ID}/cover/workspace.jpg`;
    const dishKey = `kitchens/${KITCHEN_ID}/dishes/thali.webp`;
    const badKey = `kyc/${KITCHEN_ID}/kitchen_photo/a.jpg`;

    vi.stubEnv("R2_PUBLIC_BASE_URL", "https://media.foodxo.in///");
    vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_URL", "");
    expect(resolveValidatedPublicCoverUrl(coverKey)).toBe(`https://media.foodxo.in/${coverKey}`);
    expect(buildPublicR2ObjectUrl(dishKey)).toBe(`https://media.foodxo.in/${dishKey}`);

    vi.stubEnv("R2_PUBLIC_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_URL", "https://media.foodxo.in/");
    expect(buildPublicR2ObjectUrl(dishKey)).toBe(`https://media.foodxo.in/${dishKey}`);

    expect(buildPublicR2ObjectUrl(coverKey, "http://media.foodxo.in")).toBeNull();
    expect(buildPublicR2ObjectUrl(badKey, "https://media.foodxo.in")).toBeNull();
    expect(resolveValidatedPublicCoverUrl(badKey, "https://media.foodxo.in")).toBeNull();
    expect(resolveValidatedPublicCoverUrl(coverKey, "http://media.foodxo.in")).toBeNull();
  });

  it("allows media.foodxo.in, Unsplash, R2 & Supabase in next.config remotePatterns and img-src CSP without loosening script-src", async () => {
    const { default: nextConfig } = await import("../../next.config");
    expect(nextConfig.images?.formats).toEqual(["image/avif", "image/webp"]);
    expect(nextConfig.images?.imageSizes).toEqual([32, 48, 64, 96, 128, 256, 384]);
    expect(nextConfig.images?.remotePatterns ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          protocol: "https",
          hostname: "media.foodxo.in",
          pathname: "/**",
        }),
        expect.objectContaining({ protocol: "https", hostname: "*.r2.dev", pathname: "/**" }),
        expect.objectContaining({
          protocol: "https",
          hostname: "*.r2.cloudflarestorage.com",
          pathname: "/**",
        }),
        expect.objectContaining({
          protocol: "https",
          hostname: "images.unsplash.com",
          pathname: "/**",
        }),
        expect.objectContaining({ protocol: "https", hostname: "*.supabase.co", pathname: "/**" }),
      ])
    );

    expect(isOptimizableImageSrc("/images/meals/veg-thali.jpg")).toBe(true);
    expect(isOptimizableImageSrc("https://media.foodxo.in/hero/hero-thali.webp")).toBe(true);
    expect(isOptimizableImageSrc("https://images.unsplash.com/photo-1546833999-b9f581a1996d")).toBe(
      true
    );
    expect(
      isOptimizableImageSrc("https://demo.supabase.co/storage/v1/object/public/food/a.webp")
    ).toBe(true);
    expect(isOptimizableImageSrc("https://pub-123.r2.dev/dishes/a.webp")).toBe(true);
    expect(isOptimizableImageSrc("/assets/brand/logo.svg")).toBe(false);
    expect(isOptimizableImageSrc("data:image/svg+xml;utf8,<svg></svg>")).toBe(false);
    expect(isOptimizableImageSrc("https://unlisted.example.test/cover.jpg")).toBe(false);

    const headerSets = await nextConfig.headers?.();
    const rootHeaders = headerSets?.find((entry) => entry.source === "/(.*)")?.headers ?? [];
    for (const noindexSource of [
      "/api/:path*",
      "/admin/:path*",
      "/chef/:path*",
      "/auth/:path*",
      "/orders/:path*",
      "/subscriptions/:path*",
      "/checkout/:path*",
      "/partner/apply/:path*",
    ]) {
      const matchedHeaders =
        headerSets?.find((entry) => entry.source === noindexSource)?.headers ?? [];
      expect(matchedHeaders).toEqual(
        expect.arrayContaining([{ key: "X-Robots-Tag", value: "noindex, nofollow" }])
      );
    }
    const csp = rootHeaders.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("https://media.foodxo.in");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(
      /script-src[^;]*https:\/\/checkout\.razorpay\.com[^;]*https:\/\/cdn\.razorpay\.com/
    );
    expect(csp).toMatch(
      /frame-src[^;]*https:\/\/checkout\.razorpay\.com[^;]*https:\/\/api\.razorpay\.com/
    );
    expect(csp).not.toContain("*.razorpay.com");
  });
});

describe("SEO Metadata, 1200x630 OpenGraph Asset, robots.ts & sitemap.ts", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("exposes a valid 1200x630 PNG OG image and root layout metadata on https://foodxo.in", async () => {
    const ogPath = path.resolve("public/og-image.png");
    const bytes = fs.readFileSync(ogPath);
    expect(bytes.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    expect(bytes.readUInt32BE(16)).toBe(1200);
    expect(bytes.readUInt32BE(20)).toBe(630);

    const { generateMetadata } = await import("@/app/layout");
    const rootMeta = generateMetadata();
    expect(rootMeta.metadataBase?.toString()).toBe("https://foodxo.in/");
    expect(rootMeta.alternates?.canonical).toBeUndefined();
    expect(rootMeta.openGraph?.url).toBe("https://foodxo.in");
    expect(rootMeta.twitter).toMatchObject({ card: "summary_large_image" });

    expect(sanitizePublicHttpsImageUrl("https://media.foodxo.in/kyc/u1/doc.jpg")).toBeNull();
    expect(sanitizePublicHttpsImageUrl("http://media.foodxo.in/kitchens/k1/a.jpg")).toBeNull();
    expect(
      pickSafePublicImageUrl([
        "https://media.foodxo.in/kyc/u1/secret.jpg",
        "https://media.foodxo.in/kitchens/k1/dishes/dal.webp",
      ])
    ).toBe("https://media.foodxo.in/kitchens/k1/dishes/dal.webp");

    const safeMeta = buildPageMetadata({
      title: "Test Kitchen",
      description: "Homestyle meals.",
      canonicalPath: "/kitchens/test-kitchen",
      imageUrl: "https://media.foodxo.in/kyc/u1/leak.jpg",
    });
    expect(safeMeta.openGraph?.images).toEqual([
      expect.objectContaining({ url: "https://foodxo.in/og-image.png", width: 1200, height: 630 }),
    ]);
  });

  it("generates robots.ts blocking private routes and referencing https://foodxo.in/sitemap.xml", async () => {
    const { default: robots } = await import("@/app/robots");
    const result = robots();
    expect(result.sitemap).toBe("https://foodxo.in/sitemap.xml");
    expect(result.host).toBe("https://foodxo.in");

    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules?.disallow).toEqual(
      expect.arrayContaining([
        "/api/",
        "/admin",
        "/chef",
        "/checkout",
        "/wallet",
        "/addresses",
        "/settings",
        "/notifications",
        "/partner/apply",
        "/offline",
      ])
    );
    expect(rules?.disallow).not.toContain("/orders");
    expect(rules?.disallow).not.toContain("/subscriptions");
    expect(rules?.disallow).not.toContain("/auth");
  });

  it("emits https://foodxo.in URLs from sitemap.ts including /tiffins and degrades gracefully if DB lookup fails", async () => {
    const sitemapMock = vi.fn().mockResolvedValue({
      kitchens: [{ slug: "spice-hearth", updatedAt: "2026-12-01T10:00:00.000Z" }],
      localities: [],
    });
    vi.doMock("@/server/cache/catalog-cache", () => ({
      getCachedSitemapEntries: sitemapMock,
    }));

    const { default: sitemap } = await import("@/app/sitemap");
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toContain("https://foodxo.in/");
    expect(urls).toContain("https://foodxo.in/kitchens");
    expect(urls).toContain("https://foodxo.in/tiffins");
    expect(urls).toContain("https://foodxo.in/kitchens/spice-hearth");
    expect(urls.every((u) => u.startsWith("https://foodxo.in/"))).toBe(true);

    sitemapMock.mockRejectedValueOnce(new Error("DB offline"));
    const fallbackEntries = await sitemap();
    expect(fallbackEntries.map((e) => e.url)).toEqual(
      expect.arrayContaining(["https://foodxo.in/", "https://foodxo.in/kitchens"])
    );
  });
});
