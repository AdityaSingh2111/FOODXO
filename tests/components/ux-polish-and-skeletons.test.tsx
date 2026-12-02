// @vitest-environment jsdom
// tests/components/ux-polish-and-skeletons.test.tsx
// Component interaction & vitest-axe WCAG tests for Prompt 17-B UX polish, clean cards,
// hero motion, deduplicated multi-day slot tabs, and App Router loading skeletons.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/kitchens/tiffin-ghar-demo",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import KitchenStorefrontLoading from "@/app/kitchens/[slug]/loading";
import KitchensDirectoryLoading from "@/app/kitchens/loading";
import RootLoading from "@/app/loading";
import CustomerSubscriptionsLoading from "@/app/subscriptions/loading";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { getIstDateString } from "@/lib/utils/time";

import { KITCHEN_ID, installCartTestDomMocks } from "./helpers/storefront-cart-fixtures";

function buildMultiDaySchedules() {
  const now = new Date();
  const todayIst = getIstDateString(now);
  const tomorrowIst = getIstDateString(new Date(now.getTime() + 86_400_000));
  const cutoffToday = new Date(now.getTime() + 2 * 3_600_000).toISOString();
  const cutoffTomorrow = new Date(now.getTime() + 20 * 3_600_000).toISOString();
  const win = new Date(now.getTime() + 24 * 3_600_000).toISOString();

  const makeDish = (id: string, name: string) => ({
    menuScheduleItemId: id,
    name,
    description: "Fresh homestyle meal.",
    portionDescription: "450g",
    dietaryType: "veg" as const,
    allergenTags: [],
    unitPricePaise: 14000,
    packagingFeePaise: 1000,
    remainingPortions: 8,
    maxPerOrder: 4,
  });

  return [
    {
      id: "sched-b1",
      serviceDate: todayIst,
      mealSlot: "breakfast",
      orderCutoffAt: cutoffToday,
      deliveryWindowStart: win,
      deliveryWindowEnd: win,
      items: [makeDish("item-b1", "Today Poha Box")],
    },
    {
      id: "sched-l1",
      serviceDate: todayIst,
      mealSlot: "lunch",
      orderCutoffAt: cutoffToday,
      deliveryWindowStart: win,
      deliveryWindowEnd: win,
      items: [makeDish("item-l1", "Today Rajma Bowl")],
    },
    {
      id: "sched-d1",
      serviceDate: todayIst,
      mealSlot: "dinner",
      orderCutoffAt: cutoffToday,
      deliveryWindowStart: win,
      deliveryWindowEnd: win,
      items: [makeDish("item-d1", "Today Khichdi Bowl")],
    },
    {
      id: "sched-b2",
      serviceDate: tomorrowIst,
      mealSlot: "breakfast",
      orderCutoffAt: cutoffTomorrow,
      deliveryWindowStart: win,
      deliveryWindowEnd: win,
      items: [makeDish("item-b2", "Tomorrow Poha Box")],
    },
    {
      id: "sched-l2",
      serviceDate: tomorrowIst,
      mealSlot: "lunch",
      orderCutoffAt: cutoffTomorrow,
      deliveryWindowStart: win,
      deliveryWindowEnd: win,
      items: [makeDish("item-l2", "Tomorrow Rajma Bowl")],
    },
    {
      id: "sched-d2",
      serviceDate: tomorrowIst,
      mealSlot: "dinner",
      orderCutoffAt: cutoffTomorrow,
      deliveryWindowStart: win,
      deliveryWindowEnd: win,
      items: [makeDish("item-d2", "Tomorrow Khichdi Bowl")],
    },
  ];
}

