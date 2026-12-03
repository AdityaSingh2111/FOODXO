// tests/unit/sw-push.test.ts
// Unit tests for service worker push and notificationclick deep-link safety.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

describe("public/sw.js push & notificationclick handlers", () => {
  it("handles push & safe relative notificationclick deep-linking in public/sw.js", async () => {
    const swCode = fs.readFileSync(path.resolve("public/sw.js"), "utf8");
    expect(swCode).toContain("marketplace-static-v2");
    expect(swCode).toContain("/settings");
    expect(swCode).toContain("/notifications");
    expect(swCode).toContain("/support");

    const listeners = new Map<string, (e: unknown) => void>();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(undefined);
    vm.runInNewContext(swCode, {
      self: {
        location: { origin: "https://app.example.test" },
        registration: { showNotification },
        clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow, claim: vi.fn() },
        skipWaiting: vi.fn(),
        addEventListener: (name: string, fn: (e: unknown) => void) => listeners.set(name, fn),
      },
      caches: {
        open: vi.fn(),
        match: vi.fn(),
        keys: vi.fn().mockResolvedValue([]),
        delete: vi.fn(),
      },
      fetch: vi.fn(),
      URL,
      Response,
    });

    let waitPromise: Promise<unknown> | undefined;
    listeners.get("push")?.({
      data: {
        json: () => ({ title: "Order Ready", body: "Pickup soon", actionUrl: "/orders/ord-7" }),
      },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });
    await waitPromise;
    expect(showNotification).toHaveBeenCalledWith(
      "Order Ready",
      expect.objectContaining({ body: "Pickup soon", data: { actionUrl: "/orders/ord-7" } })
    );

    const close = vi.fn();
    listeners.get("notificationclick")?.({
      notification: { close, data: { actionUrl: "//evil.test/phish" } },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });
    await waitPromise;
    expect(close).toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith("https://app.example.test/notifications");
  });
});
