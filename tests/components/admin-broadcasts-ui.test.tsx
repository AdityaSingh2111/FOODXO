// @vitest-environment jsdom
// tests/components/admin-broadcasts-ui.test.tsx
// Component & vitest-axe WCAG tests for AdminBroadcastComposer and AdminBroadcastHistory.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { previewAudienceMock, sendBroadcastMock } = vi.hoisted(() => ({
  previewAudienceMock: vi.fn(),
  sendBroadcastMock: vi.fn(),
}));

vi.mock("@/server/actions/broadcasts.actions", () => ({
  previewBroadcastAudienceAction: previewAudienceMock,
  sendAdminBroadcastAction: sendBroadcastMock,
}));

import { AdminBroadcastComposer } from "@/features/admin/admin-broadcast-composer";
import { AdminBroadcastHistory } from "@/features/admin/admin-broadcast-history";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("Admin Broadcast Console UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    previewAudienceMock.mockResolvedValue({
      ok: true,
      data: { targetCount: 24, category: "marketing" },
    });
    sendBroadcastMock.mockResolvedValue({
      ok: true,
      data: { campaignId: "c1", targetCount: 24, sentCount: 24 },
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders AdminBroadcastComposer with preview, confirmation guard, history, and 0 axe violations", async () => {
    const view = render(
      <div>
        <AdminBroadcastComposer
          localities={[{ id: "loc-1", name: "Indiranagar", isActive: true }]}
        />
        <AdminBroadcastHistory
          campaigns={[
            {
              id: "camp-1",
              title: "Sunday Feast Open",
              body: "Slots are live now!",
              actionUrl: "/kitchens",
              audienceSegment: "all_opted_in",
              audienceLocalityName: null,
              status: "sent",
              targetCount: 10,
              sentCount: 10,
              sentAt: "2026-12-03T09:00:00.000Z",
              createdAt: "2026-12-03T09:00:00.000Z",
            },
          ]}
        />
      </div>
    );

    const sendBtn = screen.getByRole("button", { name: /Send Broadcast/i });
    expect(sendBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Preview Audience/i }));
    expect(await screen.findByText(/24 eligible recipient/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Notification Title/i), {
      target: { value: "Lunch Menu Ready" },
    });
    fireEvent.change(screen.getByLabelText(/^Message$/i), {
      target: { value: "Reserve today's fresh lunch boxes before 11 AM." },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    expect(sendBtn).not.toBeDisabled();

    fireEvent.click(sendBtn);
    await waitFor(() => expect(sendBroadcastMock).toHaveBeenCalledTimes(1));
    expect(await axe(view.container)).toHaveNoViolations();
  });
});
