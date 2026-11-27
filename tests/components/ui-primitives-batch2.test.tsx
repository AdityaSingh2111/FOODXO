// @vitest-environment jsdom
// tests/components/ui-primitives-batch2.test.tsx
// Component rendering, interaction, and WCAG accessibility tests for Batch 2 UI primitives.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Home, Package, Settings, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  NavigationShell,
  ResponsiveModal,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  StatusIndicator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toaster,
  toast,
} from "@/components/ui";

function installMatchMediaMock(matches: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string): MediaQueryList => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });
}

describe("Batch 2 Core UI Primitives", () => {
  beforeEach(() => {
    installMatchMediaMock(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Select", () => {
    it("renders accessible trigger, placeholder, aria-invalid error state, and passes axe", async () => {
      const { container } = render(
        <div>
          <label id="locality-label" htmlFor="locality-select">
            Delivery locality
          </label>
          <Select>
            <SelectTrigger id="locality-select" aria-labelledby="locality-label" error>
              <SelectValue placeholder="Choose locality" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Available zones</SelectLabel>
                <SelectItem value="zone-a">Zone A</SelectItem>
                <SelectSeparator />
                <SelectItem value="zone-b">Zone B</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      );

      const trigger = screen.getByRole("combobox", { name: "Delivery locality" });
      expect(trigger).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByText("Choose locality")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("Tabs", () => {
    it("switches tab panels on interaction and passes axe", async () => {
      const { container } = render(
        <Tabs defaultValue="library">
          <TabsList aria-label="Kitchen sections">
            <TabsTrigger value="library">Dish Library</TabsTrigger>
            <TabsTrigger value="daily">Daily Menu</TabsTrigger>
          </TabsList>
          <TabsContent value="library">Library dishes content</TabsContent>
          <TabsContent value="daily">Daily schedule content</TabsContent>
        </Tabs>
      );

      expect(screen.getByText("Library dishes content")).toBeVisible();
      const dailyTab = screen.getByRole("tab", { name: "Daily Menu" });

      // Radix Tabs activates on pointer/mouseDown or keyboard navigation.
      fireEvent.mouseDown(dailyTab, { button: 0 });
      fireEvent.click(dailyTab);

      expect(dailyTab).toHaveAttribute("aria-selected", "true");
      expect(screen.getByText("Daily schedule content")).toBeVisible();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("Dialog", () => {
    it("opens via trigger, closes via close button, and passes axe", async () => {
      const { baseElement } = render(
        <Dialog>
          <DialogTrigger asChild>
            <Button>Open Modal</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Order Verification</DialogTitle>
              <DialogDescription>
                Verify the submitted 12-digit UTR before placing.
              </DialogDescription>
            </DialogHeader>
            <p>Payment reference details</p>
          </DialogContent>
        </Dialog>
      );

      fireEvent.click(screen.getByRole("button", { name: "Open Modal" }));
      expect(screen.getByRole("dialog", { name: "Order Verification" })).toBeInTheDocument();
      expect(await axe(baseElement)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });

  describe("ResponsiveModal", () => {
    it("renders desktop Dialog when matchMedia is false and mobile BottomSheet when matchMedia is true", async () => {
      installMatchMediaMock(false);
      const { unmount, baseElement: desktopBase } = render(
        <ResponsiveModal
          open
          onOpenChange={vi.fn()}
          title="Filter Meals"
          description="Narrow dishes by dietary preference."
        >
          <p>Desktop filter content</p>
        </ResponsiveModal>
      );

      expect(screen.getByRole("dialog", { name: "Filter Meals" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Close sheet" })).not.toBeInTheDocument();
      expect(await axe(desktopBase)).toHaveNoViolations();
      unmount();

      installMatchMediaMock(true);
      const { baseElement: mobileBase } = render(
        <ResponsiveModal
          open
          onOpenChange={vi.fn()}
          title="Filter Meals"
          description="Narrow dishes by dietary preference."
        >
          <p>Mobile filter content</p>
        </ResponsiveModal>
      );

      expect(screen.getByRole("button", { name: "Close sheet" })).toBeInTheDocument();
      expect(screen.getByText("Mobile filter content")).toBeInTheDocument();
      expect(await axe(mobileBase)).toHaveNoViolations();
    });
  });

  describe("ConfirmDialog", () => {
    it("invokes onConfirm, disables actions when isLoading, and passes axe", async () => {
      const onConfirm = vi.fn();

      function ControlledConfirm({ loading }: { loading: boolean }) {
        const [open, setOpen] = useState(true);
        return (
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title="Reject payment UTR?"
            description="This marks the manual UPI submission as rejected."
            confirmLabel="Reject UTR"
            cancelLabel="Keep pending"
            tone="destructive"
            isLoading={loading}
            onConfirm={onConfirm}
          />
        );
      }

      const { rerender, baseElement } = render(<ControlledConfirm loading={false} />);
      expect(await axe(baseElement)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Reject UTR" }));
      expect(onConfirm).toHaveBeenCalledTimes(1);

      rerender(<ControlledConfirm loading />);
      const busyConfirm = screen.getByRole("button", { name: "Reject UTR" });
      const disabledCancel = screen.getByRole("button", { name: "Keep pending" });
      expect(busyConfirm).toBeDisabled();
      expect(busyConfirm).toHaveAttribute("aria-busy", "true");
      expect(disabledCancel).toBeDisabled();

      fireEvent.click(busyConfirm);
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe("StatusIndicator", () => {
    it("renders all 6 tones with visible labels and passes axe", async () => {
      const { container } = render(
        <div className="flex flex-wrap gap-2">
          <StatusIndicator tone="neutral" label="Initiated" />
          <StatusIndicator tone="info" label="Under Review" />
          <StatusIndicator tone="accent" label="Preparing" />
          <StatusIndicator tone="success" label="Verified" />
          <StatusIndicator tone="warning" label="Expiring Soon" />
          <StatusIndicator tone="danger" label="Rejected" />
        </div>
      );

      for (const text of [
        "Initiated",
        "Under Review",
        "Preparing",
        "Verified",
        "Expiring Soon",
        "Rejected",
      ]) {
        expect(screen.getByText(text)).toBeInTheDocument();
      }
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("NavigationShell", () => {
    it("renders navigation items, active aria-current='page', badge counts, slots, and passes axe", async () => {
      const { container } = render(
        <NavigationShell
          headerSlot={<span>Marketplace Portal</span>}
          floatingSlot={<div>Floating summary slot</div>}
          navItems={[
            {
              id: "home",
              label: "Home",
              href: "/",
              icon: <Home className="size-4" />,
              isActive: true,
            },
            {
              id: "orders",
              label: "Orders",
              href: "/orders",
              icon: <Package className="size-4" />,
              badgeCount: 3,
            },
            {
              id: "cart",
              label: "Cart",
              href: "/cart",
              icon: <ShoppingBag className="size-4" />,
            },
            {
              id: "settings",
              label: "Settings",
              href: "/settings",
              icon: <Settings className="size-4" />,
            },
          ]}
        >
          <h1>Main Workspace</h1>
        </NavigationShell>
      );

      const homeLinks = screen.getAllByRole("link", { name: "Home" });
      expect(homeLinks.length).toBeGreaterThanOrEqual(1);
      for (const link of homeLinks) {
        expect(link).toHaveAttribute("aria-current", "page");
      }
      expect(screen.getAllByText("3").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("Floating summary slot")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Main Workspace" })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("Toaster & toast helper", () => {
    it("mounts Toaster cleanly and exposes typed toast methods", async () => {
      const { container } = render(<Toaster />);
      expect(typeof toast.success).toBe("function");
      expect(typeof toast.error).toBe("function");
      expect(typeof toast.info).toBe("function");
      expect(typeof toast.warning).toBe("function");
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
