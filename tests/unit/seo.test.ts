// tests/unit/seo.test.ts
// Unit tests for central SEO metadata builder, XSS-safe JSON-LD structured data, and robots.ts.

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/cache/catalog-cache", () => ({
  getCachedKitchenStorefrontBySlug: vi.fn().mockResolvedValue({
    kitchen: {
      id: "k-1",
      slug: "spice-hearth",
      display_name: "Spice Hearth",
      description: "Slow-simmered homestyle thalis.",
      locality_id: "loc-1",
      is_pure_veg: true,
      cover_image_url: "https://media.foodxo.in/kitchens/k-1/cover/cover.jpg",
    },
    schedules: [
      {
        menu_schedule_items: [
          {
            menu_items: { is_active: true, photo_url: "https://media.foodxo.in/kyc/u1/bad.jpg" },
          },
        ],
      },
    ],
    tiffinPlans: [],
  }),
  getCachedActiveLocalities: vi.fn().mockResolvedValue([{ id: "loc-1", name: "Indiranagar" }]),
}));
vi.mock("@/server/domains/kitchens/kitchens.service", () => ({
  getActiveKitchenBySlug: vi.fn().mockResolvedValue({
    id: "k-1",
    slug: "spice-hearth",
    display_name: "Spice Hearth",
    description: "Slow-simmered homestyle thalis.",
    locality_id: "loc-1",
    is_pure_veg: true,
    cover_image_url: "https://media.foodxo.in/kitchens/k-1/cover/cover.jpg",
  }),
}));
vi.mock("@/server/domains/catalog/catalog.service", () => ({
  listPublishedKitchenSchedulesWithItems: vi.fn().mockResolvedValue([
    {
      menu_schedule_items: [
        {
          menu_items: { is_active: true, photo_url: "https://media.foodxo.in/kyc/u1/bad.jpg" },
        },
      ],
    },
  ]),
}));
vi.mock("@/server/domains/localities/localities.service", () => ({
  listActiveLocalities: vi.fn().mockResolvedValue([{ id: "loc-1", name: "Indiranagar" }]),
}));

