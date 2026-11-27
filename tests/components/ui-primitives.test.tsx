// @vitest-environment jsdom
// tests/components/ui-primitives.test.tsx
// Component rendering, interaction, and WCAG accessibility tests for Batch 1 UI primitives.

import { fireEvent, render, screen } from "@testing-library/react";
import { Utensils } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";

describe("Batch 1 Core UI Primitives", () => {
  describe("Button", () => {
    it("renders all variants and sizes and passes axe", async () => {
      const { container } = render(
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm">
            Compact
          </Button>
          <Button variant="secondary" size="md">
            Secondary
          </Button>
          <Button variant="outline" size="lg">
            Chef Action
          </Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Cancel Order</Button>
          <Button asChild>
            <a href="#menu">View Menu</a>
          </Button>
        </div>
      );

      expect(screen.getByRole("button", { name: "Compact" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Chef Action" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View Menu" })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("disables interaction and sets aria-busy='true' when isLoading is true", () => {
      const onClick = vi.fn();
      render(
        <Button isLoading onClick={onClick}>
          Submit UTR
        </Button>
      );

      const button = screen.getByRole("button", { name: "Submit UTR" });
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("aria-busy", "true");

      fireEvent.click(button);
      expect(onClick).not.toHaveBeenCalled();
    });
  });

  describe("Input and Textarea", () => {
    it("renders accessible labels and sets aria-invalid='true' on error", async () => {
      const { container } = render(
        <div>
          <label htmlFor="utr-input">12-digit UTR</label>
          <Input id="utr-input" error placeholder="123456789012" />
          <label htmlFor="notes-input">Kitchen Notes</label>
          <Textarea id="notes-input" error placeholder="Less spicy please" />
        </div>
      );

      const input = screen.getByLabelText("12-digit UTR");
      const textarea = screen.getByLabelText("Kitchen Notes");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(textarea).toHaveAttribute("aria-invalid", "true");
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("Checkbox and Switch", () => {
    it("toggles checked state cleanly and passes axe", async () => {
      const onCheckedChange = vi.fn();
      const onSwitchChange = vi.fn();

      const { container } = render(
        <div>
          <div className="flex items-center gap-2">
            <Checkbox id="veg-filter" onCheckedChange={onCheckedChange} />
            <label htmlFor="veg-filter">Vegetarian only</label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="kitchen-open" onCheckedChange={onSwitchChange} />
            <label htmlFor="kitchen-open">Kitchen accepting orders</label>
          </div>
        </div>
      );

      const checkbox = screen.getByRole("checkbox", { name: "Vegetarian only" });
      const switchControl = screen.getByRole("switch", { name: "Kitchen accepting orders" });

      fireEvent.click(checkbox);
      fireEvent.click(switchControl);

      expect(onCheckedChange).toHaveBeenCalledWith(true);
      expect(onSwitchChange).toHaveBeenCalledWith(true);
      expect(checkbox).toHaveAttribute("data-state", "checked");
      expect(switchControl).toHaveAttribute("data-state", "checked");
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("Card, Badge, and Skeleton", () => {
    it("renders composable Card, all Badge variants, and Skeleton with zero axe violations", async () => {
      const { container } = render(
        <Card>
          <CardHeader>
            <CardTitle>Homestyle Dal Tadka Thali</CardTitle>
            <CardDescription>Prepared fresh for today&apos;s lunch slot.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Badge variant="neutral">Lunch</Badge>
            <Badge variant="success">Pure Veg</Badge>
            <Badge variant="warning">2 Left</Badge>
            <Badge variant="danger">Sold Out</Badge>
            <Badge variant="info">Chef Pick</Badge>
            <Badge variant="accent">Fresh Batch</Badge>
            <Skeleton className="h-4 w-24" />
          </CardContent>
          <CardFooter>
            <span className="tabular-nums-currency font-semibold">₹180.00</span>
          </CardFooter>
        </Card>
      );

      expect(
        screen.getByRole("heading", { name: "Homestyle Dal Tadka Thali" })
      ).toBeInTheDocument();
      expect(screen.getByText("Pure Veg")).toBeInTheDocument();
      expect(screen.getByText("₹180.00")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("EmptyState and ErrorState", () => {
    it("renders EmptyState with icon and action and passes axe", async () => {
      const { container } = render(
        <EmptyState
          icon={<Utensils className="size-5" />}
          title="No meals scheduled today"
          description="Check back shortly for tomorrow's home-cooked menu."
          action={<Button variant="outline">Refresh schedule</Button>}
        />
      );

      expect(screen.getByRole("heading", { name: "No meals scheduled today" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Refresh schedule" })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("renders ErrorState with role='alert', fires onRetry callback, and passes axe", async () => {
      const onRetry = vi.fn();
      const { container } = render(
        <ErrorState
          title="Unable to load menu"
          description="Please check your connection and try again."
          onRetry={onRetry}
          retryLabel="Retry loading"
        />
      );

      const alert = screen.getByRole("alert");
      expect(alert).toBeInTheDocument();

      const retryButton = screen.getByRole("button", { name: "Retry loading" });
      fireEvent.click(retryButton);
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
