// @vitest-environment jsdom
// tests/components/batch3-discovery-ui.test.tsx
// Component & vitest-axe tests for progressive reveal, Suspense skeletons, ISR header/storefront hydrators.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { replaceMock, pushMock, getSupportDeskActionMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  pushMock: vi.fn(),
  getSupportDeskActionMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    prefetch: _prefetch,
    replace: _replace,
    scroll: _scroll,
    ...props
  }: React.ComponentProps<"a"> & {
    href: string;
    prefetch?: boolean | undefined;
    replace?: boolean | undefined;
    scroll?: boolean | undefined;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/kitchens",
  useRouter: () => ({ push: pushMock, replace: replaceMock, refresh: vi.fn() }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  createSubscriptionOrderAction: vi.fn(),
}));
vi.mock("@/server/actions/support.actions", () => ({
  getAuthorizedSupportDeskAction: getSupportDeskActionMock,
  createSupportTicketAction: vi.fn(),
  replySupportTicketAction: vi.fn(),
  updateSupportTicketStatusAction: vi.fn(),
}));

import { KitchenCoverMetaStrip } from "@/features/discovery/kitchen-cover-meta-strip";
import { KitchenDirectoryLoadMore } from "@/features/discovery/kitchen-directory-load-more";
import {
  HomeKitchenSectionSkeleton,
  KitchenDirectoryResultsSkeleton,
} from "@/features/discovery/loading-skeletons";
import {
  ClientDesktopHeaderAuth,
  resetClientShellSessionCacheForTests,
} from "@/features/navigation/client-shell-auth";
import { HeaderUiProvider } from "@/features/navigation/header-ui-context";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";
import { ClientSupportDeskSlot } from "@/features/support/client-support-desk-slot";
import { clearDeviceLocation, setDeviceLocation } from "@/lib/location/device-location";

function installMatchMediaMock(): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

function clearTestCookies(): void {
  document.cookie = "sb-proj-auth-token=; path=/; max-age=0";
  document.cookie = "device_location=; path=/; max-age=0";
}

