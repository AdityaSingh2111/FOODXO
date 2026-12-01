// @vitest-environment jsdom
// tests/components/location-engine.test.tsx
// Component interaction, geolocation handling, distance badge, waitlist form, and vitest-axe WCAG checks.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, refreshMock, submitWaitlistMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  submitWaitlistMock: vi.fn(),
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
    push: pushMock,
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/features/location/dynamic-pin-map", () => ({
  DynamicPinMap: ({
    center,
    onCoordinatesChange,
  }: {
    center: { lat: number; lng: number };
    onCoordinatesChange: (coords: { lat: number; lng: number }) => void;
  }) => (
    <div data-testid="mock-pin-map">
      <span>
        Pin at {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
      </span>
      <button type="button" onClick={() => onCoordinatesChange({ lat: 28.6229, lng: 77.218 })}>
        Simulate map move
      </button>
    </div>
  ),
}));
vi.mock("@/server/actions/location.actions", () => ({
  submitLocationWaitlistAction: submitWaitlistMock,
}));

import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LocationPickerSheet } from "@/features/location/location-picker-sheet";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { clearDeviceLocation } from "@/lib/location/device-location";

function installDomMocks() {
  const noop = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: vi.fn(() => true),
    })),
  });
}

describe("Prompt 15-A Location Engine Components & Accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installDomMocks();
    window.localStorage.clear();
    clearDeviceLocation();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("triggers 1-tap GPS detection, persists reverse-geocoded location, navigates, and passes axe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ areaLabel: "Connaught Place, New Delhi", postalCode: "110001" }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        )
      )
    );
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 28.6229,
          longitude: 77.218,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    const onOpenChange = vi.fn();
    const { baseElement } = render(
      <LocationPickerSheet
        open
        onOpenChange={onOpenChange}
        localities={[{ id: "loc-1", slug: "central-sector-demo", name: "Central Sector Demo" }]}
      />
    );

    expect(await axe(baseElement)).toHaveNoViolations();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Use Current Location" }));
    });

    await waitFor(() => {
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
      expect(pushMock).toHaveBeenCalledWith("/kitchens?lat=28.622900&lng=77.218000");
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows clear recovery alert when GPS permission is denied and passes axe", async () => {
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback) => {
        error?.({
          code: 1,
          message: "User denied Geolocation",
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      }
    );
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    const { baseElement } = render(
      <LocationPickerSheet open onOpenChange={vi.fn()} localities={[]} />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Use Current Location" }));
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/Location access was denied/i);
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  it("renders distance inside KitchenCard metadata line cleanly with zero axe violations", async () => {
    const { container } = render(
      <main>
        <h2>Nearby kitchens</h2>
        <KitchenCard
          kitchen={{
            id: "k-1",
            slug: "tiffin-ghar-demo",
            displayName: "Tiffin Ghar Kitchen",
            description: "Fresh tiffins.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000421",
            localityName: "Central Sector Demo",
            distanceKm: 1.4,
          }}
        />
      </main>
    );
    const meta = screen.getByTestId("kitchen-meta-line");
    expect(meta).toHaveTextContent("Central Sector Demo · 1.4 km");
    expect(screen.getByTestId("kitchen-card-photo")).not.toHaveTextContent("1.4 km");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("submits waitlist demand form on UnserviceableAreaCard and passes axe", async () => {
    submitWaitlistMock.mockResolvedValue({
      ok: true,
      data: { id: "wl-1", areaLabel: "Marine Lines, Mumbai" },
    });

    const { container } = render(
      <main>
        <h1>Home kitchens directory</h1>
        <h2>Nearby kitchens</h2>
        <UnserviceableAreaCard
          latitude={19.076}
          longitude={72.8777}
          areaLabel="Marine Lines, Mumbai"
          postalCode="400020"
        />
      </main>
    );

    expect(
      screen.getByText(/We aren't delivering to Marine Lines, Mumbai yet — request kitchens here!/i)
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Browse All Active Areas" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.change(screen.getByLabelText("Email address for launch alert"), {
      target: { value: "foodie@example.test" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Notify Me When We Launch" }));
    });

    await waitFor(() => {
      expect(submitWaitlistMock).toHaveBeenCalledWith({
        latitude: 19.076,
        longitude: 72.8777,
        areaLabel: "Marine Lines, Mumbai",
        postalCode: "400020",
        contactEmail: "foodie@example.test",
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent(/Request saved!/i);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("hydrates pre-requested area state, allows requesting a different area, and handles CONFLICT gracefully", async () => {
    submitWaitlistMock.mockResolvedValue({
      ok: false,
      error: {
        code: "CONFLICT",
        message: "You have already requested kitchens for this area.",
      },
    });

    const { container, rerender } = render(
      <main>
        <h1>Home kitchens directory</h1>
        <h2>Nearby kitchens</h2>
        <UnserviceableAreaCard
          latitude={19.076}
          longitude={72.8777}
          areaLabel="Marine Lines, Mumbai"
          postalCode="400020"
          userEmail="foodie@example.test"
          initialRequested
        />
      </main>
    );

    expect(screen.getByRole("status")).toHaveTextContent(/Request already saved!/i);
    expect(screen.queryByRole("button", { name: "Notify Me When We Launch" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    // Switching to a different area with initialRequested=false unlocks the form (1 request per account per area).
    rerender(
      <main>
        <h1>Home kitchens directory</h1>
        <h2>Nearby kitchens</h2>
        <UnserviceableAreaCard
          latitude={18.5204}
          longitude={73.8567}
          areaLabel="Kothrud, Pune"
          postalCode="411038"
          userEmail="foodie@example.test"
          initialRequested={false}
        />
      </main>
    );

    const submitBtn = screen.getByRole("button", { name: "Notify Me When We Launch" });
    expect(submitBtn).toBeVisible();
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    expect(await screen.findByRole("status")).toHaveTextContent(/Request already saved!/i);
    expect(await axe(container)).toHaveNoViolations();
  });
});
