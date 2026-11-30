// tests/components/helpers/veg-mode-fixtures.ts
// Shared fixtures for Pure Veg Mode, 7-day everyday menus, and 3-slot prep sheet component tests.

import type { DailyPrepSheetView } from "@/features/chef/daily-prep-sheet";
import type { PartnerLocalityOption } from "@/features/partner/types";
import type { TiffinPlanCardItem } from "@/features/subscriptions/types";

export const FULL_WEEK_MENU = {
  mon: "Rajma Chawal & Raita",
  tue: "Kadhi Pakora & Rice",
  wed: "Dal Makhani & Phulkas",
  thu: "Chole Masala & Rice",
  fri: "Palak Paneer Thali",
  sat: "Veg Biryani & Salan",
  sun: "Sunday Special Paneer Masala",
};

function makePlan(
  overrides: Partial<TiffinPlanCardItem> & Pick<TiffinPlanCardItem, "id" | "name" | "mealSlot">
): TiffinPlanCardItem {
  return {
    kitchenId: "22222222-2222-4222-8222-222222222222",
    planType: "weekly_6d",
    dietaryType: "veg",
    serviceDays: "everyday",
    maxSkips: 2,
    mealCredits: 7,
    pricePaise: 91000,
    cutoffTimeIst: "09:00:00",
    weeklyMenu: FULL_WEEK_MENU,
    ...overrides,
  };
}

export const THREE_SLOT_PLANS: readonly TiffinPlanCardItem[] = [
  makePlan({
    id: "11111111-1111-4111-8111-111111111101",
    name: "Weekly Everyday Breakfast Tiffin",
    mealSlot: "breakfast",
    pricePaise: 59500,
    cutoffTimeIst: "20:00:00",
    weeklyMenu: { ...FULL_WEEK_MENU, mon: "Kanda Poha & Chai" },
  }),
  makePlan({
    id: "11111111-1111-4111-8111-111111111102",
    name: "Weekly 7-Day Everyday Lunch Tiffin",
    mealSlot: "lunch",
  }),
  makePlan({
    id: "11111111-1111-4111-8111-111111111103",
    name: "Mon-Sat Comfort Dinner Tiffin",
    mealSlot: "dinner",
    serviceDays: "weekdays_6d",
    mealCredits: 6,
    pricePaise: 84000,
    cutoffTimeIst: "16:00:00",
  }),
];

const EMPTY_KPI = { totalToCook: 1, tiffinSubscribers: 1, singlePreOrders: 0, skippedToday: 0 };

export const THREE_SLOT_PREP_VIEW: DailyPrepSheetView = {
  kitchenName: "Tiffin Ghar Kitchen",
  serviceDate: "2026-11-30",
  todayIst: "2026-11-30",
  tomorrowIst: "2026-12-01",
  breakfast: {
    slot: "breakfast",
    kpis: { totalToCook: 2, tiffinSubscribers: 2, singlePreOrders: 0, skippedToday: 0 },
    aggregatedItems: [{ key: "bf-1", kind: "tiffin", label: "Kanda Poha Tray", quantity: 2 }],
    subscriberMeals: [],
    singleOrders: [],
  },
  lunch: {
    slot: "lunch",
    kpis: EMPTY_KPI,
    aggregatedItems: [],
    subscriberMeals: [],
    singleOrders: [],
  },
  dinner: {
    slot: "dinner",
    kpis: EMPTY_KPI,
    aggregatedItems: [],
    subscriberMeals: [],
    singleOrders: [],
  },
};

export const DEMO_LOCALITIES: readonly PartnerLocalityOption[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Central",
    city: "Noida",
    slug: "central-demo",
  },
];
