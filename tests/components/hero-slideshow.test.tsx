// @vitest-environment jsdom
// tests/components/hero-slideshow.test.tsx
// Component, SSR LCP isolation, timer auto-advance, reduced-motion, URL safety, and vitest-axe tests for HeroSlideshow.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { PUBLIC_MEDIA_CDN_ORIGIN, brandConfig } from "@/config/brand";
import { getDefaultHeroSlides, resolveSafeHeroImageUrl } from "@/features/discovery/hero-slides";
import { HeroSlideshow, LandingHero } from "@/features/discovery/landing-hero";

const link = (name: string) => screen.getByRole("link", { name });
const dot = (n: number) => screen.getByRole("button", { name: `Go to slide ${n}` });
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function installMatchMedia(reducedMotion = false) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" && reducedMotion,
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

function renderHero(props?: React.ComponentProps<typeof HeroSlideshow>) {
  return render(
    <main>
      <HeroSlideshow {...props} />
    </main>
  );
}

describe("Prompt 34-HERO Accessible 3-Slide HeroSlideshow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installMatchMedia(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("renders only Slide 1 in SSR HTML with LCP eager/high priority and isolates Slide 1 as sole h1 after hydration", async () => {
    const ssrHtml = renderToString(<LandingHero activeKitchenCount={5} />);
    expect(ssrHtml).toContain("Real Home-Cooked Meals, Made Fresh Near You");
    expect(ssrHtml).not.toContain("Hassle-Free Daily Tiffins for Office &amp; Students");
    expect(ssrHtml).not.toContain("Cooked in Clean Home Kitchens You Can Trust");
    expect(ssrHtml).toContain('fetchPriority="high"');
    expect(ssrHtml).toContain('loading="eager"');

    const { container } = renderHero({ activeKitchenCount: 5 });
    const carousel = screen.getByRole("region", { name: /Featured homestyle kitchens/i });
    expect(carousel).toHaveAttribute("aria-roledescription", "carousel");
    expect(carousel.className).toContain("h-[420px]");
    expect(carousel.className).toContain("sm:h-[480px]");
    expect(carousel.className).toContain("lg:h-[520px]");

    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Real Home-Cooked Meals, Made Fresh Near You"
    );
    expect(screen.getByText(`Ghar Ka Khana • ${brandConfig.name}`)).toBeInTheDocument();
    expect(screen.getByText("5 home kitchens cooking")).toBeInTheDocument();

    const slides = container.querySelectorAll('[aria-roledescription="slide"]');
    expect(slides).toHaveLength(3);
    expect(slides[0]?.querySelector("h1")).not.toBeNull();
    expect(slides[1]?.querySelector("h2")).toHaveTextContent(
      "Hassle-Free Daily Tiffins for Office & Students"
    );
    expect(slides[2]?.querySelector("h2")).toHaveTextContent(
      "Cooked in Clean Home Kitchens You Can Trust"
    );

    const slide1Img = slides[0]?.querySelector("img");
    expect(slide1Img).toHaveAttribute("loading", "eager");
    expect(slide1Img?.getAttribute("fetchpriority")).toBe("high");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("switches slides via >=44px pagination & pause controls, updating aria-current, aria-hidden, and CTA tabIndex", async () => {
    const { container } = renderHero();
    const slides = container.querySelectorAll('[aria-roledescription="slide"]');
    const pauseBtn = screen.getByRole("button", { name: "Pause slideshow" });

    for (const btn of [dot(1), dot(2), dot(3), pauseBtn]) {
      expect(btn).toHaveClass("min-h-[44px]", "min-w-[44px]");
    }
    expect(dot(1)).toHaveAttribute("aria-current", "true");
    expect(dot(2)).not.toHaveAttribute("aria-current");
    expect(slides[0]).toHaveAttribute("aria-hidden", "false");
    expect(slides[1]).toHaveAttribute("aria-hidden", "true");
    expect(link("Explore Kitchens")).toHaveAttribute("tabindex", "0");
    expect(link("Explore Kitchens")).toHaveAttribute("href", "/kitchens");
    expect(link("Daily Tiffins")).toHaveAttribute("href", "/kitchens?tab=tiffins");

    fireEvent.click(dot(2));
    expect(dot(2)).toHaveAttribute("aria-current", "true");
    expect(dot(1)).not.toHaveAttribute("aria-current");
    expect(slides[0]).toHaveAttribute("aria-hidden", "true");
    expect(slides[1]).toHaveAttribute("aria-hidden", "false");
    expect(screen.queryByRole("link", { name: "Explore Kitchens" })).toBeNull();
    expect(screen.getByRole("link", { name: "Explore Kitchens", hidden: true })).toHaveAttribute(
      "tabindex",
      "-1"
    );
    expect(link("View Tiffin Plans")).toHaveAttribute("tabindex", "0");
    expect(link("View Tiffin Plans")).toHaveAttribute("href", "/kitchens?tab=tiffins");
    expect(link("How It Works")).toHaveAttribute("href", "/support");

    fireEvent.click(dot(3));
    expect(slides[2]).toHaveAttribute("aria-hidden", "false");
    expect(link("Browse Verified Chefs")).toHaveAttribute("href", "/kitchens?verified=1");
    expect(link("Cook With Us")).toHaveAttribute("href", "/partner/apply");

    fireEvent.click(pauseBtn);
    expect(screen.getByRole("button", { name: "Play slideshow" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("auto-advances on timer and pauses on hover, manual pause, and prefers-reduced-motion", () => {
    vi.useFakeTimers();
    const { unmount } = renderHero({ autoAdvanceMs: 5_000 });
    const carousel = screen.getByRole("region", { name: /Featured homestyle kitchens/i });

    advance(5_000);
    expect(dot(2)).toHaveAttribute("aria-current", "true");

    fireEvent.mouseEnter(carousel);
    advance(10_000);
    expect(dot(2)).toHaveAttribute("aria-current", "true");

    fireEvent.mouseLeave(carousel);
    advance(5_000);
    expect(dot(3)).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("button", { name: "Pause slideshow" }));
    advance(10_000);
    expect(dot(3)).toHaveAttribute("aria-current", "true");
    unmount();

    installMatchMedia(true);
    renderHero({ autoAdvanceMs: 5_000 });
    expect(screen.getByRole("button", { name: "Play slideshow" })).toBeInTheDocument();
    advance(15_000);
    expect(dot(1)).toHaveAttribute("aria-current", "true");
  });

  it("sanitizes custom hero WebP overrides and falls back cleanly on unsafe URLs or image load error", () => {
    const fb = "/images/meals/veg-thali.jpg";
    const ok = "https://cdn.example.test/hero/slide-1.webp";
    const broken = "https://cdn.example.test/hero/broken.webp";
    expect(resolveSafeHeroImageUrl("javascript:alert(1)", fb)).toBe(fb);
    expect(resolveSafeHeroImageUrl("https://cdn.example.test/kyc/secret.webp", fb)).toBe(fb);
    expect(resolveSafeHeroImageUrl(ok, fb)).toBe(ok);

    const custom = getDefaultHeroSlides([ok, "http://insecure.example.test/slide-2.webp"]);
    expect(custom[0]?.imageSrc).toBe(ok);
    expect(custom[1]?.imageSrc).toBe(fb);
    expect(getDefaultHeroSlides().map((s) => s.imageSrc)).toEqual(
      ["hero-thali", "hero-tiffin", "hero-chef"].map(
        (n) => `${PUBLIC_MEDIA_CDN_ORIGIN}/hero/${n}.webp`
      )
    );

    const { container } = renderHero({ slideImageOverrides: [broken] });
    const slideImg = () => container.querySelector('[aria-roledescription="slide"] img');
    const img = slideImg();
    expect(img).toHaveAttribute("src", broken);
    if (img) fireEvent.error(img);
    expect(slideImg()?.getAttribute("src")).toMatch(/\/images\/meals\/kitchen-hero-platter\.jpg$/);
  });
});
