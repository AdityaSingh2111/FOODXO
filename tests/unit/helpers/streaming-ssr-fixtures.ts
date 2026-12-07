// tests/unit/helpers/streaming-ssr-fixtures.ts
// Reusable storefront and locality fixtures for non-blocking SSR streaming tests.

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export const STREAMING_SAMPLE_LOCALITY = {
  id: "loc-1",
  slug: "dwarka",
  name: "Dwarka",
  city: "New Delhi",
  state_name: "Delhi",
  pincodes: ["110075"],
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

export const STREAMING_SAMPLE_KITCHEN = {
  id: "kitchen-1",
  slug: "annapurna-rasoi",
  displayName: "Annapurna Rasoi",
  description: "Homestyle North Indian lunches.",
  localityId: "loc-1",
  localityName: "Dwarka",
  isAcceptingOrders: true,
  fssaiNumber: "12345678901234",
  distanceKm: null,
  nextSlotLabel: "lunch",
  nextCutoffAt: "2099-12-04T06:30:00Z",
  openSlots: ["lunch"],
  coverImageUrl: null,
  isPureVeg: true,
  isVerifiedChef: true,
  dietaryTypes: ["veg"],
  hasTiffinPlans: false,
  lowestPerMealPaise: 14900,
  weeklyMenuPreview: null,
  searchableDishes: ["Dal Tadka"],
  avgRating: 4.8,
  reviewCount: 24,
  reliabilityScore: 98,
  latitude: null,
  longitude: null,
  deliveryRadiusKm: 5,
  updatedAt: "2026-12-04T00:00:00Z",
};

export function makeKitchenStorefrontFixture() {
  return {
    kitchen: {
      id: "kitchen-1",
      owner_profile_id: "chef-1",
      locality_id: "loc-1",
      slug: "annapurna-rasoi",
      display_name: "Annapurna Rasoi",
      description: "Homestyle North Indian lunches.",
      fssai_number: "12345678901234",
      status: "approved",
      is_accepting_orders: true,
      is_pure_veg: true,
      is_verified_chef: true,
      delivery_radius_km: 5,
      commission_bps: 1500,
      latitude: null,
      longitude: null,
      cover_image_url: null,
      avg_rating: 4.8,
      review_count: 24,
      reliability_score: 98,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-04T00:00:00Z",
    },
    schedules: [],
    tiffinPlans: [
      {
        id: "plan-ssr-1",
        kitchenId: "kitchen-1",
        name: "Weekly 6-Meal Lunch Tiffin",
        planType: "weekly_6d" as const,
        mealSlot: "lunch" as const,
        dietaryType: "veg" as const,
        serviceDays: "weekdays_6d" as const,
        maxSkips: 2,
        mealCredits: 6,
        pricePaise: 72000,
        cutoffTimeIst: "09:00:00",
        weeklyMenu: { mon: "Rajma Chawal & Raita", tue: "Kadhi Pakora & Rice" },
      },
    ],
    recentReviews: [],
  };
}