import { metadata as adminLayoutMetadata } from "@/app/admin/layout";
import { metadata as authLayoutMetadata } from "@/app/auth/layout";
import { metadata as chefLayoutMetadata } from "@/app/chef/layout";
import { generateMetadata as generateKitchenMetadata } from "@/app/kitchens/[slug]/page";
import robots from "@/app/robots";
import { brandConfig } from "@/config/brand";
import { buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildKitchenJsonLd,
  buildMealJsonLd,
  buildOrganizationJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";

describe("Central SEO metadata and robots", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds canonical URLs, centralized brand titles, and respects noIndex", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.homefood.test/");

    const publicMeta = buildPageMetadata({
      title: "Local Kitchens",
      description: "Discover fresh meals cooked by local home chefs.",
      canonicalPath: "/kitchens",
      imageUrl: "/og-kitchens.png",
    });

    expect(publicMeta.title).toBe(`Local Kitchens | ${brandConfig.name}`);
    expect(String(publicMeta.title)).not.toMatch(/HomePlate|NIVALA/i);
    expect(publicMeta.alternates?.canonical).toBe("https://example.homefood.test/kitchens");
    expect(publicMeta.robots).toBeUndefined();

    const homeMeta = buildPageMetadata({
      title: brandConfig.seo.defaultTitle,
      description: brandConfig.seo.defaultDescription,
      canonicalPath: "/",
    });
    expect(homeMeta.title).toBe(brandConfig.seo.defaultTitle);

    const privateMeta = buildPageMetadata({
      title: "Admin Payment Queue",
      description: "Internal admin payment verification queue.",
      canonicalPath: "/admin/payments",
      noIndex: true,
    });

    expect(privateMeta.robots).toEqual({ index: false, follow: false });
  });

  it("generates robots.txt disallowing private routes and pointing sitemap and host to configured origin", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.homefood.test");
    const config = robots();

    expect(config.sitemap).toBe("https://example.homefood.test/sitemap.xml");
    expect(config.host).toBe("https://example.homefood.test");
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rules?.allow).toBe("/");
    expect(rules?.disallow).toEqual([
      "/admin",
      "/chef",
      "/api",
      "/checkout",
      "/orders",
      "/subscriptions",
      "/addresses",
      "/wallet",
      "/settings",
      "/notifications",
      "/auth",
      "/partner/apply",
      "/offline",
    ]);
  });

  describe("JSON-LD structured data & XSS safety", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("builds FoodEstablishment, MenuItem with INR price from paise, and BreadcrumbList", () => {
      const kitchen = buildKitchenJsonLd({
        name: "Annapurna Home Kitchen",
        description: "Fresh vegetarian lunch thalis.",
        url: "https://example.homefood.test/kitchens/annapurna",
        fssaiLicenseNumber: "12345678901234",
      });
      expect(kitchen["@type"]).toBe("FoodEstablishment");
      expect(kitchen["identifier"]).toEqual({
        "@type": "PropertyValue",
        propertyID: "FSSAI",
        value: "12345678901234",
      });

      const meal = buildMealJsonLd({
        name: "Dal Tadka Thali",
        description: "Homestyle yellow dal with rice and 3 rotis.",
        url: "https://example.homefood.test/meals/dal-tadka",
        pricePaise: 18050,
        isAvailable: true,
        dietaryType: "veg",
      });
      expect(meal["@type"]).toBe("MenuItem");
      expect(meal["offers"]).toEqual({
        "@type": "Offer",
        priceCurrency: "INR",
        price: "180.50",
        availability: "https://schema.org/InStock",
      });

      const breadcrumbs = buildBreadcrumbJsonLd([
        { name: "Home", url: "https://example.homefood.test/" },
        { name: "Kitchens", url: "https://example.homefood.test/kitchens" },
      ]);
      expect(breadcrumbs["@type"]).toBe("BreadcrumbList");

      const organization = buildOrganizationJsonLd({ siteUrl: "https://example.homefood.test" });
      expect(organization["@type"]).toBe("Organization");
      expect(organization["name"]).toBe(brandConfig.name);
      expect(organization["url"]).toBe("https://example.homefood.test/");
    });

    it("escapes <, >, and & inside JSON-LD serialization to block script-tag XSS", () => {
      const malicious = buildKitchenJsonLd({
        name: 'Evil Kitchen </script><script>alert("xss")</script>',
        description: "Test & verify <img src=x onerror=alert(1)>",
        url: "https://example.homefood.test/kitchens/test",
      });

      const serialized = serializeJsonLd(malicious);
      expect(serialized).not.toContain("</script>");
      expect(serialized).not.toContain("<script>");
      expect(serialized).toContain("\\u003c/script\\u003e");
      expect(serialized).toContain("\\u0026");

      // Escaped output remains valid parseable JSON.
      const reparsed = JSON.parse(serialized) as { name: string };
      expect(reparsed.name).toContain("</script>");
    });

    it("sets canonical, OG/Twitter images (blocking /kyc/ paths), and layout noindex on portals", async () => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
      vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

      const meta = await generateKitchenMetadata({
        params: Promise.resolve({ slug: "spice-hearth" }),
      });
      expect(meta.alternates?.canonical).toBe("https://foodxo.in/kitchens/spice-hearth");
      expect(meta.description).toContain("Pure Veg");
      expect(meta.description).toContain("Indiranagar");
      expect(meta.openGraph?.images).toEqual([
        expect.objectContaining({ url: "https://media.foodxo.in/kitchens/k-1/cover/cover.jpg" }),
      ]);

      expect(authLayoutMetadata.robots).toEqual({ index: false, follow: false });
      expect(chefLayoutMetadata.robots).toEqual({ index: false, follow: false });
      expect(adminLayoutMetadata.robots).toEqual({ index: false, follow: false });
    });
  });
});
