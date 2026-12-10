// tests/unit/brand-config.test.ts
// Unit tests verifying centralized FOODXO brandConfig, appConfig delegation, on-disk assets,
// and an anti-hardcoding source scan across src/.

import fs from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { appConfig } from "@/config/app";
import { brandConfig } from "@/config/brand";
import { parseClientEnv } from "@/config/env.client";
import { routes } from "@/config/routes";

const FORBIDDEN_BRAND_LITERALS = [
  "FOODXO",
  "Good Food. Good Feelings.",
  "Freshly cooked in verified neighborhood kitchens.",
  "Homemade Food Marketplace",
  "HomePlate",
  "NIVALA",
] as const;

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

function collectSrcFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSrcFiles(fullPath));
    } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Centralized FOODXO brandConfig & appConfig delegation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("exposes all required identity, theme, urls, SEO, PWA, and communications fields", () => {
    expect(brandConfig.name).toBe("FOODXO");
    expect(brandConfig.shortName).toBe("FOODXO");
    expect(brandConfig.tagline).toBe("Good Food. Good Feelings.");
    expect(brandConfig.supportingMessage).toBe("Freshly cooked in verified neighborhood kitchens.");
    expect(brandConfig.description).toBe(
      "Discover homemade food from independent home chefs and kitchens."
    );
    expect(brandConfig.positioning).toBe(
      "A modern food marketplace connecting customers with independent home chefs and small cloud kitchens."
    );
    expect(brandConfig.mission).toContain("ghar ka khana");
    expect(brandConfig.vision).toContain("daily meal network");

    expect(brandConfig.identity.logo).toEqual({
      primary: "/assets/brand/logo.svg",
      light: "/assets/brand/logo-light.svg",
      dark: "/assets/brand/logo-dark.svg",
      icon: "/assets/brand/icon.svg",
    });

    expect(brandConfig.identity.icons).toEqual({
      favicon: "/favicon.ico",
      appleTouch: "/apple-touch-icon.png",
      pwa192: "/icons/icon-192.png",
      pwa512: "/icons/icon-512.png",
      pwaMaskable512: "/icons/icon-maskable-512.png",
    });

    expect(brandConfig.theme).toEqual({
      themeColor: "#B8391E",
      backgroundColor: "#FDF3F1",
    });

    expect(brandConfig.seo.defaultTitle).toBe(`${brandConfig.name} — ${brandConfig.tagline}`);
    expect(brandConfig.seo.titleTemplate).toBe(`%s | ${brandConfig.name}`);
    expect(brandConfig.seo.defaultDescription).toBe(brandConfig.description);
    expect(brandConfig.seo.openGraph.siteName).toBe(brandConfig.name);
    expect(brandConfig.seo.openGraph.images.length).toBeGreaterThan(0);

    expect(brandConfig.pwa).toEqual({
      name: brandConfig.name,
      shortName: brandConfig.shortName,
      description: brandConfig.description,
    });

    expect(brandConfig.communications.emailSenderName).toBe(brandConfig.name);
    expect(brandConfig.communications.supportLabel).toBe(`${brandConfig.name} Support`);
    expect(brandConfig.communications.supportEmail).toBeNull();
    expect(brandConfig.contact.supportEmail).toBe("support@foodxo.in");
    expect(brandConfig.contact.noReplyEmail).toBe("no-reply@foodxo.in");
    expect(brandConfig.contact.grievanceLocation).toBe("Delhi, India");
    expect(brandConfig.contact.legalEntityName).toBeNull();
    expect(brandConfig.contact.registeredAddress).toBeNull();
    expect(brandConfig.communications.supportPhone).toBeNull();
    expect(brandConfig.communications.whatsappUrl).toBeNull();
    expect(brandConfig.communications.supportHours).toBe("7:00 AM – 10:00 PM IST, Everyday");
    expect(routes.public.support).toBe("/support");
    expect(routes.public.privacyPolicy).toBe("/privacy-policy");
  });

  it("delegates appConfig identity fields directly to brandConfig", () => {
    expect(appConfig.name).toBe(brandConfig.name);
    expect(appConfig.shortName).toBe(brandConfig.shortName);
    expect(appConfig.tagline).toBe(brandConfig.tagline);
    expect(appConfig.description).toBe(brandConfig.description);
  });

  it("resolves NEXT_PUBLIC_SITE_URL and support channels cleanly from env", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foodxo.example.test/");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_EMAIL", "care@example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_PHONE", "+91 98765 43210");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_WHATSAPP", "+91 98765-43210");
    vi.stubEnv("NEXT_PUBLIC_LEGAL_ENTITY_NAME", "Foodxo Foods Private Limited");
    vi.stubEnv("NEXT_PUBLIC_REGISTERED_ADDRESS", "Sector 12, Dwarka, New Delhi 110078");

    expect(brandConfig.urls.siteUrl).toBe("https://foodxo.example.test");
    expect(brandConfig.urls.canonicalUrl).toBe("https://foodxo.example.test");
    expect(brandConfig.communications.supportEmail).toBe("care@example.test");
    expect(brandConfig.communications.supportPhone).toBe("+91 98765 43210");
    expect(brandConfig.communications.whatsappUrl).toBe("https://wa.me/919876543210");
    expect(brandConfig.contact.legalEntityName).toBe("Foodxo Foods Private Limited");
    expect(brandConfig.contact.registeredAddress).toBe("Sector 12, Dwarka, New Delhi 110078");

    vi.stubEnv("NEXT_PUBLIC_SOCIAL_YOUTUBE_URL", "https://www.youtube.com/@foodxodotin");
    vi.resetModules();
    const { brandConfig: reloadedBrandConfig } = await import("@/config/brand");
    expect(reloadedBrandConfig.urls.socials.youtube).toBe("https://www.youtube.com/@foodxodotin");

    expect(() =>
      parseClientEnv({
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        NEXT_PUBLIC_SUPPORT_PHONE: "not-a-phone",
      })
    ).toThrow();
  });

  it("verifies every brandConfig logo, icon, and OG image asset exists on disk under public/", () => {
    const publicRoot = path.resolve("public");
    const assetPaths: readonly string[] = [
      brandConfig.identity.logo.primary,
      brandConfig.identity.logo.light,
      brandConfig.identity.logo.dark,
      brandConfig.identity.logo.icon,
      brandConfig.identity.icons.favicon,
      brandConfig.identity.icons.appleTouch,
      brandConfig.identity.icons.pwa192,
      brandConfig.identity.icons.pwa512,
      brandConfig.identity.icons.pwaMaskable512,
      ...brandConfig.seo.openGraph.images.map((img) => img.url),
    ];

    for (const assetPath of assetPaths) {
      expect(assetPath.startsWith("/")).toBe(true);
      const diskPath = path.join(publicRoot, assetPath.slice(1));
      expect(fs.existsSync(diskPath), `Missing brand asset: ${diskPath}`).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(0);
    }
  });

  it("enforces zero hardcoded brand strings anywhere inside src/ outside src/config/brand.ts", () => {
    const srcRoot = path.resolve("src");
    const authoritativeFile = path.resolve("src/config/brand.ts");
    const files = collectSrcFiles(srcRoot).filter(
      (file) => path.resolve(file) !== authoritativeFile
    );

    const violations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      for (const literal of FORBIDDEN_BRAND_LITERALS) {
        if (content.toLowerCase().includes(literal.toLowerCase())) {
          violations.push(`${path.relative(srcRoot, file)} contains "${literal}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
