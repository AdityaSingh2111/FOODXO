// @vitest-environment jsdom
// tests/components/interaction-feedback.test.tsx
// Tests synchronous double-click locking on Button, SubmitButton useFormStatus lock,
// Next.js 16 useLinkStatus() indicators, and vitest-axe WCAG compliance.

import { act, fireEvent, render, screen } from "@testing-library/react";
import Link from "next/link";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { Button, LinkPendingOverlay, LinkPendingSpinner, SubmitButton } from "@/components/ui";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { MarketplaceHeader } from "@/features/navigation/marketplace-header";
import { MobileBottomNav } from "@/features/navigation/mobile-bottom-nav";

import type * as ReactDom from "react-dom";

const { useFormStatusMock, useLinkStatusMock } = vi.hoisted(() => ({
  useFormStatusMock: vi.fn(() => ({ pending: false, data: null, method: null, action: null })),
  useLinkStatusMock: vi.fn(() => ({ pending: false })),
}));

vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactDom>();
  return {
    ...actual,
    useFormStatus: useFormStatusMock,
  };
});

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useLinkStatus: useLinkStatusMock,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/kitchens",
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

function installMatchMediaMock(): void {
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

function createDeferred(): {
  promise: Promise<void>;
  resolve: () => void;
  reject: (err: Error) => void;
} {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const SAMPLE_KITCHEN = {
  id: "k-feedback-1",
  slug: "tiffin-ghar-demo",
  displayName: "Tiffin Ghar Kitchen",
  description: "Homestyle small-batch meals prepared fresh daily.",
  isAcceptingOrders: true,
  fssaiNumber: "13326011000421",
  localityName: "Central Sector",
} as const;

describe("Prompt 22-A Double-Click Lock, SubmitButton & useLinkStatus Feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installMatchMediaMock();
    useFormStatusMock.mockReturnValue({ pending: false, data: null, method: null, action: null });
    useLinkStatusMock.mockReturnValue({ pending: false });
  });

  it("synchronously locks async Button onClick until resolve or reject, and unlocks cleanly", async () => {
    const firstDeferred = createDeferred();
    const onClick = vi.fn(() => firstDeferred.promise);

    const { container } = render(
      <Button onClick={onClick} loadingText="Saving…">
        Save Changes
      </Button>
    );

    const button = screen.getByRole("button", { name: "Save Changes" });
    expect(await axe(container)).toHaveNoViolations();

    // Two back-to-back synchronous clicks must fire the async handler only once.
    fireEvent.click(button);
    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveTextContent("Saving…");
    expect(await axe(container)).toHaveNoViolations();

    await act(async () => {
      firstDeferred.resolve();
      await firstDeferred.promise;
    });

    expect(button).not.toBeDisabled();
    expect(button).not.toHaveAttribute("aria-busy");
    expect(button).toHaveTextContent("Save Changes");

    // Verify clean release when the returned promise rejects.
    const secondDeferred = createDeferred();
    onClick.mockImplementationOnce(() => secondDeferred.promise);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(button).toBeDisabled();

    await act(async () => {
      secondDeferred.reject(new Error("Network timeout"));
      await secondDeferred.promise.catch(() => undefined);
    });

    expect(button).not.toBeDisabled();
    expect(button).not.toHaveAttribute("aria-busy");

    // Verify unmounting while an async click is pending resolves safely without state updates.
    const unmountDeferred = createDeferred();
    onClick.mockImplementationOnce(() => unmountDeferred.promise);
    const unmountCheck = render(<Button onClick={onClick}>Unmount Safe</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Unmount Safe" }));
    unmountCheck.unmount();
    await act(async () => {
      unmountDeferred.resolve();
      await unmountDeferred.promise;
    });
  });

  it("allows consecutive rapid clicks when preventDoubleClick is false", async () => {
    const deferred = createDeferred();
    const onClick = vi.fn(() => deferred.promise);

    render(
      <Button preventDoubleClick={false} onClick={onClick}>
        +1 Portion
      </Button>
    );

    const button = screen.getByRole("button", { name: "+1 Portion" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(2);
    expect(button).not.toBeDisabled();

    await act(async () => {
      deferred.resolve();
      await deferred.promise;
    });
  });

  it("locks SubmitButton and renders pendingLabel when useFormStatus reports pending", async () => {
    const renderForm = () => (
      <form>
        <SubmitButton pendingLabel="Signing out…">Sign out</SubmitButton>
      </form>
    );
    const { container, rerender } = render(renderForm());

    const button = screen.getByRole("button", { name: "Sign out" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).not.toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();

    useFormStatusMock.mockReturnValue({ pending: true, data: null, method: null, action: null });
    rerender(renderForm());

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveTextContent("Signing out…");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders LinkPendingSpinner, LinkPendingOverlay, and nav indicators only while pending and passes axe", async () => {
    const renderHarness = () => (
      <div>
        <MarketplaceHeader isAuthenticated={false} />
        <main>
          <h1>Discovery</h1>
          <h2>Featured Kitchen</h2>
          <Link href="/kitchens">
            <span>Browse</span>
            <LinkPendingSpinner />
          </Link>
          <Link href="/kitchens/tiffin-ghar-demo">
            <span>Card Link</span>
            <LinkPendingOverlay />
          </Link>
          <KitchenCard kitchen={SAMPLE_KITCHEN} />
        </main>
        <MobileBottomNav isAuthenticated={false} />
      </div>
    );
    const { container, rerender } = render(renderHarness());

    expect(screen.queryByRole("status", { name: "Navigating" })).toBeNull();
    expect(screen.queryByTestId("link-pending-overlay")).toBeNull();
    expect(screen.queryByTestId("link-pending-pulse")).toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    useLinkStatusMock.mockReturnValue({ pending: true });
    rerender(renderHarness());

    expect(screen.getAllByRole("status", { name: "Navigating" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByTestId("link-pending-overlay")).toHaveLength(2);
    expect(screen.getAllByTestId("link-pending-pulse")).toHaveLength(4);
    expect(await axe(container)).toHaveNoViolations();
  });
});
