// tests/unit/seo-structured-data.test.ts
// Unit tests for Menu, FAQPage, and ItemList JSON-LD, localized SEO copy, and ISR sitemap output.

import { describe, expect, it, vi } from "vitest";

const { getCachedSitemapEntriesMock } = vi.hoisted(() => ({
  getCachedSitemapEntriesMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/cache/catalog-cache", () => ({
  getCachedSitemapEntries: getCachedSitemapEntriesMock,
}));

import sitemap from "@/app/sitemap";
import { brandConfig } from "@/config/brand";
import { buildLocalityHubCopy, buildTiffinHubCopy, slugifyCity } from "@/lib/seo/locality-seo-copy";
import { serializeJsonLd } from "@/lib/seo/structured-data";
import {
  buildFaqPageJsonLd,
  buildKitchenMenuJsonLd,
  buildLocalityItemListJsonLd,
} from "@/lib/seo/structured-data-hubs";
import { SUPPORT_FAQS } from "@/lib/seo/support-faqs";

describe("Extended JSON-LD builders & localized SEO hubs", () => {
  it("builds Menu JSON-LD with sections, INR formatted prices, and script-tag XSS safety", () => {
    const menuLd = buildKitchenMenuJsonLd({
      kitchenName: "Annapurna Rasoi </script>",
      kitchenUrl: "https://foodxo.in/kitchens/annapurna-rasoi",
      sections: [
        {
          name: "Lunch",
          items: [
            {
              name: "Dal Tadka Thali",
              description: "Served hot with 3 phulkas",
              pricePaise: 14900,
              isAvailable: true,
              dietaryType: "veg",
              imageUrl: "https://media.foodxo.in/kitchens/k1/dishes/thali.webp",
            },
            {
              name: "Private Doc Attempt",
              description: "Blocked /kyc/ path",
              pricePaise: 9900,
              isAvailable: false,
              imageUrl: "https://media.foodxo.in/kyc/secret/id.webp",
            },
          ],
        },
        { name: "Empty Slot", items: [] },
      ],
    });

    expect(menuLd["@type"]).toBe("Menu");
    const sections = menuLd["hasMenuSection"] as Array<{
      name: string;
      hasMenuItem: Array<Record<string, unknown>>;
    }>;
    expect(sections).toHaveLength(1);
    expect(sections[0]?.hasMenuItem[0]?.offers).toEqual({
      "@type": "Offer",
      priceCurrency: "INR",
      price: "149.00",
      availability: "https://schema.org/InStock",
    });
    expect(sections[0]?.hasMenuItem[1]?.image).toBeUndefined();

    const safeScript = serializeJsonLd(menuLd);
    expect(safeScript).not.toContain("</script>");
    expect(safeScript).toContain("\\u003c/script\\u003e");
  });

  it("builds FAQPage JSON-LD 1:1 from SUPPORT_FAQS and ItemList JSON-LD for localities", () => {
    const faqLd = buildFaqPageJsonLd(SUPPORT_FAQS);
    expect(faqLd["@type"]).toBe("FAQPage");
    const mainEntity = faqLd["mainEntity"] as Array<{
      name: string;
      acceptedAnswer: { text: string };
    }>;
    expect(mainEntity).toHaveLength(SUPPORT_FAQS.length);
    expect(mainEntity[0]?.name).toBe(SUPPORT_FAQS[0]?.question);
    expect(mainEntity[0]?.acceptedAnswer.text).toBe(SUPPORT_FAQS[0]?.answerText);

    const listLd = buildLocalityItemListJsonLd({
      name: "Home Kitchens in Indiranagar",
      description: "Verified local kitchens",
      url: "https://foodxo.in/localities/bengaluru/indiranagar",
      items: [
        { name: "Spice Hearth", url: "https://foodxo.in/kitchens/spice-hearth" },
        { name: "Maa Ki Rasoi", url: "https://foodxo.in/kitchens/maa-ki-rasoi" },
      ],
    });
    expect(listLd).not.toBeNull();
    expect(listLd?.["@type"]).toBe("ItemList");
    expect(listLd?.["numberOfItems"]).toBe(2);

    const singleListLd = buildLocalityItemListJsonLd({
      name: "Single Kitchen",
      description: "Only one kitchen",
      url: "https://foodxo.in/localities/bengaluru/indiranagar",
      items: [{ name: "Spice Hearth", url: "https://foodxo.in/kitchens/spice-hearth" }],
    });
    expect(singleListLd).toBeNull();
  });

  it("slugifies cities cleanly and generates locality & tiffin SEO copy using central brandConfig", () => {
    expect(slugifyCity("New Delhi")).toBe("new-delhi");
    expect(slugifyCity("Bengaluru")).toBe("bengaluru");
    expect(slugifyCity("   ")).toBe("india");

    const locCopy = buildLocalityHubCopy({
      localityName: "Indiranagar",
      cityName: "Bengaluru",
      kitchenCount: 4,
      pureVegCount: 2,
      tiffinKitchenCount: 3,
    });
    expect(locCopy.h1).toBe("Home-Cooked Food in Indiranagar, Bengaluru");
    expect(locCopy.metaDescription).toContain(brandConfig.name);

    const tiffinCopy = buildTiffinHubCopy({
      localityName: "Indiranagar",
      cityName: "Bengaluru",
      tiffinKitchenCount: 3,
      lowestPerMealPaise: 11500,
    });
    expect(tiffinCopy.h1).toBe("Daily Tiffin Service in Indiranagar, Bengaluru");
    expect(tiffinCopy.metaDescription).toContain("₹115/meal");
  });

  it("emits locality, tiffin, and kitchen entries in sitemap.xml via getCachedSitemapEntries", async () => {
    getCachedSitemapEntriesMock.mockResolvedValueOnce({
      kitchens: [{ slug: "spice-hearth", updatedAt: "2026-12-03T10:00:00Z" }],
      localities: [{ slug: "indiranagar", city: "Bengaluru", updatedAt: "2026-12-03T09:00:00Z" }],
    });

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/localities/bengaluru/indiranagar"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/tiffins/indiranagar"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/kitchens/spice-hearth"))).toBe(true);

    const hubEntry = entries.find((e) => e.url.endsWith("/localities/bengaluru/indiranagar"));
    const tiffinEntry = entries.find((e) => e.url.endsWith("/tiffins/indiranagar"));
    expect(hubEntry?.priority).toBe(0.85);
    expect(tiffinEntry?.priority).toBe(0.85);
  });
});
