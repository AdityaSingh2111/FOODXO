// tests/unit/pwa-manifest-and-sw.test.ts
// Unit tests verifying centralized Web App Manifest alignment with brandConfig,
// PNG magic bytes/dimensions on generated icons, and runtime auth/API bypass in public/sw.js.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

import manifest from "@/app/manifest";
import { brandConfig } from "@/config/brand";
import { appleStartupImages } from "@/config/pwa-splash-images";
import {
  PWA_BOOT_SPLASH_ATTR,
  PWA_BOOT_SPLASH_START_ATTR,
  PWA_LAUNCH_SPLASH_STORAGE_KEY,
} from "@/lib/pwa/pwa-platform";
import { buildPwaSplashBootScript } from "@/lib/pwa/pwa-splash-boot";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngDimensions(filePath: string): { readonly width: number; readonly height: number } {
  const bytes = fs.readFileSync(filePath);
  expect(bytes.length).toBeGreaterThan(24);
  expect(bytes.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  expect(bytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

describe("PWA Manifest & Icons", () => {
  it("reads manifest name, short_name, description, icons, and theme colours from brandConfig without hardcoded brands", () => {
    const data = manifest();

    expect(data.name).toBe(brandConfig.pwa.name);
    expect(data.short_name).toBe(brandConfig.pwa.shortName);
    expect(data.description).toBe(brandConfig.pwa.description);
    expect(data.start_url).toBe("/");
    expect(data.scope).toBe("/");
    expect(data.display).toBe("standalone");
    expect(data.orientation).toBe("portrait");
    expect(data.theme_color).toBe(brandConfig.theme.themeColor);
    expect(data.background_color).toBe(brandConfig.theme.themeColor);

    const serialized = JSON.stringify(data);
    expect(serialized).not.toMatch(/HomePlate|NIVALA|HomeFood/i);

    const manifestSource = fs.readFileSync(path.resolve("src/app/manifest.ts"), "utf8");
    expect(manifestSource).toContain("brandConfig");
    expect(manifestSource).not.toMatch(/HomePlate|NIVALA|HomeFood/i);
  });

  it("declares valid 192x192, 512x512 any, and 512x512 maskable PNG icons present with PNG magic bytes", () => {
    const data = manifest();
    const icons = data.icons ?? [];

    expect(icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        }),
        expect.objectContaining({
          src: "/icons/icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any",
        }),
        expect.objectContaining({
          src: "/icons/icon-maskable-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        }),
      ])
    );

    expect(readPngDimensions(path.resolve("public/icons/icon-192.png"))).toEqual({
      width: 192,
      height: 192,
    });
    expect(readPngDimensions(path.resolve("public/icons/icon-512.png"))).toEqual({
      width: 512,
      height: 512,
    });
    expect(readPngDimensions(path.resolve("public/icons/icon-maskable-512.png"))).toEqual({
      width: 512,
      height: 512,
    });
    expect(readPngDimensions(path.resolve("public/apple-touch-icon.png"))).toEqual({
      width: 180,
      height: 180,
    });
  });

  it("exposes portrait and landscape iOS apple-touch-startup-image entries whose generated PNG files exist with exact dimensions", () => {
    expect(appleStartupImages.length).toBeGreaterThanOrEqual(40);

    const portraitCount = appleStartupImages.filter((e) =>
      e.media.includes("orientation: portrait")
    ).length;
    const landscapeCount = appleStartupImages.filter((e) =>
      e.media.includes("orientation: landscape")
    ).length;
    expect(portraitCount).toBeGreaterThanOrEqual(20);
    expect(landscapeCount).toBe(portraitCount);

    for (const entry of appleStartupImages) {
      expect(entry.url).toMatch(/^\/splash\/apple-splash-(\d+)x(\d+)\.png$/);
      expect(entry.media).toMatch(
        /device-width:\s*\d+px.*device-height:\s*\d+px.*-webkit-device-pixel-ratio:\s*[23].*orientation:\s*(portrait|landscape)/
      );

      const match = /^\/splash\/apple-splash-(\d+)x(\d+)\.png$/.exec(entry.url);
      expect(match).not.toBeNull();
      const expectedWidth = Number(match?.[1]);
      const expectedHeight = Number(match?.[2]);
      if (entry.media.includes("orientation: portrait")) {
        expect(expectedHeight).toBeGreaterThan(expectedWidth);
      } else {
        expect(expectedWidth).toBeGreaterThan(expectedHeight);
      }

      const diskPath = path.resolve("public", entry.url.slice(1));
      expect(fs.existsSync(diskPath), `Missing iOS splash asset: ${diskPath}`).toBe(true);
      expect(readPngDimensions(diskPath)).toEqual({
        width: expectedWidth,
        height: expectedHeight,
      });
    }
  });

  it("activates Frame-0 boot curtain strictly for unseen standalone PWA launches via buildPwaSplashBootScript", () => {
    const bootScript = buildPwaSplashBootScript();

    function runBootScenario(opts: {
      readonly pathname?: string;
      readonly referrer?: string;
      readonly navStandalone?: boolean;
      readonly matchingDisplayMode?: string | null;
      readonly seenInSession?: boolean;
    }) {
      const attrs = new Map<string, string>();
      const sessionMap = new Map<string, string>();
      if (opts.seenInSession) {
        sessionMap.set(PWA_LAUNCH_SPLASH_STORAGE_KEY, "1");
      }

      const sandboxWindow = {
        navigator: { standalone: opts.navStandalone ?? false },
        location: { pathname: opts.pathname ?? "/" },
        matchMedia: (query: string) => ({
          matches: query === opts.matchingDisplayMode,
        }),
        sessionStorage: {
          getItem: (key: string) => sessionMap.get(key) ?? null,
        },
      };

      vm.runInNewContext(bootScript, {
        window: sandboxWindow,
        document: {
          referrer: opts.referrer ?? "",
          documentElement: {
            setAttribute: (k: string, v: string) => attrs.set(k, v),
          },
        },
        Date,
      });

      return attrs;
    }

    expect(runBootScenario({}).has(PWA_BOOT_SPLASH_ATTR)).toBe(false);
    expect(
      runBootScenario({ matchingDisplayMode: "(display-mode: standalone)" }).get(
        PWA_BOOT_SPLASH_ATTR
      )
    ).toBe("booting");
    expect(
      runBootScenario({ matchingDisplayMode: "(display-mode: standalone)" }).has(
        PWA_BOOT_SPLASH_START_ATTR
      )
    ).toBe(true);
    expect(
      runBootScenario({ matchingDisplayMode: "(display-mode: window-controls-overlay)" }).get(
        PWA_BOOT_SPLASH_ATTR
      )
    ).toBe("booting");
    expect(runBootScenario({ navStandalone: true }).get(PWA_BOOT_SPLASH_ATTR)).toBe("booting");
    expect(
      runBootScenario({ referrer: "android-app://in.foodxo.twa" }).get(PWA_BOOT_SPLASH_ATTR)
    ).toBe("booting");
    expect(
      runBootScenario({
        matchingDisplayMode: "(display-mode: standalone)",
        seenInSession: true,
      }).has(PWA_BOOT_SPLASH_ATTR)
    ).toBe(false);
    expect(
      runBootScenario({
        pathname: "/auth/callback",
        matchingDisplayMode: "(display-mode: standalone)",
      }).has(PWA_BOOT_SPLASH_ATTR)
    ).toBe(false);
  });
});

describe("Auth-Safe Service Worker (public/sw.js)", () => {
  it("bypasses non-GET requests, cross-origin URLs, and all auth/API/transactional routes while caching static assets & serving /offline", async () => {
    const swCode = fs.readFileSync(path.resolve("public/sw.js"), "utf8");

    for (const protectedPrefix of ["/api/", "/auth/", "/admin", "/chef", "/checkout", "/orders"]) {
      expect(swCode).toContain(protectedPrefix);
    }

    const listeners = new Map<string, (event: unknown) => void>();
    const offlineFallbackResponse = new Response("<html>Offline</html>", { status: 200 });
    const staticCachedResponse = new Response("console.log('asset')", { status: 200 });
    const splashCachedResponse = new Response("png-bytes", { status: 200 });
    const fetchMock = vi.fn().mockRejectedValue(new Error("Network offline"));

    const sandboxSelf = {
      location: { origin: "https://app.example.test" },
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      clients: { claim: vi.fn().mockResolvedValue(undefined) },
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners.set(type, listener);
      },
    };

    const mockCaches = {
      open: vi.fn().mockResolvedValue({
        add: vi.fn().mockResolvedValue(undefined),
        put: vi.fn().mockResolvedValue(undefined),
      }),
      match: vi.fn(async (req: string | { readonly url: string }) => {
        const key = typeof req === "string" ? req : req.url;
        if (key === "/offline") return offlineFallbackResponse;
        if (key.includes("/_next/static/")) return staticCachedResponse;
        if (key.includes("/splash/")) return splashCachedResponse;
        return undefined;
      }),
      keys: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(true),
    };

    vm.runInNewContext(swCode, {
      self: sandboxSelf,
      caches: mockCaches,
      fetch: fetchMock,
      URL,
      Response,
    });

    const fetchListener = listeners.get("fetch");
    expect(fetchListener).toBeDefined();

    const invokeFetch = (opts: {
      readonly method?: string;
      readonly url: string;
      readonly mode?: string;
    }): Promise<Response> | null => {
      let respondedWith: Promise<Response> | null = null;
      fetchListener?.({
        request: {
          method: opts.method ?? "GET",
          url: opts.url,
          mode: opts.mode ?? "cors",
        },
        respondWith: (promise: Promise<Response>) => {
          respondedWith = promise;
        },
      });
      return respondedWith;
    };

    // Bypassed routes & non-GET MUST NOT call respondWith.
    const bypassedCases = [
      { method: "POST", url: "https://app.example.test/checkout" },
      { method: "GET", url: "https://app.example.test/api/health" },
      { method: "GET", url: "https://app.example.test/api/cron/expire-orders" },
      { method: "GET", url: "https://app.example.test/auth/login" },
      { method: "GET", url: "https://app.example.test/admin/payments" },
      { method: "GET", url: "https://app.example.test/chef/orders" },
      { method: "GET", url: "https://app.example.test/checkout" },
      { method: "GET", url: "https://app.example.test/orders/123" },
      { method: "GET", url: "https://xyz.supabase.co/rest/v1/kitchens" },
    ];
    for (const testCase of bypassedCases) {
      expect(invokeFetch(testCase)).toBeNull();
    }

    // Versioned static asset & iOS startup splash assets are served via cache-first response promise.
    const staticPromise = invokeFetch({
      url: "https://app.example.test/_next/static/chunks/main.js",
    });
    expect(staticPromise).not.toBeNull();
    expect(await staticPromise).toBe(staticCachedResponse);

    const splashPromise = invokeFetch({
      url: "https://app.example.test/splash/apple-splash-1170x2532.png",
    });
    expect(splashPromise).not.toBeNull();
    expect(await splashPromise).toBe(splashCachedResponse);

    // Public navigation when offline falls back to /offline cached shell.
    const navPromise = invokeFetch({
      url: "https://app.example.test/kitchens",
      mode: "navigate",
    });
    expect(navPromise).not.toBeNull();
    expect(await navPromise).toBe(offlineFallbackResponse);
  });
});
