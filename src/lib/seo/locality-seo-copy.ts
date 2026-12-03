// src/lib/seo/locality-seo-copy.ts
// Deterministic city slugifier and database-driven localized SEO copy for neighbourhood and tiffin hubs.
import { brandConfig } from "@/config/brand";
import { SLOT_GOVERNANCE_RULES } from "@/config/policies";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { FaqJsonLdItem } from "@/lib/seo/structured-data-hubs";

/** Normalizes any locality city label into an ASCII hyphenated URL segment (e.g. `"bengaluru"`). */
export function slugifyCity(city: string): string {
  const normalized = city
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "india";
}

export interface LocalityHubCopy {
  readonly h1: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly heroLead: string;
  readonly highlights: readonly string[];
  readonly faqs: readonly FaqJsonLdItem[];
}

export interface TiffinHubCopy {
  readonly h1: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly heroLead: string;
  readonly highlights: readonly string[];
  readonly faqs: readonly FaqJsonLdItem[];
}

/** Builds structured neighbourhood editorial metadata and visible highlights without hardcoded locality names. */
export function buildLocalityHubCopy(input: {
  readonly localityName: string;
  readonly cityName: string;
  readonly kitchenCount: number;
  readonly pureVegCount: number;
  readonly tiffinKitchenCount: number;
}): LocalityHubCopy {
  const { localityName, cityName, kitchenCount, pureVegCount, tiffinKitchenCount } = input;
  const kitchenPhrase =
    kitchenCount > 0
      ? `${kitchenCount} FSSAI-verified home ${kitchenCount === 1 ? "kitchen" : "kitchens"}`
      : "Verified home chefs";

  return {
    h1: `Home-Cooked Food in ${localityName}, ${cityName}`,
    metaTitle: `Home-Cooked Food in ${localityName}, ${cityName}`,
    metaDescription: `Order fresh homemade meals and daily tiffins from ${kitchenPhrase} in ${localityName}, ${cityName} on ${brandConfig.name}.`,
    heroLead:
      kitchenCount > 0
        ? `Explore ${kitchenPhrase} cooking small-batch breakfast, lunch, and dinner fresh to order in ${localityName}, ${cityName}.`
        : `${brandConfig.name} is expanding home-cooked meal delivery across ${localityName}, ${cityName}. Browse nearby home chefs and request new kitchens in your area.`,
    highlights: [
      pureVegCount > 0
        ? `${pureVegCount} 100% Pure Veg home ${pureVegCount === 1 ? "kitchen" : "kitchens"} with dedicated vegetarian prep.`
        : `Every partner kitchen holds verified FSSAI registration and clean packaging standards.`,
      tiffinKitchenCount > 0
        ? `${tiffinKitchenCount} ${tiffinKitchenCount === 1 ? "kitchen offers" : "kitchens offer"} weekly and monthly tiffin subscriptions with flexible meal skips.`
        : `Single-slot pre-order cut-offs keep meals freshly cooked rather than sitting on shelves.`,
      `Cut-off schedule: ${SLOT_GOVERNANCE_RULES.map((r) => `${r.label} (${r.deliveryWindowIst})`).join(" · ")}.`,
    ],
    faqs: [
      {
        question: `How does home-cooked food ordering work in ${localityName}?`,
        answerText: `Pick an FSSAI-verified home kitchen in ${localityName}, add dishes for an upcoming breakfast, lunch, or dinner slot before the IST cut-off closes, and get fresh meals delivered hot during that window.`,
      },
      {
        question: `Are kitchens in ${localityName}, ${cityName} FSSAI registered?`,
        answerText: `Yes. Every home kitchen approved on ${brandConfig.name} submits a 14-digit FSSAI registration, kitchen verification photos, and dietary declarations before listing.`,
      },
    ],
  };
}

/** Builds structured daily-tiffin neighbourhood SEO metadata, pricing callouts, and FAQs. */
export function buildTiffinHubCopy(input: {
  readonly localityName: string;
  readonly cityName: string;
  readonly tiffinKitchenCount: number;
  readonly lowestPerMealPaise: number | null;
}): TiffinHubCopy {
  const { localityName, cityName, tiffinKitchenCount, lowestPerMealPaise } = input;
  const priceSnippet =
    lowestPerMealPaise && lowestPerMealPaise > 0
      ? ` starting from ${formatInrFromPaise(lowestPerMealPaise)}/meal`
      : "";

  return {
    h1: `Daily Tiffin Service in ${localityName}, ${cityName}`,
    metaTitle: `Daily Tiffin Service in ${localityName}, ${cityName}`,
    metaDescription: `Subscribe to homemade lunch and dinner tiffin plans in ${localityName}, ${cityName}${priceSnippet}. Verified kitchens with flexible meal skips on ${brandConfig.name}.`,
    heroLead:
      tiffinKitchenCount > 0
        ? `Compare ${tiffinKitchenCount} homestyle tiffin ${tiffinKitchenCount === 1 ? "kitchen" : "kitchens"} in ${localityName}${priceSnippet}, with trial, 6-day weekly, and monthly plans.`
        : `Looking for a reliable daily homemade dabba in ${localityName}, ${cityName}? View active kitchens and upcoming tiffin availability across ${cityName}.`,
    highlights: [
      `Flexible trial (3-day), weekly (6-day), and monthly (24-day) homemade tiffin schedules.`,
      `Skip unwanted lunch or dinner deliveries before IST cut-offs without losing paid credits.`,
      `Hygienic leak-proof packaging from verified neighbourhood chefs in ${localityName}.`,
    ],
    faqs: [
      {
        question: `Can I skip a meal in my ${localityName} tiffin subscription?`,
        answerText: `Yes. You can skip upcoming lunch or dinner deliveries from My Tiffins before each slot's IST cut-off, and unused credits automatically extend your plan calendar.`,
      },
      {
        question: `What is included in a daily tiffin in ${localityName}?`,
        answerText: `Each kitchen publishes a rotating weekly menu featuring fresh dal, sabzi, phulkas/rice, and seasonal accompaniments. Check individual kitchen storefronts for exact Mon–Sun menus and prices.`,
      },
    ],
  };
}
