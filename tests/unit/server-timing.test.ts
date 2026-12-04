// tests/unit/server-timing.test.ts
// Verifies coarse Server-Timing formatting, safety, and route header emissions alongside no-store.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { probeHealthMock, authorizeMock, checkRateLimitMock, inboxMock, getCartDraftMock } =
  vi.hoisted(() => ({
    probeHealthMock: vi.fn(),
    authorizeMock: vi.fn(),
    checkRateLimitMock: vi.fn(),
    inboxMock: vi.fn(),
    getCartDraftMock: vi.fn(),
  }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/domains/operations/operations.service", () => ({
  probePostgresHealth: probeHealthMock,
}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/security/rate-limit", () => ({
  checkRateLimit: checkRateLimitMock,
  buildRateLimitHeaders: () => ({ "X-RateLimit-Limit": "60", "X-RateLimit-Remaining": "59" }),
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  getAuthorizedNotificationInbox: inboxMock,
  markAllAuthorizedNotificationsRead: vi.fn(),
  markAuthorizedNotificationRead: vi.fn(),
}));
vi.mock("@/server/domains/orders/cart-drafts.service", () => ({
  getCallerCartDraft: getCartDraftMock,
  saveCallerCartDraft: vi.fn(),
  clearCallerCartDraft: vi.fn(),
}));
vi.mock("@/server/security/origin-guard", () => ({ assertSameOriginRequest: vi.fn() }));

import { GET as getCartDraft } from "@/app/api/cart/draft/route";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getUnreadNotifications } from "@/app/api/notifications/unread/route";
import { createServerTimer } from "@/server/observability/server-timing";

describe("Pillar 5 Server-Timing Utility & API Route Telemetry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: "u-1" });
    checkRateLimitMock.mockResolvedValue({ allowed: true, remaining: 59, resetAtMs: 0 });
    inboxMock.mockResolvedValue({ unreadCount: 0, notifications: [] });
    getCartDraftMock.mockResolvedValue(null);
  });

  it("formats coarse integer-ms Server-Timing metrics safely without duplicating headers", () => {
    const timer = createServerTimer();
    timer.record("auth", 12.6);
    timer.record("auth", -5);
    timer.record("db", Number.NaN);

    const header = timer.toHeaderValue();
    expect(header).toMatch(/^auth;dur=13, db;dur=0, total;dur=\d+$/);

    const res = new Response("ok");
    timer.apply(res);
    timer.apply(res);
    expect(res.headers.get("Server-Timing")).toMatch(/^auth;dur=\d+, db;dur=0, total;dur=\d+$/);
  });

  it("emits Server-Timing alongside no-store on /api/health, /api/notifications/unread, and /api/cart/draft", async () => {
    probeHealthMock.mockResolvedValue(true);
    const healthRes = await getHealth();
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("Cache-Control")).toContain("no-store");
    expect(healthRes.headers.get("Server-Timing")).toMatch(/db;dur=\d+, total;dur=\d+/);

    const notifRes = await getUnreadNotifications();
    expect(notifRes.status).toBe(200);
    expect(notifRes.headers.get("Cache-Control")).toBe("no-store");
    expect(notifRes.headers.get("X-RateLimit-Limit")).toBe("60");
    expect(notifRes.headers.get("Server-Timing")).toMatch(
      /auth;dur=\d+, cache;dur=\d+, db;dur=\d+, total;dur=\d+/
    );

    const cartRes = await getCartDraft();
    expect(cartRes.status).toBe(200);
    expect(cartRes.headers.get("Cache-Control")).toBe("no-store");
    expect(cartRes.headers.get("Server-Timing")).toMatch(/db;dur=\d+, total;dur=\d+/);
  });
});
