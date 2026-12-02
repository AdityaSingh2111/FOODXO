// @vitest-environment jsdom
// tests/components/transactional-subscription-fold.test.tsx
// Prompt 25-B mobile fold prioritization tests for /subscriptions/[id] compact summary and menu disclosure.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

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
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  submitSubscriptionUtrAction: vi.fn(),
  toggleMealSkipAction: vi.fn(),
}));

import { SubscriptionDetailContent } from "@/features/subscriptions/subscription-detail-content";

const origMatchMedia = window.matchMedia;

function setMobileSmViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matches && (query === "(max-width: 639px)" || query === "(max-width: 1023px)"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: origMatchMedia,
  });
  vi.clearAllMocks();
});

describe("Prompt 25-B /subscriptions/[id] Mobile Fold Prioritization", () => {
  it("renders compact plan strip above SubscriptionUpiPanel/MealCalendarList and collapses weekly menu on < sm", async () => {
    setMobileSmViewport(true);
    const baseSub = {
      subscriptionId: "88888888-8888-4888-8888-888888888888",
      subscriptionNumber: "SUB-2026-001",
      planName: "Weekly 6-Meal Lunch",
      planSlot: "lunch" as const,
      serviceDays: "weekdays_6d" as const,
      totalPaise: 90000,
      startDate: "2026-12-02",
      validUntil: "2026-12-10",
      remainingCredits: 5,
      totalCredits: 6,
      skipsUsed: 0,
      maxSkips: 2,
      upiUtr: null,
      adminNote: null,
      kitchen: { slug: "tiffin-ghar", displayName: "Tiffin Ghar" },
      address: { label: "Home", pincode: "110017" },
      weeklyMenu: {
        mon: "Rajma Chawal",
        tue: "Kadhi",
        wed: "Dal Makhani",
        thu: "Chole",
        fri: "Paneer",
        sat: "Biryani",
      },
      mealDays: [
        {
          id: "m1",
          serviceDate: "2026-12-03",
          mealSlot: "lunch" as const,
          status: "scheduled" as const,
          cutoffAt: "2099-01-01T03:30:00.000Z",
          skippedAt: null,
        },
      ],
      upiInstructions: { merchantVpa: "chef@okaxis", merchantPayeeName: "Tiffin Ghar" },
      serverNowIso: "2026-12-02T00:00:00.000Z",
    };

    const { container, rerender } = render(
      <main>
        <SubscriptionDetailContent {...baseSub} status="awaiting_payment" />
      </main>
    );

    expect(screen.getByText("5 / 6 meals left")).toBeInTheDocument();
    expect(screen.getByText("2 skips left")).toBeInTheDocument();

    const payHeading = screen.getByRole("heading", { name: "Complete upfront UPI payment" });
    const calendarHeading = screen.getByRole("heading", { name: /delivery calendar/ });
    expect(
      payHeading.compareDocumentPosition(calendarHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    const menuSummary = screen.getByText("View Mon–Sat rotating menu");
    expect(menuSummary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(menuSummary);
    expect(menuSummary.closest("details")).toHaveAttribute("open");
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <main>
        <SubscriptionDetailContent {...baseSub} status="active" />
      </main>
    );

    const activeCalendar = screen.getByRole("heading", { name: /delivery calendar/ });
    const verifiedBadge = screen.getByText("Upfront UPI payment verified");
    expect(
      activeCalendar.compareDocumentPosition(verifiedBadge) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });
});
