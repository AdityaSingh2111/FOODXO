// src/lib/seo/locality-seo-copy.ts
// Deterministic city slugifier and database-driven localized SEO copy for neighbourhood and tiffin hubs.
import { brandConfig } from "@/config/brand";
import { SLOT_GOVERNANCE_RULES } from "@/config/policies";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { LocalityMergedEnrichment } from "@/lib/seo/locality-enrichment";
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

function formatSlotCoverageLabel(enrichment?: LocalityMergedEnrichment): string {
  const slots = enrichment?.signals.availablePlanSlots ?? [];
  if (slots.length === 0) return "lunch and dinner";
  const labels = slots.map((slot) =>
    slot === "breakfast" ? "breakfast" : slot === "lunch" ? "lunch" : "dinner"
  );
  if (labels.length === 1) return labels[0] ?? "lunch";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels[0]}, ${labels[1]}, and ${labels[2]}`;
}

/** Builds structured neighbourhood editorial metadata and visible highlights without hardcoded locality names. */
export function buildLocalityHubCopy(input: {
  readonly localityName: string;
  readonly cityName: string;
  readonly kitchenCount: number;
  readonly pureVegCount: number;
  readonly tiffinKitchenCount: number;
  readonly enrichment?: LocalityMergedEnrichment;
}): LocalityHubCopy {
  const { localityName, cityName, kitchenCount, pureVegCount, tiffinKitchenCount, enrichment } =
    input;
  const kitchenPhrase =
    kitchenCount > 0
      ? `${kitchenCount} FSSAI-verified home ${kitchenCount === 1 ? "kitchen" : "kitchens"}`
      : "Verified home chefs";

  const pincodePhrase =
    enrichment && enrichment.signals.pincodes.length > 0
      ? ` across PIN ${enrichment.signals.pincodes.slice(0, 3).join(", ")}`
      : "";
  const landmarkPhrase =
    enrichment?.meta && enrichment.meta.landmarks.length > 0
      ? ` including ${enrichment.meta.landmarks.slice(0, 2).join(" and ")}`
      : "";
  const dishFaqExtra =
    enrichment && enrichment.signals.popularDishes.length > 0
      ? ` Popular local dishes include ${enrichment.signals.popularDishes.slice(0, 4).join(", ")}.`
      : "";

  const highlights: string[] = [
    pureVegCount > 0
      ? `${pureVegCount} 100% Pure Veg home ${pureVegCount === 1 ? "kitchen" : "kitchens"} with dedicated vegetarian prep.`
      : `Every partner kitchen holds verified FSSAI registration and clean packaging standards.`,
    tiffinKitchenCount > 0
      ? `${tiffinKitchenCount} ${tiffinKitchenCount === 1 ? "kitchen offers" : "kitchens offer"} daily and weekly tiffins${enrichment?.priceRangeLabel ? ` (${enrichment.priceRangeLabel})` : ""} with flexible meal skips.`
      : `Single-slot pre-order cut-offs keep meals freshly cooked rather than sitting on shelves.`,
    enrichment?.pincodesSummary
      ? `${enrichment.pincodesSummary} · Cut-offs: ${SLOT_GOVERNANCE_RULES.map((r) => `${r.label} (${r.deliveryWindowIst})`).join(" · ")}.`
      : `Cut-off schedule: ${SLOT_GOVERNANCE_RULES.map((r) => `${r.label} (${r.deliveryWindowIst})`).join(" · ")}.`,
  ];

  return {
    h1: `Home-Cooked Food in ${localityName}, ${cityName}`,
    metaTitle: `Home-Cooked Food in ${localityName}, ${cityName}`,
    metaDescription: `Order fresh homemade meals and daily tiffins from ${kitchenPhrase} in ${localityName}, ${cityName}${pincodePhrase} on ${brandConfig.name}.`,
    heroLead:
      kitchenCount > 0
        ? `Explore ${kitchenPhrase} cooking small-batch breakfast, lunch, and dinner fresh to order in ${localityName}, ${cityName}${pincodePhrase}${landmarkPhrase}.${enrichment?.popularDishesSummary ? ` ${enrichment.popularDishesSummary}.` : ""}`
        : `${brandConfig.name} is expanding home-cooked meal delivery across ${localityName}, ${cityName}. Browse nearby home chefs and partner kitchens in your area.`,
    highlights,
    faqs: [
      {
        question: `How does home-cooked food ordering work in ${localityName}?`,
        answerText: `Pick an FSSAI-verified home kitchen in ${localityName}, add dishes for an upcoming breakfast, lunch, or dinner slot before the IST cut-off closes, and get fresh meals delivered hot during that window.${dishFaqExtra}`,
      },
      {
        question: `Are kitchens in ${localityName}, ${cityName} FSSAI registered?`,
        answerText: `Yes. Every home kitchen approved on ${brandConfig.name} submits a 14-digit FSSAI registration, kitchen verification photos, and dietary declarations before listing.`,
      },
      ...(enrichment && enrichment.signals.pincodes.length > 0
        ? [
            {
              question: `Which PIN codes are covered for ${localityName} home delivery?`,
              answerText: `Verified ${localityName}, ${cityName} partner kitchens serve ${enrichment.signals.pincodes.join(", ")} with pre-booked slot delivery windows.${enrichment.meta?.neighbourhoodNote ? ` ${enrichment.meta.neighbourhoodNote}` : ""}`,
            },
          ]
        : []),
    ],
  };
}

/** Builds structured daily-tiffin neighbourhood SEO metadata, cadence pricing callouts, and FAQs. */
export function buildTiffinHubCopy(input: {
  readonly localityName: string;
  readonly cityName: string;
  readonly tiffinKitchenCount: number;
  readonly lowestPerMealPaise: number | null;
  readonly enrichment?: LocalityMergedEnrichment;
}): TiffinHubCopy {
  const { localityName, cityName, tiffinKitchenCount, lowestPerMealPaise, enrichment } = input;
  const priceRangeSnippet = enrichment?.priceRangeLabel
    ? ` (${enrichment.priceRangeLabel})`
    : lowestPerMealPaise && lowestPerMealPaise > 0
      ? ` starting from ${formatInrFromPaise(lowestPerMealPaise)}/meal`
      : "";
  const slotsLabel = formatSlotCoverageLabel(enrichment);
  const pincodeText =
    enrichment && enrichment.signals.pincodes.length > 0
      ? ` across PIN ${enrichment.signals.pincodes.slice(0, 3).join(", ")}`
      : "";

  return {
    h1: `Daily Tiffin Service in ${localityName}, ${cityName}`,
    metaTitle: `Daily Tiffin Service in ${localityName}, ${cityName}`,
    metaDescription: `Subscribe to homemade ${slotsLabel} tiffin plans in ${localityName}, ${cityName}${priceRangeSnippet}. Flexible meal skips on ${brandConfig.name}.`,
    heroLead:
      tiffinKitchenCount > 0
        ? `Compare ${tiffinKitchenCount} recurring dabba ${tiffinKitchenCount === 1 ? "kitchen" : "kitchens"} serving ${localityName}${pincodeText}${priceRangeSnippet} across 3-day trial, 6-day weekly, and 24-day monthly schedules.`
        : `Looking for a reliable daily homemade dabba in ${localityName}, ${cityName}? View active nearby kitchens and upcoming tiffin plans across ${cityName}.`,
    highlights: [
      `Flexible trial (3-day), weekly (6-day), and monthly (24-day) homemade tiffin schedules${priceRangeSnippet ? ` — ${priceRangeSnippet.trim()}` : ""}.`,
      `Skip unwanted ${slotsLabel} deliveries before IST cut-offs; skipped meals auto-extend your plan.`,
      enrichment?.pincodesSummary
        ? `${enrichment.pincodesSummary} · Fresh leak-proof dabba delivery in ${localityName}.`
        : `Hygienic leak-proof packaging from verified neighbourhood chefs in ${localityName}.`,
    ],
    faqs: [
      {
        question: `Can I skip a meal in my ${localityName} tiffin subscription?`,
        answerText: `Yes. You can skip upcoming ${slotsLabel} deliveries from My Tiffins before each slot's IST cut-off, and unused credits automatically extend your plan calendar.`,
      },
      {
        question: `What is included in a daily tiffin in ${localityName}?`,
        answerText: `Each kitchen publishes a rotating weekly menu featuring fresh dal, sabzi, phulkas or rice, and seasonal accompaniments.${enrichment?.popularDishesSummary ? ` ${enrichment.popularDishesSummary}.` : ""} Check individual kitchen storefronts for exact Mon–Sun menus and prices.`,
      },
    ],
  };
}

