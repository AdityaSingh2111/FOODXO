// tests/components/helpers/storefront-cart-fixtures.ts
// Shared DOM mocks and sample meal-schedule builders for marketplace-shell-and-cart component tests.
import { vi } from "vitest";

import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";
import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
export const LUNCH_ID = "22222222-2222-4222-8222-222222222222";
export const DINNER_ID = "22222222-2222-4222-8222-222222222288";
export const VEG_ID = "33333333-3333-4333-8333-333333333333";
export const EGG_ID = "33333333-3333-4333-8333-333333333344";
export const DINNER_ITEM_ID = "33333333-3333-4333-8333-333333333355";

export const TEST_LOCALITIES = [
  { id: "loc-1", slug: "indiranagar", name: "Indiranagar" },
  { id: "loc-2", slug: "koramangala", name: "Koramangala" },
] as const;

export function installCartTestDomMocks(matchesMobile: boolean): void {
  const noop = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: matchesMobile,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: vi.fn(() => true),
    })),
  });
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  Element.prototype.scrollIntoView = noop;
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = noop;
}

function makeDishItem(
  menuScheduleItemId: string,
  name: string,
  unitPricePaise: number,
  dietaryType: DietaryType
): ScheduleMenuItemView {
  return {
    menuScheduleItemId,
    name,
    description: "Small-batch home dish",
    portionDescription: "450g",
    dietaryType,
    allergenTags: [],
    unitPricePaise,
    packagingFeePaise: 1500,
    remainingPortions: 6,
    maxPerOrder: 4,
  };
}

export function buildSampleSchedules(): readonly KitchenScheduleView[] {
  const cutoff = new Date(Date.now() + 7_200_000).toISOString();
  const win = new Date(Date.now() + 10_800_000).toISOString();
  const base = {
    serviceDate: "2026-11-30",
    orderCutoffAt: cutoff,
    deliveryWindowStart: win,
    deliveryWindowEnd: win,
  };
  return [
    {
      ...base,
      id: LUNCH_ID,
      mealSlot: "lunch",
      items: [
        makeDishItem(VEG_ID, "Paneer Bhurji Thali", 22950, "veg"),
        makeDishItem(EGG_ID, "Anda Curry Bowl", 18000, "egg"),
      ],
    },
    {
      ...base,
      id: DINNER_ID,
      mealSlot: "dinner",
      items: [makeDishItem(DINNER_ITEM_ID, "Khichdi Kadhi Bowl", 16000, "veg")],
    },
  ];
}
