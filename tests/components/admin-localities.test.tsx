// @vitest-environment jsdom
// tests/components/admin-localities.test.tsx
// Component interaction & vitest-axe accessibility tests for Admin Service Localities UI.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, createActionMock, updateActionMock, toggleActionMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  createActionMock: vi.fn(),
  updateActionMock: vi.fn(),
  toggleActionMock: vi.fn(),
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

vi.mock("@/server/actions/admin-localities.actions", () => ({
  createLocalityAction: createActionMock,
  updateLocalityAction: updateActionMock,
  toggleLocalityActiveAction: toggleActionMock,
}));

import { LocalityManager } from "@/features/admin/locality-manager";

import type { AdminLocalityView } from "@/lib/validation";

const MOCK_LOCALITIES: readonly AdminLocalityView[] = [
  {
    id: "5d69d8ca-f7b0-4958-91fe-d8d80505918b",
    slug: "dwarka",
    name: "Dwarka",
    city: "New Delhi",
    stateName: "Delhi",
    pincodes: ["110075", "110078"],
    isActive: true,
    updatedAt: "2026-12-01T16:16:16.000Z",
  },
  {
    id: "a02b6204-dc07-46e8-ba1a-6c298d23492a",
    slug: "sagarpur",
    name: "Sagarpur",
    city: "New Delhi",
    stateName: "Delhi",
    pincodes: ["110046"],
    isActive: true,
    updatedAt: "2026-12-02T02:33:00.000Z",
  },
];

describe("Admin Service Localities UI & Accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof globalThis.ResizeObserver === "undefined") {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  it("renders localities, filters by PIN code, toggles activation, and passes vitest-axe", async () => {
    toggleActionMock.mockResolvedValue({
      ok: true,
      data: { ...MOCK_LOCALITIES[1], isActive: false },
    });

    const { container } = render(<LocalityManager initialLocalities={MOCK_LOCALITIES} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Service Localities" })
    ).toBeInTheDocument();
    expect(screen.getAllByText("Sagarpur").length).toBeGreaterThan(0);
    expect(screen.getAllByText("110046").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Filter localities"), { target: { value: "110046" } });
    expect(screen.getAllByText("Sagarpur").length).toBeGreaterThan(0);
    expect(screen.queryByText("Dwarka")).not.toBeInTheDocument();

    const toggles = screen.getAllByRole("switch", { name: "Toggle Sagarpur active status" });
    fireEvent.click(toggles[0]!);

    await waitFor(() => {
      expect(toggleActionMock).toHaveBeenCalledWith({
        id: "a02b6204-dc07-46e8-ba1a-6c298d23492a",
        isActive: false,
      });
    });
    expect(refreshMock).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Filter localities"), { target: { value: "zzzzzz" } });
    expect(screen.getByText("No matching localities")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getAllByText("Dwarka").length).toBeGreaterThan(0);

    expect(await axe(container)).toHaveNoViolations();
  }, 15000);

  it("validates and creates a new locality with auto-derived slug, and edits an existing one", async () => {
    const newJanakpuri: AdminLocalityView = {
      id: "33333333-3333-4333-8333-333333333333",
      slug: "janakpuri",
      name: "Janakpuri",
      city: "New Delhi",
      stateName: "Delhi",
      pincodes: ["110058"],
      isActive: true,
      updatedAt: "2026-12-02T03:00:00.000Z",
    };

    createActionMock.mockResolvedValue({ ok: true, data: newJanakpuri });
    updateActionMock.mockResolvedValue({
      ok: true,
      data: { ...MOCK_LOCALITIES[1], pincodes: ["110046", "110045"] },
    });

    const { container } = render(<LocalityManager initialLocalities={MOCK_LOCALITIES} />);

    fireEvent.click(screen.getByRole("button", { name: "Add Locality" }));

    fireEvent.change(screen.getByLabelText("Locality name"), { target: { value: "Janakpuri" } });
    expect(screen.getByLabelText("URL slug")).toHaveValue("janakpuri");
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "New Delhi" } });
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "Delhi" } });

    // Submit without PIN codes to verify client validation feedback
    fireEvent.click(screen.getByRole("button", { name: "Add locality" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/PIN code/i);
    expect(createActionMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Served PIN codes"), { target: { value: "110058" } });
    fireEvent.click(screen.getByRole("button", { name: "Add locality" }));

    await waitFor(() => {
      expect(createActionMock).toHaveBeenCalledWith({
        name: "Janakpuri",
        slug: "janakpuri",
        city: "New Delhi",
        stateName: "Delhi",
        pincodes: ["110058"],
        isActive: true,
      });
    });

    expect(screen.getAllByText("Janakpuri").length).toBeGreaterThan(0);

    // Edit Sagarpur
    const editButtons = screen.getAllByRole("button", { name: "Edit Sagarpur" });
    fireEvent.click(editButtons[0]!);
    fireEvent.change(screen.getByLabelText("Served PIN codes"), {
      target: { value: "110046, 110045" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(updateActionMock).toHaveBeenCalledWith({
        id: "a02b6204-dc07-46e8-ba1a-6c298d23492a",
        name: "Sagarpur",
        slug: "sagarpur",
        city: "New Delhi",
        stateName: "Delhi",
        pincodes: ["110046", "110045"],
        isActive: true,
      });
    });

    expect(screen.getAllByText("110045").length).toBeGreaterThan(0);
    expect(await axe(container)).toHaveNoViolations();
  }, 15000);

  it("renders EmptyState with zero axe violations when no localities are configured", async () => {
    const { container } = render(<LocalityManager initialLocalities={[]} />);
    expect(screen.getByText("No service localities configured")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add first locality" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
