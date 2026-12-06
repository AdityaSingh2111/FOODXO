// @vitest-environment jsdom
// tests/components/sprint3-conversion-ux.test.tsx
// Component + axe tests covering Sprint 3 KitchenCoverHeader, StorefrontMenuFilters, and DishDetailSheet.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { Tabs, TabsContent } from "@/components/ui";
import { KitchenCoverHeader } from "@/features/discovery/kitchen-cover-header";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";
import { StorefrontMenuFilters } from "@/features/discovery/storefront-menu-filters";

const ITEM_ID = "33333333-3333-4333-8333-333333333333";

describe("Prompt 24-C Sprint 3 Storefront Cover, Filters & Dish Detail Sheet", () => {
  it("renders compact KitchenCoverHeader and opens KitchenInfoSheet with bio and 14-digit FSSAI license", async () => {
    const { baseElement, container } = render(
      <KitchenCoverHeader
        kitchenName="Tiffin Ghar"
        kitchenSlug="tiffin-ghar"
        description="Homestyle North Indian meals."
        isAcceptingOrders
        isPureVeg
        fssaiNumber="21524001000999"
        localityName="Malviya Nagar"
        distanceKm={2.4}
        coverPhotoUrl="/images/kitchens/kitchen-1.jpg"
        baseUrl="https://example.test"
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: "Tiffin Ghar" })).toBeInTheDocument();
    expect(screen.getByText(/Malviya Nagar/)).toBeInTheDocument();
    expect(screen.getByText(/2\.4 km/)).toBeInTheDocument();
    expect(screen.getByText("FSSAI Verified")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share kitchen" })).toHaveClass(
      "size-[var(--control-hit-size)]"
    );
    expect(screen.queryByText(/21524001000999/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Homestyle North Indian meals/)).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.error(screen.getByRole("img", { name: "Tiffin Ghar homestyle kitchen" }));
    expect(screen.getByTestId("food-image-fallback")).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: "Tiffin Ghar homestyle kitchen" })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Kitchen info & FSSAI/i }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Homestyle North Indian meals.");
    expect(dialog).toHaveTextContent("21524001000999");
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  it("renders All Meals slot tabs + FSSAI dietary chips with zero All buttons and locks Veg under vegOnly", async () => {
    const onToggle = vi.fn();
    const { container, rerender } = render(
      <Tabs defaultValue="all">
        <StorefrontMenuFilters
          uniqueSlots={["breakfast", "lunch", "dinner"]}
          slotDishCounts={{ breakfast: 2, lunch: 4, dinner: 3 }}
          availableDietaryTypes={["veg", "non_veg", "egg"]}
          selectedDietaryTypes={["veg", "egg"]}
          onToggleDietary={onToggle}
        />
        <TabsContent value="all">All Meals panel</TabsContent>
        <TabsContent value="breakfast">Breakfast</TabsContent>
        <TabsContent value="lunch">Lunch</TabsContent>
        <TabsContent value="dinner">Dinner</TabsContent>
      </Tabs>
    );

    expect(screen.getByRole("tablist", { name: "Meal slot filter" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "All Meals" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Lunch (4)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^All$/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Veg" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Non-Veg" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "Egg" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Non-Veg" }));
    expect(onToggle).toHaveBeenCalledWith("non_veg");
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <Tabs defaultValue="all">
        <StorefrontMenuFilters
          uniqueSlots={["lunch", "dinner"]}
          availableDietaryTypes={["veg", "non_veg", "egg"]}
          selectedDietaryTypes={[]}
          vegOnly
          onToggleDietary={onToggle}
        />
        <TabsContent value="all">All Meals panel</TabsContent>
        <TabsContent value="lunch">Lunch</TabsContent>
        <TabsContent value="dinner">Dinner</TabsContent>
      </Tabs>
    );

    const lockedVeg = screen.getByRole("button", { name: "Veg" });
    expect(lockedVeg).toHaveAttribute("aria-pressed", "true");
    expect(lockedVeg).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Non-Veg" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Egg" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <Tabs defaultValue="all">
        <StorefrontMenuFilters
          uniqueSlots={["lunch", "dinner"]}
          availableDietaryTypes={["veg"]}
          selectedDietaryTypes={[]}
          vegOnly={false}
          onToggleDietary={onToggle}
        />
        <TabsContent value="all">All Meals panel</TabsContent>
        <TabsContent value="lunch">Lunch</TabsContent>
        <TabsContent value="dinner">Dinner</TabsContent>
      </Tabs>
    );
    expect(screen.queryByRole("group", { name: "Dietary filter" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("opens DishDetailSheet on dish tap and synchronizes stepper increments", async () => {
    const onAdjust = vi.fn();
    const { baseElement } = render(
      <ScheduleDishCard
        item={{
          menuScheduleItemId: ITEM_ID,
          name: "Rajma Chawal Bowl",
          description: "Slow-simmered red kidney beans with steamed basmati rice.",
          dietaryType: "veg",
          portionDescription: "450g",
          unitPricePaise: 18000,
          packagingFeePaise: 1500,
          remainingPortions: 8,
          maxPerOrder: 4,
          allergenTags: ["Dairy"],
          imageUrl: "/images/meals/rajma-chawal.jpg",
        }}
        quantity={1}
        slotDisabled={false}
        onAdjustQuantity={onAdjust}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "View details for Rajma Chawal Bowl" }));
    const sheet = await screen.findByTestId("dish-detail-sheet");
    expect(sheet).toHaveTextContent("Slow-simmered red kidney beans");
    expect(screen.getByRole("dialog")).toHaveTextContent("+₹15 packaging");
    expect(await axe(baseElement)).toHaveNoViolations();

    const incButtons = screen.getAllByRole("button", {
      name: "Increase quantity for Rajma Chawal Bowl",
    });
    fireEvent.click(incButtons[incButtons.length - 1] as HTMLElement);
    expect(onAdjust).toHaveBeenCalledWith(1);
  });
});
