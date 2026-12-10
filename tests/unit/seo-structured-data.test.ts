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

import { buildKitchenStorefrontJsonLd } from "@/app/kitchens/[slug]/kitchen-jsonld";
import sitemap from "@/app/sitemap";
import { brandConfig } from "@/config/brand";
import { buildLocalityHubCopy, buildTiffinHubCopy, slugifyCity } from "@/lib/seo/locality-seo-copy";
import {
  buildAboutPageJsonLd,
  buildContactPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import {
  buildFaqPageJsonLd,
  buildKitchenMenuJsonLd,
  buildLocalityItemListJsonLd,
  buildTiffinPlansJsonLd,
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

  it("emits locality, tiffin, city, and kitchen entries in sitemap.xml and omits zero-supply hubs", async () => {
    getCachedSitemapEntriesMock.mockResolvedValueOnce({
      kitchens: [{ slug: "spice-hearth", updatedAt: "2026-12-03T10:00:00Z" }],
      localities: [
        {
          slug: "indiranagar",
          city: "Bengaluru",
          updatedAt: "2026-12-03T09:00:00Z",
          kitchenCount: 2,
          tiffinKitchenCount: 1,
        },
        {
          slug: "whitefield",
          city: "Bengaluru",
          updatedAt: "2026-12-03T09:00:00Z",
          kitchenCount: 1,
          tiffinKitchenCount: 0,
        },
        {
          slug: "banjara-hills",
          city: "Hyderabad",
          updatedAt: "2026-12-03T09:00:00Z",
          kitchenCount: 0,
          tiffinKitchenCount: 0,
        },
      ],
    });

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/localities"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/about"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/contact"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/shipping-policy"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/localities/bengaluru"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/tiffins/bengaluru"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/localities/bengaluru/indiranagar"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/tiffins/bengaluru/indiranagar"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/localities/bengaluru/whitefield"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/tiffins/bengaluru/whitefield"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/localities/hyderabad"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/tiffins/hyderabad"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/localities/hyderabad/banjara-hills"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/kitchens/spice-hearth"))).toBe(true);

    const hubEntry = entries.find((e) => e.url.endsWith("/localities/bengaluru/indiranagar"));
    const tiffinEntry = entries.find((e) => e.url.endsWith("/tiffins/bengaluru/indiranagar"));
    expect(hubEntry?.priority).toBe(0.85);
    expect(tiffinEntry?.priority).toBe(0.85);

    getCachedSitemapEntriesMock.mockResolvedValueOnce({
      kitchens: [],
      localities: [],
    });
    const emptyEntries = await sitemap();
    const emptyUrls = emptyEntries.map((e) => e.url);
    expect(emptyUrls.some((u) => u.endsWith("/localities"))).toBe(false);
    expect(emptyUrls.some((u) => u.endsWith("/about"))).toBe(true);
    expect(emptyUrls.some((u) => u.endsWith("/contact"))).toBe(true);
    expect(emptyUrls.some((u) => u.endsWith("/shipping-policy"))).toBe(true);
  });

  it("builds AboutPage and ContactPage JSON-LD linked to #organization", () => {
    const aboutLd = buildAboutPageJsonLd({ siteUrl: "https://foodxo.in" });
    expect(aboutLd).toMatchObject({
      "@type": "AboutPage",
      url: "https://foodxo.in/about",
      about: { "@id": "https://foodxo.in/#organization" },
    });

    const contactLd = buildContactPageJsonLd({ siteUrl: "https://foodxo.in" });
    expect(contactLd).toMatchObject({
      "@type": "ContactPage",
      url: "https://foodxo.in/contact",
      mainEntity: {
        "@type": "Organization",
        "@id": "https://foodxo.in/#organization",
      },
    });
  });

  it("builds linked FoodEstablishment, Menu, 5-level BreadcrumbList, and Product tiffin JSON-LD without GPS/street leaks", () => {
    const tiffinProducts = buildTiffinPlansJsonLd({
      kitchenName: "Annapurna Rasoi",
      kitchenUrl: "https://foodxo.in/kitchens/annapurna-rasoi",
      plans: [
        {
          id: "plan-1",
          name: "Mon–Sat Lunch Tiffin",
          mealSlot: "lunch",
          mealCredits: 24,
          pricePaise: 288000,
          serviceDays: "weekdays_6d",
        },
      ],
    });
    expect(tiffinProducts).toHaveLength(1);
    expect(tiffinProducts[0]).toMatchObject({
      "@type": "Product",
      name: "Mon–Sat Lunch Tiffin",
      offers: {
        "@type": "Offer",
        priceCurrency: "INR",
        price: "2880.00",
        availability: "https://schema.org/InStock",
      },
    });

    const { itemsJsonLd } = buildKitchenStorefrontJsonLd({
      baseUrl: "https://foodxo.in",
      kitchenSlug: "annapurna-rasoi",
      kitchenName: "Annapurna Rasoi",
      description: "Homestyle North Indian lunches.",
      localityName: "Dwarka",
      localitySlug: "dwarka",
      cityName: "New Delhi",
      stateName: "Delhi",
      fssaiNumber: "12345678901234",
      coverImageUrl: "https://media.foodxo.in/kitchens/k1/cover.webp",
      firstDishPhotoUrl: null,
      avgRating: 4.8,
      reviewCount: 24,
      schedules: [
        {
          id: "sched-1",
          serviceDate: "2026-12-08",
          mealSlot: "lunch",
          orderCutoffAt: "2099-12-08T04:00:00Z",
          deliveryWindowStart: "2099-12-08T06:30:00Z",
          deliveryWindowEnd: "2099-12-08T08:00:00Z",
          items: [
            {
              menuScheduleItemId: "msi-1",
              name: "Dal Tadka Thali",
              description: "Dal with 3 phulkas",
              portionDescription: "450g",
              dietaryType: "veg",
              allergenTags: [],
              unitPricePaise: 15000,
              packagingFeePaise: 0,
              remainingPortions: 10,
              maxPerOrder: 4,
              photoUrl: null,
            },
          ],
        },
      ],
      tiffinPlans: [
        {
          id: "plan-1",
          kitchenId: "k1",
          name: "Mon–Sat Lunch Tiffin",
          planType: "monthly_24d",
          mealSlot: "lunch",
          dietaryType: "veg",
          serviceDays: "weekdays_6d",
          maxSkips: 2,
          mealCredits: 24,
          pricePaise: 288000,
          cutoffTimeIst: "09:00:00",
          weeklyMenu: {
            mon: "Rajma Chawal",
            tue: "Kadhi Rice",
            wed: "Dal Tadka",
            thu: "Chole Rice",
            fri: "Palak Paneer",
            sat: "Veg Pulao",
          },
        },
      ],
    });

    const parsed = itemsJsonLd.map((raw) => JSON.parse(raw) as Record<string, unknown>);
    const establishment = parsed.find((item) => item["@type"] === "FoodEstablishment");
    const breadcrumbs = parsed.find((item) => item["@type"] === "BreadcrumbList");
    const menu = parsed.find((item) => item["@type"] === "Menu");
    const product = parsed.find((item) => item["@type"] === "Product");

    expect(establishment).toMatchObject({
      "@id": "https://foodxo.in/kitchens/annapurna-rasoi#kitchen",
      priceRange: "₹120–₹150",
      hasMenu: { "@id": "https://foodxo.in/kitchens/annapurna-rasoi#menu" },
      address: {
        "@type": "PostalAddress",
        addressLocality: "Dwarka",
        addressRegion: "Delhi",
        addressCountry: "IN",
      },
    });
    expect(establishment?.["geo"]).toBeUndefined();
    expect(menu?.["@id"]).toBe("https://foodxo.in/kitchens/annapurna-rasoi#menu");
    expect(product?.["name"]).toBe("Mon–Sat Lunch Tiffin");
    const crumbs = breadcrumbs?.["itemListElement"] as Array<{ name: string; item: string }>;
    expect(crumbs.map((c) => c.name)).toEqual([
      "Home",
      "Kitchens",
      "New Delhi",
      "Dwarka",
      "Annapurna Rasoi",
    ]);
    expect(crumbs[2]?.item).toBe("https://foodxo.in/localities/new-delhi");
    expect(crumbs[3]?.item).toBe("https://foodxo.in/localities/new-delhi/dwarka");
  });
});
