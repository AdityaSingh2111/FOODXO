// @vitest-environment jsdom
// tests/components/portal-error-boundaries.test.tsx
// Component & vitest-axe accessibility tests for Admin/Chef error boundaries, SSR fallbacks, and locality-aware subscription form.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, createSubMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  createSubMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  createSubscriptionAction: createSubMock,
}));

import AdminSegmentError from "@/app/admin/error";
import ChefSegmentError from "@/app/chef/error";
import { SsrLoadFallback } from "@/components/patterns/ssr-load-fallback";
import { SubscribePlanForm } from "@/features/subscriptions/subscribe-plan-form";

import type { CustomerAddressOption, TiffinPlanCardItem } from "@/features/subscriptions/types";

const SAMPLE_PLAN: TiffinPlanCardItem = {
  id: "11111111-1111-4111-8111-111111111111",
  kitchenId: "22222222-2222-4222-8222-222222222222",
  name: "Weekly Homestyle Lunch",
  planType: "weekly_6d",
  mealSlot: "lunch",
  dietaryType: "veg",
  mealCredits: 7,
  pricePaise: 98000,
  cutoffTimeIst: "09:00:00",
  weeklyMenu: {
    mon: "Dal Tadka",
    tue: "Rajma",
    wed: "Paneer",
    thu: "Kadhi",
    fri: "Chole",
    sat: "Biryani",
  },
};

describe("Portal error boundaries, SSR fallback, and locality-aware tiffin checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders accessible AdminSegmentError & ChefSegmentError boundaries with retry & home links", async () => {
    const adminReset = vi.fn();
    const { container: adminContainer, unmount: unmountAdmin } = render(
      <AdminSegmentError error={new Error("DB timeout")} reset={adminReset} />
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load Admin Portal");
    expect(screen.getByRole("link", { name: "Admin overview" })).toHaveAttribute("href", "/admin");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(adminReset).toHaveBeenCalledTimes(1);
    expect(await axe(adminContainer)).toHaveNoViolations();
    unmountAdmin();

    const chefReset = vi.fn();
    const { container: chefContainer } = render(
      <ChefSegmentError error={new Error("Chef timeout")} reset={chefReset} />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load Chef Portal");
    expect(screen.getByRole("link", { name: "Chef overview" })).toHaveAttribute("href", "/chef");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(chefReset).toHaveBeenCalledTimes(1);
    expect(await axe(chefContainer)).toHaveNoViolations();
  });

  it("renders SsrLoadFallback with refresh retry when unavailable and hides retry when forbidden", async () => {
    const { container, rerender } = render(
      <SsrLoadFallback
        kind="unavailable"
        title="Unable to load your orders"
        description="Please try again shortly."
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load your orders");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <SsrLoadFallback
        kind="forbidden"
        title="Account access unavailable"
        description="Contact support for account verification."
      />
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("link", { name: /Help & Support/i })).toHaveAttribute(
      "href",
      "/support"
    );
  });

  it("prefers matching-locality address and warns clearly when a different-locality address is present", async () => {
    const addresses: readonly CustomerAddressOption[] = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        localityId: "loc-other",
        label: "Office",
        line1: "99 MG Road",
        pincode: "560001",
        isDefault: true,
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        localityId: "loc-match",
        label: "Home",
        line1: "12 Green Park",
        pincode: "110016",
        isDefault: false,
      },
    ];

    createSubMock.mockResolvedValue({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Delivery address is outside this kitchen's delivery radius or service locality.",
      },
    });

    const { container } = render(
      <SubscribePlanForm
        plan={SAMPLE_PLAN}
        kitchenName="Annapurna Rasoi"
        addresses={addresses}
        kitchenLocalityId="loc-match"
        defaultStartDate="2026-12-05"
        maxStartDate="2027-01-31"
        onClose={vi.fn()}
      />
    );

    // Matching-locality address is automatically selected instead of out-of-area default
    expect(screen.getByLabelText("Select delivery address")).toHaveTextContent(
      "Home — 12 Green Park"
    );
    expect(screen.queryByText(/different locality than Annapurna Rasoi/i)).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows inline locality mismatch warning when only out-of-locality addresses exist", () => {
    const mismatchOnly: readonly CustomerAddressOption[] = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        localityId: "loc-other",
        label: "Office",
        line1: "99 MG Road",
        pincode: "560001",
        isDefault: true,
      },
    ];

    render(
      <SubscribePlanForm
        plan={SAMPLE_PLAN}
        kitchenName="Annapurna Rasoi"
        addresses={mismatchOnly}
        kitchenLocalityId="loc-match"
        defaultStartDate="2026-12-05"
        maxStartDate="2027-01-31"
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/different locality than Annapurna Rasoi/i);
    expect(screen.getByRole("link", { name: /add or manage addresses/i })).toHaveAttribute(
      "href",
      "/addresses"
    );
  });
});
