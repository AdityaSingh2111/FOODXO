// tests/unit/reorder-service.test.ts
// Unit tests for 1-tap reorder live stock clamping, sold-out item alerts, and chef vacation blocking.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock, repoMocks } = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  repoMocks: {
    getOrderByIdWithItems: vi.fn(),
    getApprovedKitchenById: vi.fn(),
    listPublishedSchedulesWithItemsByKitchen: vi.fn(),
    isKitchenOnVacationDateRepo: vi.fn(),
    listCustomerOrderSummaries: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/auth/session", () => ({ getOptionalSessionUser: vi.fn() }));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/server/data/repositories", () => repoMocks);

import { buildVerifiedReorderCart } from "@/server/domains/orders/reorder.service";

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const SCHED_ID = "44444444-4444-4444-8444-444444444444";
const ITEM_ID = "55555555-5555-4555-8555-555555555555";
const MENU_ITEM_ID = "66666666-6666-4666-8666-666666666666";

describe("1-tap reorder live stock and chef vacation verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: "cust-new", roles: ["customer"], aal: "aal1" });
  });

  it("blocks reorder when all candidate open schedules fall on chef vacation dates", async () => {
    repoMocks.getOrderByIdWithItems.mockResolvedValue({
      id: ORDER_ID,
      customer_id: "cust-new",
      kitchen_id: KITCHEN_ID,
      order_items: [{ menu_item_id: MENU_ITEM_ID, item_name_snapshot: "Dal", quantity: 1 }],
    });
    repoMocks.getApprovedKitchenById.mockResolvedValue({
      id: KITCHEN_ID,
      slug: "annapurna-rasoi",
      display_name: "Annapurna Rasoi",
      is_accepting_orders: true,
    });
    repoMocks.listPublishedSchedulesWithItemsByKitchen.mockResolvedValue([
      {
        id: SCHED_ID,
        service_date: "2026-12-05",
        meal_slot: "lunch",
        order_cutoff_at: new Date(Date.now() + 3600_000).toISOString(),
        menu_schedule_items: [],
      },
    ]);
    repoMocks.isKitchenOnVacationDateRepo.mockResolvedValue(true);

    await expect(buildVerifiedReorderCart(ORDER_ID)).rejects.toMatchObject({
      code: "OUT_OF_STOCK",
    });
  });

  it("filters sold-out dishes cleanly and clamps quantity to available live portions", async () => {
    repoMocks.getOrderByIdWithItems.mockResolvedValue({
      id: ORDER_ID,
      customer_id: "cust-new",
      kitchen_id: KITCHEN_ID,
      order_items: [
        { menu_item_id: MENU_ITEM_ID, item_name_snapshot: "Homestyle Dal", quantity: 3 },
        {
          menu_item_id: "77777777-7777-4777-8777-777777777777",
          item_name_snapshot: "Gajar Halwa",
          quantity: 1,
        },
      ],
    });
    repoMocks.getApprovedKitchenById.mockResolvedValue({
      id: KITCHEN_ID,
      slug: "annapurna-rasoi",
      display_name: "Annapurna Rasoi",
      is_accepting_orders: true,
    });
    repoMocks.listPublishedSchedulesWithItemsByKitchen.mockResolvedValue([
      {
        id: SCHED_ID,
        service_date: "2026-12-05",
        meal_slot: "lunch",
        order_cutoff_at: new Date(Date.now() + 3600_000).toISOString(),
        menu_schedule_items: [
          {
            id: ITEM_ID,
            menu_item_id: MENU_ITEM_ID,
            total_portions: 10,
            reserved_portions: 8,
            sold_portions: 0,
            max_per_order: 5,
            override_price_paise: null,
            menu_items: {
              name: "Homestyle Dal",
              base_price_paise: 14000,
              dietary_type: "veg",
              is_active: true,
            },
          },
        ],
      },
    ]);
    repoMocks.isKitchenOnVacationDateRepo.mockResolvedValue(false);

    const rebuilt = await buildVerifiedReorderCart(ORDER_ID);
    expect(rebuilt.availableItems).toHaveLength(1);
    expect(rebuilt.availableItems[0]?.quantity).toBe(2);
    expect(rebuilt.unavailableItemNames).toEqual(["Gajar Halwa"]);
    expect(rebuilt.checkoutHref).toContain(encodeURIComponent(`${ITEM_ID}:2`));
  });
});