describe("Prompt 17-B UX Polish, Clean Badges, Hero Motion & Loading Skeletons", () => {
  beforeEach(() => {
    installCartTestDomMocks(false);
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("deduplicates multi-day mealSlot tabs and shows Today/Tomorrow slot headings with zero axe violations", async () => {
    const { container } = render(
      <main>
        <h1>Tiffin Ghar Kitchen</h1>
        <ScheduleCartBuilder
          kitchenId={KITCHEN_ID}
          kitchenSlug="tiffin-ghar-demo"
          kitchenName="Tiffin Ghar Kitchen"
          isAcceptingOrders
          minOrderPaise={10000}
          schedules={buildMultiDaySchedules()}
        />
      </main>
    );

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent?.trim().toLowerCase())).toEqual([
      "all meals",
      "breakfast (2)",
      "lunch (2)",
      "dinner (2)",
    ]);

    expect(screen.getByRole("heading", { level: 2, name: "Today · Lunch" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Tomorrow · Lunch" })).toBeInTheDocument();

    const lunchTab = screen.getByRole("tab", { name: /lunch/i });
    fireEvent.mouseDown(lunchTab, { button: 0 });
    fireEvent.click(lunchTab);

    expect(screen.getByText("Today Rajma Bowl")).toBeInTheDocument();
    expect(screen.getByText("Tomorrow Rajma Bowl")).toBeInTheDocument();
    expect(screen.queryByText("Today Poha Box")).not.toBeInTheDocument();
    expect(screen.queryByText("Tomorrow Khichdi Bowl")).not.toBeInTheDocument();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("places Open status, locality, distance, and slot countdown cleanly in 3-line KitchenCard", async () => {
    const cutoff = new Date(Date.now() + 25 * 60_000).toISOString();
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <h2>Featured</h2>
        <KitchenCard
          kitchen={{
            id: "k-1",
            slug: "tiffin-ghar-demo",
            displayName: "Tiffin Ghar Kitchen",
            description: "Fresh daily homestyle meals.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000421",
            localityName: "Central Sector Demo",
            distanceKm: 1.8,
            coverImageUrl: "/images/demo/tiffin-thali.svg",
            isPureVeg: true,
            dietaryTypes: ["veg"],
            nextSlotLabel: "lunch",
            nextCutoffAt: cutoff,
          }}
        />
      </main>
    );

    const photoFrame = container.querySelector(".aspect-\\[16\\/9\\]");
    expect(photoFrame).not.toBeNull();
    expect(photoFrame).toHaveTextContent("Pure Veg");
    expect(photoFrame).not.toHaveTextContent("1.8 km");
    expect(photoFrame).not.toHaveTextContent(/Lunch closes in/i);

    expect(screen.getByTestId("kitchen-status-indicator")).toHaveTextContent("Open");
    const metaLine = screen.getByTestId("kitchen-meta-line");
    expect(metaLine).toHaveTextContent(/Central Sector Demo · 1\.8 km · Lunch closes in \d+m/);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("applies GPU-safe motion classes to LandingHero and renders all 4 route skeletons with zero axe violations", async () => {
    const heroRender = render(
      <main>
        <LandingHero
          localities={[{ id: "l1", slug: "central", name: "Central Sector" }]}
          activeKitchenCount={2}
        />
      </main>
    );
    expect(heroRender.getByText("2 home kitchens cooking")).toBeInTheDocument();
    expect(heroRender.container.querySelectorAll(".hero-enter").length).toBeGreaterThanOrEqual(3);
    expect(heroRender.container.querySelector(".hero-platter-float")).toBeNull();
    expect(await axe(heroRender.container)).toHaveNoViolations();
    heroRender.unmount();

    for (const [SkeletonPage, label] of [
      [RootLoading, "Loading page"],
      [KitchensDirectoryLoading, "Loading home kitchens directory"],
      [KitchenStorefrontLoading, "Loading kitchen storefront"],
      [CustomerSubscriptionsLoading, "Loading your tiffin subscriptions"],
    ] as const) {
      const rendered = render(<SkeletonPage />);
      expect(rendered.getByRole("status", { name: label })).toBeInTheDocument();
      expect(await axe(rendered.container)).toHaveNoViolations();
      rendered.unmount();
    }
  });
});
