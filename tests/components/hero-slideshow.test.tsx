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
const hasLink = (n: string, href: string) => expect(link(n)).toHaveAttribute("href", href);
const dot = (n: number) => screen.getByRole("button", { name: `Go to slide ${n}` });
const ctrl = (name: string) => screen.getByRole("button", { name });
const expectSlide = (n: number) => expect(dot(n)).toHaveAttribute("aria-current", "true");
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function installMatchMedia(reducedMotion = false) {
  const noop = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" && reducedMotion,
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

const renderHero = (props?: React.ComponentProps<typeof HeroSlideshow>) =>
  render(
    <main>
      <HeroSlideshow {...props} />
    </main>
  );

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
    const ssr = renderToString(<LandingHero activeKitchenCount={5} />);
    expect(ssr).toContain("Real Home-Cooked Meals, Made Fresh Near You");
    expect(ssr).not.toContain("Hassle-Free Daily Tiffins for Office &amp; Students");
    expect(ssr).not.toContain("Cooked in Clean Home Kitchens You Can Trust");
    expect(ssr).toContain('fetchPriority="high"');
    expect(ssr).toContain('loading="eager"');

    const { container } = renderHero({ activeKitchenCount: 5 });
    const carousel = screen.getByRole("region", { name: /Featured homestyle kitchens/i });
    expect(carousel).toHaveAttribute("aria-roledescription", "carousel");
    expect(carousel.className).toMatch(/h-\[420px\].*sm:h-\[480px\].*lg:h-\[520px\]/);

    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Real Home-Cooked Meals, Made Fresh Near You"
    );
    expect(screen.getByText(`Ghar Ka Khana • ${brandConfig.name}`)).toBeInTheDocument();
    expect(screen.getByText("5 home kitchens cooking")).toBeInTheDocument();

    const slides = container.querySelectorAll('[aria-roledescription="slide"]');
    expect(slides).toHaveLength(3);
    expect(slides[0]?.querySelector("h1")).not.toBeNull();
    expect(slides[1]?.querySelector("h2")?.textContent).toBe(
      "Hassle-Free Daily Tiffins for Office & Students"
    );
    expect(slides[2]?.querySelector("h2")?.textContent).toBe(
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
    const pauseBtn = ctrl("Pause slideshow");

    for (const btn of [dot(1), dot(2), dot(3), pauseBtn]) {
      expect(btn).toHaveClass("min-h-[44px]", "min-w-[44px]");
    }
    expectSlide(1);
    expect(dot(2)).not.toHaveAttribute("aria-current");
    expect(slides[0]).toHaveAttribute("aria-hidden", "false");
    expect(slides[1]).toHaveAttribute("aria-hidden", "true");
    hasLink("Explore Kitchens", "/kitchens");
    hasLink("Daily Tiffins", "/kitchens?tab=tiffins");
    expect(link("Explore Kitchens")).toHaveAttribute("tabindex", "0");

    fireEvent.click(dot(2));
    expectSlide(2);
    expect(dot(1)).not.toHaveAttribute("aria-current");
    expect(slides[0]).toHaveAttribute("aria-hidden", "true");
    expect(slides[1]).toHaveAttribute("aria-hidden", "false");
    expect(screen.queryByRole("link", { name: "Explore Kitchens" })).toBeNull();
    expect(slides[0]?.querySelector('a[href="/kitchens"]')).toHaveAttribute("tabindex", "-1");
    expect(link("View Tiffin Plans")).toHaveAttribute("tabindex", "0");
    hasLink("View Tiffin Plans", "/kitchens?tab=tiffins");
    hasLink("How It Works", "/support");

    fireEvent.click(dot(3));
    expect(slides[2]).toHaveAttribute("aria-hidden", "false");
    hasLink("Browse Verified Chefs", "/kitchens?verified=1");
    hasLink("Cook With Us", "/partner/apply");

    fireEvent.click(pauseBtn);
    expect(ctrl("Play slideshow")).toHaveAttribute("aria-pressed", "true");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("auto-advances on timer and pauses/resumes cleanly across hover, Play/Pause, and reduced motion", () => {
    vi.useFakeTimers();
    const { unmount } = renderHero({ autoAdvanceMs: 5_000 });
    const carousel = screen.getByRole("region", { name: /Featured homestyle kitchens/i });

    advance(5_000);
    expectSlide(2);

    fireEvent.mouseEnter(carousel);
    advance(10_000);
    expectSlide(2);

    fireEvent.mouseLeave(carousel);
    advance(5_000);
    expectSlide(3);

    fireEvent.mouseEnter(carousel);
    fireEvent.pointerDown(carousel);
    fireEvent.click(ctrl("Pause slideshow"));
    advance(10_000);
    expectSlide(3);

    fireEvent.click(ctrl("Play slideshow"));
    expect(ctrl("Pause slideshow")).toHaveAttribute("aria-pressed", "false");
    advance(5_000);
    expectSlide(1);
    unmount();

    installMatchMedia(true);
    renderHero({ autoAdvanceMs: 5_000 });
    const playBtn = ctrl("Play slideshow");
    expect(playBtn).toHaveAttribute("aria-pressed", "true");
    advance(15_000);
    expectSlide(1);
    fireEvent.click(playBtn);
    expect(ctrl("Pause slideshow")).toHaveAttribute("aria-pressed", "false");
    advance(5_000);
    expectSlide(2);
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
    const cdn = (n: string) => `${PUBLIC_MEDIA_CDN_ORIGIN}/hero/hero-${n}.webp`;
    const srcs = getDefaultHeroSlides().map((s) => s.imageSrc);
    expect(srcs).toEqual(["thali", "tiffin", "chef"].map(cdn));
    const { container } = renderHero({ slideImageOverrides: [broken] });
    const img = () => container.querySelector('[aria-roledescription="slide"] img');
    const brokenEl = img();
    expect(brokenEl).toHaveAttribute("src", broken);
    if (brokenEl) fireEvent.error(brokenEl);
    const fallbackSrc = img()?.getAttribute("src") ?? "";
    expect(fallbackSrc).toContain("/_next/image");
    const decodedFallback = new URL(fallbackSrc, "http://localhost").searchParams.get("url") ?? "";
    expect(decodedFallback).toMatch(/\/images\/meals\/kitchen-hero-platter\.jpg$/);
  });
});