describe("Batch 3 Discovery & ISR Client Hydration Components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installMatchMediaMock();
    clearDeviceLocation();
    clearTestCookies();
    resetClientShellSessionCacheForTests();
  });

  afterEach(() => {
    cleanup();
    clearTestCookies();
    clearDeviceLocation();
    vi.unstubAllGlobals();
  });

  it("renders accessible KitchenDirectoryLoadMore crawlable link with scroll=false", async () => {
    const { container, rerender } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryLoadMore
          shownCount={15}
          totalCount={32}
          batchSize={15}
          nextUrl="/kitchens?verified=1&show=30"
        />
      </main>
    );

    expect(screen.getByText("Showing 15 of 32 home kitchens")).toBeVisible();
    const link = screen.getByRole("link", { name: "Show 15 more kitchens (17 remaining)" });
    expect(link).toHaveAttribute("href", "/kitchens?verified=1&show=30");
    expect(link.className).toContain("min-h-[var(--control-hit-size)]");
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryLoadMore
          shownCount={32}
          totalCount={32}
          batchSize={15}
          nextUrl="/kitchens?show=45"
        />
      </main>
    );
    expect(screen.queryByTestId("kitchen-directory-load-more")).toBeNull();
  });

  it("renders accessible Suspense skeletons with zero axe violations", async () => {
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <HomeKitchenSectionSkeleton />
        <KitchenDirectoryResultsSkeleton />
      </main>
    );

    expect(screen.getByLabelText("Loading nearby kitchens")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading matching kitchens")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("computes client distance from saved device_location in KitchenCoverMetaStrip and passes axe", async () => {
    setDeviceLocation({
      lat: 28.5921,
      lng: 77.046,
      label: "Dwarka",
      postalCode: "110075",
      source: "pin",
    });

    const { container } = render(
      <main>
        <h1>Annapurna Rasoi</h1>
        <KitchenCoverMetaStrip
          kitchenName="Annapurna Rasoi"
          description="Homestyle meals."
          isAcceptingOrders
          isPureVeg
          isVerifiedChef
          fssaiNumber="13326011000421"
          localityName="Dwarka"
          kitchenLat={28.6011}
          kitchenLng={77.056}
        />
      </main>
    );

    expect(screen.getByText(/1\.\d km/)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("keeps static auth & /support free of requests when anonymous and hydrates once auth cookie exists", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        authenticated: true,
        userId: "u-1",
        userName: "Asha",
        userEmail: "asha@example.com",
        roles: ["customer"],
        activeOrder: null,
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const headerUi = {
      collapsed: false,
      accountOpen: false,
      onAccountOpenChange: vi.fn(),
    };

    const firstRender = render(
      <HeaderUiProvider value={headerUi}>
        <ClientDesktopHeaderAuth showNotifications={false} />
        <ClientSupportDeskSlot />
      </HeaderUiProvider>
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(getSupportDeskActionMock).not.toHaveBeenCalled();
    firstRender.unmount();

    document.cookie = "sb-proj-auth-token=session-present; path=/";
    getSupportDeskActionMock.mockResolvedValue({
      ok: true,
      data: { linkOptions: [], tickets: [] },
    });

    render(
      <HeaderUiProvider value={headerUi}>
        <ClientDesktopHeaderAuth showNotifications={false} />
        <ClientSupportDeskSlot />
      </HeaderUiProvider>
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(getSupportDeskActionMock).toHaveBeenCalledTimes(1);
    });
  });

  it("syncs ?tab=plans cleanly in KitchenStorefrontTabs and passes axe", async () => {
    window.history.pushState({}, "", "/kitchens/annapurna-rasoi?tab=plans");
    const { container } = render(
      <main>
        <h1>Annapurna Rasoi</h1>
        <h2 className="sr-only">Kitchen ordering tabs</h2>
        <KitchenStorefrontTabs
          kitchenId="11111111-1111-4111-8111-111111111111"
          kitchenSlug="annapurna-rasoi"
          kitchenName="Annapurna Rasoi"
          isAcceptingOrders
          schedules={[]}
          minOrderPaise={9900}
          freeDeliveryThresholdPaise={49900}
          tiffinPlans={[]}
          addresses={[]}
          isAuthenticated={false}
          defaultStartDate="2026-12-08"
          maxStartDate="2027-02-06"
        />
      </main>
    );

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Daily Tiffins" })).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });
    expect(await axe(container)).toHaveNoViolations();
    window.history.pushState({}, "", "/");
  });

  it("renders always-visible Daily Tiffin Plans summary strip and force-mounts tiffin plans in SSR HTML with 0 axe violations", async () => {
    const { container } = render(
      <main>
        <h1>Annapurna Rasoi</h1>
        <KitchenStorefrontTabs
          kitchenId="11111111-1111-4111-8111-111111111111"
          kitchenSlug="annapurna-rasoi"
          kitchenName="Annapurna Rasoi"
          isAcceptingOrders
          schedules={[]}
          minOrderPaise={9900}
          freeDeliveryThresholdPaise={49900}
          tiffinPlans={[
            {
              id: "plan-1",
              kitchenId: "11111111-1111-4111-8111-111111111111",
              name: "Mon–Sat Lunch Tiffin",
              planType: "weekly_6d",
              mealSlot: "lunch",
              dietaryType: "veg",
              serviceDays: "weekdays_6d",
              maxSkips: 2,
              mealCredits: 6,
              pricePaise: 72000,
              cutoffTimeIst: "09:00:00",
              weeklyMenu: {
                mon: "Rajma Chawal & Raita",
                tue: "Kadhi Pakora & Rice",
                wed: "Dal Tadka & Phulkas",
                thu: "Chole & Steamed Rice",
                fri: "Palak Paneer Thali",
                sat: "Veg Pulao & Raita",
              },
            },
          ]}
          addresses={[]}
          isAuthenticated={false}
          defaultStartDate="2026-12-08"
          maxStartDate="2027-02-06"
        />
      </main>
    );

    const summaryStrip = screen.getByTestId("kitchen-tiffin-summary-strip");
    expect(summaryStrip).toBeVisible();
    expect(summaryStrip).toHaveTextContent("Mon–Sat Lunch Tiffin");
    expect(summaryStrip).toHaveTextContent("₹720");
    expect(summaryStrip).toHaveTextContent("From ₹120/meal");
    // forceMount keeps the rotating weekly menu in DOM/SSR HTML even while Single Meals is active.
    expect(container.textContent).toContain("Rajma Chawal & Raita");
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "View Tiffins (1)" }));
    expect(screen.getByRole("tab", { name: "Daily Tiffins (1)" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.queryByRole("button", { name: "View Tiffins (1)" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
