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
import {
  buildDishPhotoAlt,
  buildKitchenCoverAlt,
  buildWorkspacePhotoAlt,
} from "@/lib/seo/alt-text";
import { buildKitchensDirectoryMetadata, buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildKitchenJsonLd,
  buildMealJsonLd,
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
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

    const longTitleMeta = buildPageMetadata({
      title: "Home-Cooked Food in Greater Kailash Part 2, New Delhi",
      description:
        "Order fresh homemade meals and daily tiffins from verified home kitchens with flexible skip credits, clean packaging, and fast neighbourhood delivery every single day.",
      canonicalPath: "/localities/new-delhi/greater-kailash-2",
    });
    expect(String(longTitleMeta.title).length).toBeLessThanOrEqual(60);
    expect(String(longTitleMeta.description).length).toBeLessThanOrEqual(155);

    const cleanDir = buildKitchensDirectoryMetadata({});
    expect(cleanDir.robots).toBeUndefined();
    expect(cleanDir.alternates?.canonical).toBe("https://example.homefood.test/kitchens");

    const filterDir = buildKitchensDirectoryMetadata({ tiffin: "1", show: "30" });
    expect(filterDir.robots).toEqual({ index: false, follow: true });
    expect(filterDir.alternates?.canonical).toBe("https://example.homefood.test/kitchens");

    const searchDir = buildKitchensDirectoryMetadata({ q: "dal" });
    expect(searchDir.robots).toEqual({ index: false, follow: false });
  });

  it("generates robots.txt blocking internal paths while keeping linked noindex routes crawlable", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.homefood.test");
    const config = robots();

    expect(config.sitemap).toBe("https://example.homefood.test/sitemap.xml");
    expect(config.host).toBe("https://example.homefood.test");
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rules?.allow).toBe("/");
    expect(rules?.disallow).toEqual([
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
    ]);
    expect(rules?.disallow).not.toContain("/auth");
    expect(rules?.disallow).not.toContain("/orders");
    expect(rules?.disallow).not.toContain("/subscriptions");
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
      expect(organization["@id"]).toBe("https://example.homefood.test/#organization");
      expect(organization["name"]).toBe(brandConfig.name);
      expect(organization["url"]).toBe("https://example.homefood.test/");
      expect(organization["logo"]).toEqual({
        "@type": "ImageObject",
        url: "https://example.homefood.test/icons/icon-512.png",
        width: 512,
        height: 512,
      });

      const website = buildWebsiteJsonLd({ siteUrl: "https://example.homefood.test" });
      expect(website["@type"]).toBe("WebSite");
      expect(website["@id"]).toBe("https://example.homefood.test/#website");
      expect(website["publisher"]).toEqual({
        "@id": "https://example.homefood.test/#organization",
      });

      expect(
        buildKitchenCoverAlt({
          kitchenName: "Annapurna",
          localityName: "Indiranagar",
          isPureVeg: true,
        })
      ).toBe("Annapurna — Pure Veg homestyle kitchen in Indiranagar");
      expect(
        buildDishPhotoAlt({
          dishName: "Dal Tadka",
          dietaryType: "veg",
          mealSlot: "lunch",
          kitchenName: "Annapurna",
        })
      ).toBe("Dal Tadka — vegetarian lunch dish by Annapurna");
      expect(buildWorkspacePhotoAlt("Annapurna")).toBe("Annapurna verified home kitchen workspace");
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
