// @vitest-environment jsdom
// tests/components/home-search.test.tsx
// Component interaction & vitest-axe WCAG tests for HomeQuickSearch (Prompt 15-F).

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { HomeQuickSearch } from "@/features/discovery/home-quick-search";

afterEach(() => {
  cleanup();
  pushMock.mockClear();
});

describe("HomeQuickSearch", () => {
  it("renders with accessible search role and label", async () => {
    const { baseElement } = render(<HomeQuickSearch />);
    expect(screen.getByRole("search", { name: "Quick kitchen search" })).toBeInTheDocument();
    expect(screen.getByLabelText("Search dishes or kitchens")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  it("routes to /kitchens?q=dal on submit with typed query", () => {
    render(<HomeQuickSearch />);
    const input = screen.getByLabelText("Search dishes or kitchens");
    fireEvent.change(input, { target: { value: "dal" } });
    fireEvent.submit(screen.getByRole("search"));
    expect(pushMock).toHaveBeenCalledWith("/kitchens?q=dal");
  });

  it("includes locality param when activeLocalitySlug is provided", () => {
    render(<HomeQuickSearch activeLocalitySlug="central-sector-demo" />);
    const input = screen.getByLabelText("Search dishes or kitchens");
    fireEvent.change(input, { target: { value: "paneer" } });
    fireEvent.submit(screen.getByRole("search"));
    expect(pushMock).toHaveBeenCalledWith("/kitchens?q=paneer&locality=central-sector-demo");
  });

  it("routes to /kitchens without params when query is blank", () => {
    render(<HomeQuickSearch />);
    fireEvent.submit(screen.getByRole("search"));
    expect(pushMock).toHaveBeenCalledWith("/kitchens");
  });

  it("shows clear button when query is non-empty and clears on click", () => {
    render(<HomeQuickSearch />);
    const input = screen.getByLabelText("Search dishes or kitchens");
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "rajma" } });
    const clearBtn = screen.getByRole("button", { name: "Clear search" });
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);
    expect((input as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
  });

  it("trims whitespace from query before routing", () => {
    render(<HomeQuickSearch />);
    const input = screen.getByLabelText("Search dishes or kitchens");
    fireEvent.change(input, { target: { value: "  thali  " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(pushMock).toHaveBeenCalledWith("/kitchens?q=thali");
  });

  it("routes to /kitchens without q when query is only whitespace", () => {
    render(<HomeQuickSearch />);
    const input = screen.getByLabelText("Search dishes or kitchens");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(pushMock).toHaveBeenCalledWith("/kitchens");
  });
});
