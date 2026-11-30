// @vitest-environment jsdom
// tests/components/marketplace-patterns.test.tsx
// Component interaction, formatting, connectivity, timer, and WCAG accessibility tests for Tier-2 patterns.

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import {
  CutoffCountdownBanner,
  DietaryMark,
  MoneyDisplay,
  OfflineGuardBanner,
  OrderSummaryCard,
  OrderTimeline,
} from "@/components/patterns";

import type { OrderTimelineEntry } from "@/components/patterns";

function setNavigatorOnline(online: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

describe("Tier-2 Shared Marketplace Patterns", () => {
  afterEach(() => {
    vi.useRealTimers();
    setNavigatorOnline(true);
  });

  describe("MoneyDisplay", () => {
    it("renders integer paise cleanly in en-IN INR format with tabular numerals and passes axe", async () => {
      const { container } = render(
        <div>
          <MoneyDisplay amountPaise={18000} />
          <MoneyDisplay amountPaise={18050} compareAtPaise={22000} size="lg" tone="positive" />
        </div>
      );

      expect(screen.getByText("₹180")).toHaveClass("tabular-nums-currency");
      expect(screen.getByText("₹180.50")).toBeInTheDocument();
      expect(screen.getByText("₹220")).toHaveClass("line-through");
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("DietaryMark", () => {
    it("renders veg, egg, and non-veg accessible labels and respects showLabel option", async () => {
      const { container } = render(
        <div>
          <DietaryMark dietaryType="veg" />
          <DietaryMark dietaryType="egg" />
          <DietaryMark dietaryType="non_veg" showLabel={false} size="md" />
        </div>
      );

      expect(screen.getByRole("img", { name: "Vegetarian" })).toBeInTheDocument();
      expect(screen.getByText("Veg")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Contains Egg" })).toBeInTheDocument();
      expect(screen.getByText("Egg")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Non-Vegetarian" })).toBeInTheDocument();
      expect(screen.queryByText("Non-Veg")).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("OrderSummaryCard", () => {
    it("displays order details, mapped status, INR total, IST timestamp, and link CTA cleanly", async () => {
      const { container } = render(
        <OrderSummaryCard
          orderNumber="ORD-2026-0042"
          kitchenName="Annapurna Home Kitchen"
          itemCount={2}
          itemSummary="Dal Makhani Thali + 2 Phulkas"
          status="preparing"
          totalPaise={32500}
          createdAt="2026-11-28T07:30:00.000Z"
          href="/orders/ord-42"
        />
      );

      expect(screen.getByText("ORD-2026-0042")).toBeInTheDocument();
      expect(screen.getByText("Annapurna Home Kitchen")).toBeInTheDocument();
      expect(screen.getByText("Preparing")).toBeInTheDocument();
      expect(screen.getByText("2 items")).toBeInTheDocument();
      expect(screen.getByText("₹325")).toBeInTheDocument();
      expect(screen.getByText(/IST$/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View details" })).toHaveAttribute(
        "href",
        "/orders/ord-42"
      );
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("OrderTimeline", () => {
    it("renders chronological audit entries highlighting the latest step and passes axe", async () => {
      const entries: OrderTimelineEntry[] = [
        {
          id: "hist-1",
          fromStatus: null,
          toStatus: "awaiting_payment",
          actorRole: "customer",
          changedAt: "2026-11-28T06:00:00.000Z",
        },
        {
          id: "hist-2",
          fromStatus: "awaiting_payment",
          toStatus: "placed",
          actorRole: "admin",
          reason: "Verified UTR against settlement feed",
          changedAt: "2026-11-28T06:08:00.000Z",
        },
      ];

      const { container } = render(<OrderTimeline entries={entries} />);

      const listItems = screen.getAllByRole("listitem");
      expect(listItems).toHaveLength(2);
      expect(listItems[1]).toHaveAttribute("aria-current", "step");
      expect(screen.getByText("Awaiting payment -> Order placed")).toBeInTheDocument();
      expect(screen.getByText("Customer")).toBeInTheDocument();
      expect(screen.getByText("Admin")).toBeInTheDocument();
      expect(screen.getByText("Verified UTR against settlement feed")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("CutoffCountdownBanner", () => {
    it("transitions from open countdown to closed state past cutoff and passes axe", async () => {
      vi.useFakeTimers();
      const baseNow = new Date("2026-11-28T05:00:00.000Z");
      const cutoff = new Date("2026-11-28T05:01:00.000Z");
      vi.setSystemTime(baseNow);

      const { container } = render(<CutoffCountdownBanner cutoffAt={cutoff} slotLabel="Lunch" />);

      expect(screen.getByRole("status")).toHaveTextContent("Lunch ordering open:");
      expect(screen.getByRole("status")).toHaveTextContent("less than 1 minute left");

      act(() => {
        vi.advanceTimersByTime(90_000);
      });

      expect(screen.getByRole("status")).toHaveTextContent("Lunch: Orders closed for this slot");

      // Restore real timers before running vitest-axe internal async timers.
      vi.useRealTimers();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("formats fractional remaining cutoff minutes as whole integers without decimal places", async () => {
      vi.useFakeTimers();
      const baseNow = new Date("2026-11-28T05:00:00.000Z");
      const fractionalCutoff = new Date(baseNow.getTime() + 42 * 60_000 + 20_880);
      vi.setSystemTime(baseNow);

      const { container } = render(
        <CutoffCountdownBanner cutoffAt={fractionalCutoff} slotLabel="Today · Lunch" />
      );
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("Today · Lunch ordering open:");
      expect(status).toHaveTextContent("42 min left");
      expect(status.textContent ?? "").not.toMatch(/\d+\.\d+/);

      vi.useRealTimers();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("OfflineGuardBanner", () => {
    it("toggles offline warning visibility on connectivity changes and passes axe", async () => {
      setNavigatorOnline(true);
      const { container } = render(<OfflineGuardBanner />);

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      act(() => {
        setNavigatorOnline(false);
        window.dispatchEvent(new Event("offline"));
      });

      expect(screen.getByRole("alert")).toHaveTextContent("You appear to be offline");
      expect(await axe(container)).toHaveNoViolations();

      act(() => {
        setNavigatorOnline(true);
        window.dispatchEvent(new Event("online"));
      });

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