/** Builds structured city-wide daily tiffin metadata and editorial copy for `/tiffins/[city]`. */
export function buildCityTiffinHubCopy(input: {
  readonly cityName: string;
  readonly tiffinKitchenCount: number;
  readonly localityCount: number;
  readonly lowestPerMealPaise: number | null;
  readonly enrichment?: LocalityMergedEnrichment;
}): TiffinHubCopy {
  const { cityName, tiffinKitchenCount, localityCount, lowestPerMealPaise, enrichment } = input;
  const priceSnippet = enrichment?.priceRangeLabel
    ? ` (${enrichment.priceRangeLabel})`
    : lowestPerMealPaise && lowestPerMealPaise > 0
      ? ` starting from ${formatInrFromPaise(lowestPerMealPaise)}/meal`
      : "";
  const slotsLabel = formatSlotCoverageLabel(enrichment);

  return {
    h1: `Daily Tiffin Service in ${cityName}`,
    metaTitle: `Daily Tiffin Service in ${cityName}`,
    metaDescription: `Compare FSSAI-verified homemade ${slotsLabel} tiffins across ${localityCount} ${localityCount === 1 ? "neighbourhood" : "neighbourhoods"} in ${cityName}${priceSnippet} on ${brandConfig.name}.`,
    heroLead:
      tiffinKitchenCount > 0
        ? `Subscribe to fresh, homestyle dabbas from ${tiffinKitchenCount} active tiffin ${tiffinKitchenCount === 1 ? "kitchen" : "kitchens"} across ${cityName}${priceSnippet} with trial, weekly, and monthly meal plans.`
        : `Explore upcoming home chef tiffin subscriptions across ${cityName} on ${brandConfig.name}.`,
    highlights: [
      `Covers ${localityCount} active ${localityCount === 1 ? "neighbourhood" : "neighbourhoods"} across ${cityName} with FSSAI-verified kitchens.`,
      `Choose 3-day trial, 6-day weekly, or 24-day monthly schedules across ${slotsLabel} slots.`,
      `Pause or skip upcoming meals before IST slot cut-offs with automatic credit rollover.`,
    ],
    faqs: [
      {
        question: `How much does a daily homemade tiffin cost in ${cityName}?`,
        answerText:
          lowestPerMealPaise && lowestPerMealPaise > 0
            ? `Active ${cityName} home chef tiffin plans start from ${formatInrFromPaise(lowestPerMealPaise)} per meal depending on trial, weekly, or monthly cadence and thali customisation.`
            : `Tiffin pricing across ${cityName} varies by kitchen, meal slot, and trial, weekly, or monthly cadence.`,
      },
      {
        question: `How do skips and delivery timings work for ${cityName} tiffins?`,
        answerText: `Manage skips directly inside My Tiffins before the meal slot IST cut-off closes. Each skipped meal rolls forward so no paid meal credit is lost.`,
      },
    ],
  };
}
